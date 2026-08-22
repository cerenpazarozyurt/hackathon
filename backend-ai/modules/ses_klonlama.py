# ============================================================
# Ses Klonlama Modülü — v4.0
# Değişiklikler v3→v4:
#   - DIL_PARAMETRELERI: her dil için ayrı speed/temperature eklendi
#     (Almanca daha yavaş+sakin, Japonca nazik tempo, Korece biraz enerjik)
#   - ses_klonla(): dil bazlı parametreler global speed/temperature'ı override eder
#   - _tek_dil_uret(): speed ve temperature artık dil bazlı alıyor
# ============================================================

import os
import numpy as np
import librosa


# Dil kodu haritası: hikayestirme modülü key → XTTS dil kodu
XTTS_DIL_MAP = {
    "turkish":  "tr",
    "english":  "en",
    "german":   "de",
    "japanese": "ja",
    "korean":   "ko"
}

# XTTS Korece için güvenli karakter limiti (resmi limit 95, biz 80 kullanıyoruz)
KORECE_KARAKTER_LIMITI = 80

# XTTS Japonca için güvenli karakter limiti (resmi limit 71, biz 60 kullanıyoruz)
JAPONCA_KARAKTER_LIMITI = 60

# Dil bazlı ses parametreleri — kültürel ton karakterine göre ayarlandı
# speed : konuşma hızı (1.0 = normal)
# temperature : yaratıcılık / çeşitlilik (düşük = daha tutarlı, sakin)
DIL_PARAMETRELERI = {
    "turkish":  {"speed": 1.08, "temperature": 0.60},  # doğal, sıcak
    "english":  {"speed": 1.08, "temperature": 0.60},  # nötr, akıcı
    "german":   {"speed": 0.97, "temperature": 0.50},  # yavaş, sakin, doğrudan
    "japanese": {"speed": 0.95, "temperature": 0.55},  # nazik, ölçülü
    "korean":   {"speed": 1.10, "temperature": 0.63},  # biraz enerjik
}

# ── XTTS lazy loading ────────────────────────────────────────
_tts = None

def _xtts_yukle(gpu: bool = False):
    global _tts
    if _tts is None:
        from TTS.api import TTS
        print("[ses_klonlama] XTTS v2 modeli yükleniyor...")
        _tts = TTS("tts_models/multilingual/multi-dataset/xtts_v2", gpu=gpu)
        print("[ses_klonlama] XTTS hazır.")
    return _tts


def _japonca_hazir_mi() -> bool:
    """cutlet ve fugashi modülleri kurulu mu kontrol eder."""
    try:
        import cutlet  # noqa
        return True
    except ImportError:
        return False


