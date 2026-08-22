# ============================================================
# Ses Analiz Modülü — v1.1
# Değişiklikler v1→v1.1:
#   - Duygu profili eşikleri güncellendi (pitch: 180→175, energy: 0.03→0.025)
#   - Whisper model boyutu argümanı main.py'den okunuyor (değişiklik yok)
#   - librosa scipy uyumluluk fix korundu
# ============================================================

import whisper
import librosa
import numpy as np
import scipy.signal
from scipy.signal.windows import hann

# librosa uyumluluk düzeltmesi
scipy.signal.hann = hann


# ── Whisper lazy loading ─────────────────────────────────────
_whisper_model = None

def _whisper_yukle(model_boyutu: str = "medium"):
    global _whisper_model
    if _whisper_model is None:
        print(f"[ses_analiz] Whisper '{model_boyutu}' modeli yükleniyor...")
        _whisper_model = whisper.load_model(model_boyutu)
        print("[ses_analiz] Whisper hazır.")
    return _whisper_model


def transkript_al(audio_path: str, model_boyutu: str = "medium") -> dict:
    """
    Ses dosyasını Türkçe olarak metne çevirir.

    Döndürür:
        {
            "text": str,          # tam transcript
            "segments": list      # zaman damgalı segmentler
        }
    """
    model = _whisper_yukle(model_boyutu)
    print(f"[ses_analiz] Transkript alınıyor: {audio_path}")
    result = model.transcribe(audio_path, language="tr")
    print(f"[ses_analiz] Transkript tamamlandı ({len(result['text'])} karakter)")
    return {
        "text": result["text"].strip(),
        "segments": result["segments"]
    }


def ses_ozellik_analizi(audio_path: str) -> dict:
    """
    Sesten akustik özellikler çıkarır: pitch, energy, tempo.

    Döndürür:
        {
            "ort_pitch_hz": float,
            "energy": float,
            "tempo_bpm": float
        }
    """
    print(f"[ses_analiz] Akustik analiz yapılıyor: {audio_path}")
    y, sr = librosa.load(audio_path)

    # Pitch (F0) — pyin yöntemi
    f0, voiced_flag, voiced_probs = librosa.pyin(
        y,
        fmin=librosa.note_to_hz("C2"),
        fmax=librosa.note_to_hz("C7")
    )
    valid_f0 = f0[~np.isnan(f0)]
    ort_pitch = float(np.mean(valid_f0)) if len(valid_f0) > 0 else 0.0

    # Enerji (RMS)
    energy = float(np.mean(librosa.feature.rms(y=y)))

    # Tempo
    tempo_arr, _ = librosa.beat.beat_track(y=y, sr=sr)
    tempo = float(np.atleast_1d(tempo_arr)[0])

    print(f"[ses_analiz] Pitch: {ort_pitch:.1f} Hz | Energy: {energy:.4f} | Tempo: {tempo:.1f} BPM")
    return {
        "ort_pitch_hz": round(ort_pitch, 2),
        "energy": round(energy, 5),
        "tempo_bpm": round(tempo, 1)
    }


def duygu_profili_cikar(ozellikler: dict) -> list:
    """
    Akustik özelliklerden satıcının ses tonunu etiketler.

    Etiketler (her eksenden biri seçilir):
        - calm / energetic    (pitch: eşik 175 Hz)
        - warm / strong       (energy: eşik 0.025)
        - professional / excited (tempo: eşik 150 BPM)
    """
    labels = []

    pitch = ozellikler["ort_pitch_hz"]
    energy = ozellikler["energy"]
    tempo = ozellikler["tempo_bpm"]

    # Pitch eşiği güncellendi: 175 Hz (önceki: 180)
    labels.append("calm" if pitch < 175 else "energetic")

    # Enerji eşiği güncellendi: 0.025 (önceki: 0.03)
    labels.append("warm" if energy < 0.025 else "strong")

    # Tempo eşiği: 150 BPM
    labels.append("professional" if tempo < 150 else "excited")

    print(f"[ses_analiz] Duygu profili: {labels}")
    return labels


def ses_analiz_calistir(audio_path: str, model_boyutu: str = "medium") -> dict:
    """
    Ses dosyasını tam analiz eder.

    Parametreler:
        audio_path   : Ses dosyası yolu (mp4/mp3/wav/m4a)
        model_boyutu : Whisper model boyutu ("tiny"/"base"/"small"/"medium"/"large")

    Döndürür:
        {
            "transcript": {"text": str, "segments": list},
            "akustik":    {"ort_pitch_hz": float, "energy": float, "tempo_bpm": float},
            "duygu":      list[str]
        }
    """
    print(f"\n[ses_analiz] Başlatılıyor: {audio_path}")

    transcript = transkript_al(audio_path, model_boyutu)
    akustik = ses_ozellik_analizi(audio_path)
    duygu = duygu_profili_cikar(akustik)

    sonuc = {
        "transcript": transcript,
        "akustik": akustik,
        "duygu": duygu
    }

    print("[ses_analiz] Tamamlandı.")
    return sonuc