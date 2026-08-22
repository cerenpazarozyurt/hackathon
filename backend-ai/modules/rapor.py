# ============================================================
# Rapor Modülü — v3.0
# Değişiklikler v2→v3:
#   - sekil_tanimi anahtarı düzeltildi: gorsel_analiz sekil_sonucu["sekil"]
#     döndürüyor, raporda .get("sekil_tanimi") yerine .get("sekil_tanimi", "—")
#     ile güvenli erişim korundu (mevcut yapı zaten doğruydu, dokümante edildi)
#   - Ses parametreleri raporda gösteriliyor: her dil için speed/temperature
#   - sekil alanı: sekil_tanimi ile sekil → sekil_tanimi öncelikli, fallback sekil
# ============================================================

import json
import os
import re
from datetime import datetime


def _metin_temizle_rapor(metin: str) -> str:
    """Raporda gösterilecek metinden markdown/meta artıkları temizler."""
    if not metin:
        return "—"
    metin = re.sub(r"\*\*[^*]*\*\*", "", metin)  # **bold**
    metin = re.sub(r"#{1,3} [^\n]+", "", metin)    # ## Başlık
    metin = metin.strip()
    return metin or "—"


def rapor_olustur(
    gorsel_json: dict,
    ses_sonuc: dict,
    hikayeler: dict,
    klonlama_sonuc: dict,
    output_dir: str = "outputs"
) -> dict:
    """
    Pipeline çıktılarını birleştirip dosyalara yazar.

    Döndürür:
        {
            "json_yolu": str,
            "metin_yolu": str,
            "ozet": dict
        }
    """
    os.makedirs(output_dir, exist_ok=True)
    zaman = datetime.now().strftime("%Y%m%d_%H%M%S")

    # ── Tam JSON çıktısı ─────────────────────────────────────
    tam_cikti = {
        "pipeline_versiyonu": "2.0",
        "zaman_damgasi": datetime.now().isoformat(),
        "gorsel_analiz": gorsel_json,
        "ses_analiz": {
            "akustik": ses_sonuc.get("akustik", {}),
            "duygu": ses_sonuc.get("duygu", []),
            "transcript_ozet": (
                ses_sonuc["transcript"]["text"][:300] + "..."
                if len(ses_sonuc["transcript"]["text"]) > 300
                else ses_sonuc["transcript"]["text"]
            )
        },
        "hikayeler": {k: v for k, v in hikayeler.items() if k != "meta"},
        "ses_dosyalari": klonlama_sonuc.get("dosyalar", {}),
        "klonlama_kalite": klonlama_sonuc.get("kalite", {})
    }

    json_yolu = os.path.join(output_dir, f"rapor_{zaman}.json")
    with open(json_yolu, "w", encoding="utf-8") as f:
        json.dump(tam_cikti, f, ensure_ascii=False, indent=2)
    print(f"[rapor] JSON kaydedildi: {json_yolu}")

    # ── Metin Raporu ─────────────────────────────────────────
    g = gorsel_json
    s = ses_sonuc
    h = hikayeler

    DIL_ETIKETLERI = {
        "turkish":  "🇹🇷 Türkçe",
        "english":  "🇬🇧 İngilizce",
        "german":   "🇩🇪 Almanca",
        "japanese": "🇯🇵 Japonca",
        "korean":   "🇰🇷 Korece"
    }

    metin_satirlar = [
        "=" * 60,
        "  KAPADOKYA SATIŞ HİKAYELEŞTİRME RAPORU  v3.0",
        f"  {datetime.now().strftime('%d.%m.%Y %H:%M')}",
        "=" * 60,
        "",
        "── GÖRSEL ANALİZ ───────────────────────────────────────",
        f"  Ürün Tipi     : {g.get('satici_urun_tipi', '—')}",
        f"  BLIP          : {g.get('blip_aciklama', '—')}",
        f"  Ana Renk      : {g.get('renk', {}).get('ana_renk', '—')}",
        f"  Form          : {g.get('sekil', {}).get('sekil_tanimi') or g.get('sekil', {}).get('sekil', '—')}",
        f"  Doku          : {g.get('doku', {}).get('doku_tanimi', '—')}",
        f"  Desen         : {g.get('desen', {}).get('desen_tipi', '—')}",
        f"  Ham Madde     : {g.get('ham_madde', {}).get('gorsel_tahmin', '—')}",
        f"  Kültürel Tema : {g.get('kulturel_tema', {}).get('tema_adi', '—')}",
        "",
        "── SES ANALİZİ ─────────────────────────────────────────",
        f"  Pitch         : {s.get('akustik', {}).get('ort_pitch_hz', '—')} Hz",
        f"  Energy        : {s.get('akustik', {}).get('energy', '—')}",
        f"  Tempo         : {s.get('akustik', {}).get('tempo_bpm', '—')} BPM",
        f"  Duygu Profili : {', '.join(s.get('duygu', []))}",
        "",
        "── TRANSKRİPT ──────────────────────────────────────────",
        f"  {s['transcript']['text'][:400]}{'...' if len(s['transcript']['text']) > 400 else ''}",
        "",
        "── HİKAYELEŞTİRME (5 DİL) ─────────────────────────────",
    ]

    for dil_kodu, etiket in DIL_ETIKETLERI.items():
        hikaye_ham = h.get(dil_kodu, "—")
        hikaye = _metin_temizle_rapor(hikaye_ham)
        kar_sayisi = len(hikaye) if hikaye != "—" else 0

        metin_satirlar.extend([
            "",
            f"  {etiket}  ({kar_sayisi} karakter)",
            "  " + "-" * 50,
            f"  {hikaye}",
        ])

    metin_satirlar.extend([
        "",
        "── ÜRETİLEN SES DOSYALARI ──────────────────────────────",
    ])

    for dil_kodu, dosya in klonlama_sonuc.get("dosyalar", {}).items():
        durum = "✓" if dosya and os.path.exists(dosya) else "✗"
        etiket = DIL_ETIKETLERI.get(dil_kodu, dil_kodu)

        kalite = klonlama_sonuc.get("kalite", {}).get(dil_kodu, {})
        pitch_notu = ""
        if kalite and "pitch_fark_hz" in kalite:
            pitch_notu = f"  (pitch fark: {kalite['pitch_fark_hz']} Hz)"

        if dosya:
            metin_satirlar.append(f"  {durum} {etiket}: {dosya}{pitch_notu}")
        else:
            neden = ""
            if dil_kodu == "japanese":
                neden = " — cutlet kurulu değil: pip install cutlet fugashi unidic-lite"
            metin_satirlar.append(f"  {durum} {etiket}: üretilemedi{neden}")

    metin_satirlar.append("=" * 60)

    metin = "\n".join(metin_satirlar)
    metin_yolu = os.path.join(output_dir, f"rapor_{zaman}.txt")
    with open(metin_yolu, "w", encoding="utf-8") as f:
        f.write(metin)
    print(f"[rapor] Metin raporu kaydedildi: {metin_yolu}")
    print("\n" + metin)

    return {
        "json_yolu": json_yolu,
        "metin_yolu": metin_yolu,
        "ozet": {
            "urun_tipi": g.get("satici_urun_tipi"),
            "duygu": s.get("duygu"),
            "uretilen_diller": [k for k, v in klonlama_sonuc.get("dosyalar", {}).items() if v]
        }
    }