def _japonca_parcala(metin: str, limit: int = JAPONCA_KARAKTER_LIMITI) -> list:
    """
    Japonca metni XTTS limitini aşmayacak şekilde cümlelere böler.
    Cümle sonu: 。！？.!? + Japonca fraseal sonu ekler (よ/ね/ます/です)
    """
    import re
    parcalar = re.split(r"(?<=[。！？.!?])\s*", metin.strip())
    parcalar = [p.strip() for p in parcalar if p.strip()]

    sonuc = []
    for p in parcalar:
        if len(p) <= limit:
            sonuc.append(p)
        else:
            # Kelime/ifade bazında böl (Japoncada boşluk nadir; karaktere göre kes)
            while len(p) > limit:
                # Mümkünse bir noktalama noktasında kes
                kes_idx = limit
                for i in range(limit - 1, limit // 2, -1):
                    if p[i] in "、,，":
                        kes_idx = i + 1
                        break
                sonuc.append(p[:kes_idx].strip())
                p = p[kes_idx:].strip()
            if p:
                sonuc.append(p)

    return sonuc if sonuc else [metin[:limit]]


def _korece_parcala(metin: str, limit: int = KORECE_KARAKTER_LIMITI) -> list:
    """
    Koreceyi XTTS limitini aşmayacak şekilde cümlelere böler.
    Cümle sonu: 다/요/죠 + boşluk veya . ! ?
    """
    # Önce noktalama ile böl
    import re
    parcalar = re.split(r"(?<=[.!?다요죠])\s+", metin.strip())
    parcalar = [p.strip() for p in parcalar if p.strip()]

    # Her parçanın limiti geçip geçmediğini kontrol et
    sonuc = []
    for p in parcalar:
        if len(p) <= limit:
            sonuc.append(p)
        else:
            # Kelime bazında böl
            kelimeler = p.split()
            parca = ""
            for k in kelimeler:
                if len(parca) + len(k) + 1 <= limit:
                    parca = (parca + " " + k).strip()
                else:
                    if parca:
                        sonuc.append(parca)
                    parca = k
            if parca:
                sonuc.append(parca)

    return sonuc if sonuc else [metin[:limit]]


def _wav_birlestir(dosyalar: list, cikti: str, sr: int = 24000):
    """
    Birden fazla wav dosyasını birleştirip tek dosyaya yazar.
    Aralarına 0.3 saniyelik sessizlik ekler.
    """
    import soundfile as sf
    parcalar = []
    sessizlik = np.zeros(int(sr * 0.15))  # 0.3 → 0.15s: Korece pitch farkını azaltır

    for dosya in dosyalar:
        if os.path.exists(dosya):
            y, dosya_sr = librosa.load(dosya, sr=sr)
            parcalar.append(y)
            parcalar.append(sessizlik)

    if parcalar:
        birlesik = np.concatenate(parcalar)
        sf.write(cikti, birlesik, sr)
        # Geçici parça dosyalarını sil
        for dosya in dosyalar:
            if os.path.exists(dosya):
                os.remove(dosya)


def klonlama_kalite_kontrol(orijinal_wav: str, uretilen_wav: str) -> dict:
    """
    Orijinal ses ile klonlanmış sesi akustik olarak karşılaştırır.
    """
    try:
        orig, _ = librosa.load(orijinal_wav)
        clone, _ = librosa.load(uretilen_wav)

        f0_orig, _, _ = librosa.pyin(orig, fmin=librosa.note_to_hz("C2"), fmax=librosa.note_to_hz("C7"))
        f0_clone, _, _ = librosa.pyin(clone, fmin=librosa.note_to_hz("C2"), fmax=librosa.note_to_hz("C7"))

        orig_pitch = float(np.nanmean(f0_orig))
        clone_pitch = float(np.nanmean(f0_clone))
        orig_energy = float(np.mean(librosa.feature.rms(y=orig)))
        clone_energy = float(np.mean(librosa.feature.rms(y=clone)))

        return {
            "orijinal_pitch_hz": round(orig_pitch, 2),
            "uretilen_pitch_hz": round(clone_pitch, 2),
            "orijinal_energy": round(orig_energy, 5),
            "uretilen_energy": round(clone_energy, 5),
            "pitch_fark_hz": round(abs(orig_pitch - clone_pitch), 2)
        }
    except Exception as e:
        return {"hata": str(e)}


def _tek_dil_uret(
    tts,
    metin: str,
    dil_kodu: str,
    xtts_dil: str,
    speaker_wav: str,
    cikti_yolu: str,
    temperature: float,
    speed: float,
    output_dir: str
) -> bool:
    """
    Tek bir dil için ses üretir. Korece için otomatik parçalama yapar.
    Başarı durumunda True, hata durumunda False döner.
    """
    if dil_kodu == "korean":
        # XTTS'e vermeden önce kalan Latin harfleri temizle
        from modules.hikayestirme import _latin_temizle_korece
        metin = _latin_temizle_korece(metin)

        parcalar = _korece_parcala(metin)
        print(f"[ses_klonlama] Korece {len(parcalar)} parçaya bölündü.")

        gecici_dosyalar = []
        for i, parca in enumerate(parcalar):
            gecici = os.path.join(output_dir, f"_ko_temp_{i}.wav")
            print(f"  Parça {i+1}/{len(parcalar)}: {parca[:40]}...")
            tts.tts_to_file(
                text=parca,
                speaker_wav=speaker_wav,
                language=xtts_dil,
                temperature=temperature,
                speed=speed,
                file_path=gecici
            )
            gecici_dosyalar.append(gecici)

        _wav_birlestir(gecici_dosyalar, cikti_yolu)
        return True

    elif dil_kodu == "japanese":
        if not _japonca_hazir_mi():
            print(
                "[ses_klonlama] UYARI: Japonca için 'cutlet' modülü eksik.\n"
                "  Kurmak için: pip install cutlet fugashi unidic-lite\n"
                "  Japonca ses atlanıyor."
            )
            return False

        # Japonca karakter limiti kontrolü — aşılıyorsa parçalama yap
        if len(metin) > JAPONCA_KARAKTER_LIMITI:
            parcalar = _japonca_parcala(metin)
            print(f"[ses_klonlama] Japonca {len(parcalar)} parçaya bölündü.")
            gecici_dosyalar = []
            for i, parca in enumerate(parcalar):
                gecici = os.path.join(output_dir, f"_ja_temp_{i}.wav")
                print(f"  Parça {i+1}/{len(parcalar)}: {parca[:40]}...")
                tts.tts_to_file(
                    text=parca,
                    speaker_wav=speaker_wav,
                    language=xtts_dil,
                    temperature=temperature,
                    speed=speed,
                    file_path=gecici
                )
                gecici_dosyalar.append(gecici)
            _wav_birlestir(gecici_dosyalar, cikti_yolu)
            return True

    tts.tts_to_file(
        text=metin,
        speaker_wav=speaker_wav,
        language=xtts_dil,
        temperature=temperature,
        speed=speed,
        file_path=cikti_yolu
    )
    return True


def ses_klonla(
    hikayeler: dict,
    speaker_wav: str,
    output_dir: str = "outputs",
    gpu: bool = False,
    temperature: float = 0.60,
    speed: float = 1.08,
    kalite_kontrol: bool = True
) -> dict:
    """
    Hikayeleştirme modülünün çıktısını satıcı sesiyle klonlayarak ses dosyaları üretir.

    Parametreler:
        hikayeler    : hikayeler_uret() çıktısı (dil_kodu → metin)
        speaker_wav  : Satıcının referans ses dosyası (wav/mp4/mp3)
        output_dir   : Çıktı klasörü
        gpu          : GPU kullanılsın mı
        temperature  : XTTS sıcaklık (0.60 önerilen)
        speed        : Konuşma hızı (1.08 önerilen — daha doğal)
        kalite_kontrol: Pitch/energy karşılaştırması yapılsın mı

    Döndürür:
        {
            "dosyalar": {dil_kodu: dosya_yolu, ...},
            "kalite": {dil_kodu: {pitch, energy, ...}, ...}
        }
    """
    print(f"\n[ses_klonlama] Başlatılıyor. Speaker: {speaker_wav}")
    print(f"[ses_klonlama] Hız: {speed}x | Sıcaklık: {temperature}")
    os.makedirs(output_dir, exist_ok=True)

    tts = _xtts_yukle(gpu=gpu)

    dosyalar = {}
    kalite_raporlari = {}

    for dil_kodu, xtts_dil in XTTS_DIL_MAP.items():
        metin = hikayeler.get(dil_kodu, "")
        if not metin or metin.startswith("[HATA"):
            print(f"[ses_klonlama] {dil_kodu} atlandı (metin yok veya hatalı)")
            dosyalar[dil_kodu] = None
            continue

        cikti_yolu = os.path.join(output_dir, f"{dil_kodu}.wav")
        print(f"[ses_klonlama] {dil_kodu} ({xtts_dil}) üretiliyor → {cikti_yolu}")

        # Dil bazlı parametreler — global değerleri override eder
        dil_p = DIL_PARAMETRELERI.get(dil_kodu, {})
        dil_speed       = dil_p.get("speed",       speed)
        dil_temperature = dil_p.get("temperature", temperature)
        print(f"[ses_klonlama]   hız: {dil_speed}x | sıcaklık: {dil_temperature}")

        try:
            basarili = _tek_dil_uret(
                tts, metin, dil_kodu, xtts_dil,
                speaker_wav, cikti_yolu, dil_temperature, dil_speed, output_dir
            )

            if basarili and os.path.exists(cikti_yolu):
                dosyalar[dil_kodu] = cikti_yolu
                print(f"[ses_klonlama] {dil_kodu} tamamlandı.")

                if kalite_kontrol:
                    kalite = klonlama_kalite_kontrol(speaker_wav, cikti_yolu)
                    kalite_raporlari[dil_kodu] = kalite
                    print(f"  Pitch fark: {kalite.get('pitch_fark_hz', '?')} Hz")
            else:
                dosyalar[dil_kodu] = None

        except Exception as e:
            print(f"[ses_klonlama] HATA ({dil_kodu}): {e}")
            dosyalar[dil_kodu] = None

    uretilen = len([v for v in dosyalar.values() if v])
    print(f"[ses_klonlama] Tamamlandı. {uretilen}/{len(XTTS_DIL_MAP)} dosya üretildi.")
    return {
        "dosyalar": dosyalar,
        "kalite": kalite_raporlari
    }