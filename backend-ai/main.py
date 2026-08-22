#!/usr/bin/env python3
# ============================================================
# Kapadokya Satış Hikayeleştirme Pipeline — main.py  v3.0
#
# Kullanım:
#   python main.py --gorsel urun.jpg --ses satis.mp4 --urun-tipi "Kapadokya çömlek"
#
# Ya da interaktif mod (argüman verilmezse):
#   python main.py
#
# Japonca ses için gerekli:
#   pip install cutlet fugashi unidic-lite
#
# Çıktılar (outputs/ klasörüne):
#   rapor_YYYYMMDD_HHMMSS.json     — tam pipeline çıktısı
#   rapor_YYYYMMDD_HHMMSS.txt      — insan okunabilir rapor
#   renk_paleti.png                — görsel renk analizi
#   turkish.wav / english.wav / german.wav / japanese.wav / korean.wav
#
# v3.0 değişiklikleri:
#   - Hikayeleştirme: her dil için ayrı görsel özet (dile özgü terimler)
#   - Ses klonlama: dil bazlı speed/temperature (Almanca yavaş, Japonca nazik vb.)
#   - Rapor: sekil_tanimi çift fallback ile güvenli erişim
# ============================================================

import argparse
import os
import sys

# ── Modül importları ─────────────────────────────────────────
from modules.gorsel_analiz import gorsel_analiz_calistir, URUN_TIPLERI
from modules.ses_analiz import ses_analiz_calistir
from modules.hikayestirme import hikayeler_uret
from modules.ses_klonlama import ses_klonla
from modules.rapor import rapor_olustur


OUTPUT_DIR = "outputs"


def interaktif_giris():
    """Argüman verilmediğinde kullanıcıdan bilgi alır."""
    print("\n" + "=" * 55)
    print("  KAPADOKYA SATIŞ HİKAYELEŞTİRME SİSTEMİ  v2.0")
    print("=" * 55)

    gorsel = input("\nGörsel dosya yolu (jpg/png): ").strip()
    if not os.path.exists(gorsel):
        print(f"HATA: Görsel bulunamadı: {gorsel}")
        sys.exit(1)

    ses = input("Ses dosyası yolu (mp4/mp3/wav): ").strip()
    if not os.path.exists(ses):
        print(f"HATA: Ses dosyası bulunamadı: {ses}")
        sys.exit(1)

    print("\nÜrün tipi seçin:")
    for i, u in enumerate(URUN_TIPLERI, 1):
        print(f"  {i}. {u}")
    secim = int(input("Numara: ")) - 1
    urun_tipi = URUN_TIPLERI[secim]

    return gorsel, ses, urun_tipi


def main():
    parser = argparse.ArgumentParser(description="Kapadokya Satış Hikayeleştirme Pipeline v2.0")
    parser.add_argument("--gorsel",       type=str, help="Görsel dosya yolu")
    parser.add_argument("--ses",          type=str, help="Ses dosyası yolu")
    parser.add_argument("--urun-tipi",    type=str, help="Ürün tipi (URUN_TIPLERI listesinden)")
    parser.add_argument("--ollama-model", type=str, default="llama3:8b",
                        help="Ollama model adı (llama3.1:8b veya mistral:7b önerilir)")
    parser.add_argument("--ollama-url",   type=str, default="http://localhost:11434",
                        help="Ollama URL")
    parser.add_argument("--whisper",      type=str, default="medium",
                        help="Whisper model boyutu (tiny/base/small/medium/large)")
    parser.add_argument("--gpu",          action="store_true",
                        help="XTTS için GPU kullan")
    parser.add_argument("--ses-atla",     action="store_true",
                        help="Ses klonlama adımını atla")
    parser.add_argument("--hiz",          type=float, default=1.08,
                        help="XTTS konuşma hızı global varsayılanı (dil bazlı parametreler bunu override eder)")

    args = parser.parse_args()

    os.makedirs(OUTPUT_DIR, exist_ok=True)

    # ── Giriş bilgileri ──────────────────────────────────────
    if args.gorsel and args.ses and args.urun_tipi:
        gorsel_yolu = args.gorsel
        ses_yolu = args.ses
        urun_tipi = args.urun_tipi
    else:
        gorsel_yolu, ses_yolu, urun_tipi = interaktif_giris()

    print(f"\n{'='*55}")
    print(f"  Görsel : {gorsel_yolu}")
    print(f"  Ses    : {ses_yolu}")
    print(f"  Ürün   : {urun_tipi}")
    print(f"  Model  : {args.ollama_model}")
    print(f"  Hız    : {args.hiz}x")
    print(f"{'='*55}\n")

    # ── ADIM 1: Görsel Analiz ─────────────────────────────────
    print("\n▶ ADIM 1/4 — Görsel Analiz")
    gorsel_json = gorsel_analiz_calistir(
        image_path=gorsel_yolu,
        satici_urun_tipi=urun_tipi,
        gorsel_kaydet=os.path.join(OUTPUT_DIR, "renk_paleti.png")
    )

    # ── ADIM 2: Ses Analiz ───────────────────────────────────
    print("\n▶ ADIM 2/4 — Ses Analiz")
    ses_sonuc = ses_analiz_calistir(
        audio_path=ses_yolu,
        model_boyutu=args.whisper
    )

    # ── ADIM 3: Hikayeleştirme ───────────────────────────────
    print("\n▶ ADIM 3/4 — Hikayeleştirme (5 dil)")
    hikayeler = hikayeler_uret(
        gorsel_json=gorsel_json,
        ses_sonuc=ses_sonuc,
        ollama_model=args.ollama_model,
        ollama_url=args.ollama_url
    )

    # ── ADIM 4: Ses Klonlama ─────────────────────────────────
    if args.ses_atla:
        print("\n▶ ADIM 4/4 — Ses klonlama ATLANDI (--ses-atla)")
        klonlama_sonuc = {"dosyalar": {}, "kalite": {}}
    else:
        print("\n▶ ADIM 4/4 — Ses Klonlama (XTTS v2)")
        klonlama_sonuc = ses_klonla(
            hikayeler=hikayeler,
            speaker_wav=ses_yolu,
            output_dir=OUTPUT_DIR,
            gpu=args.gpu,
            speed=args.hiz
        )

    # ── RAPOR ─────────────────────────────────────────────────
    print("\n▶ RAPOR oluşturuluyor...")
    rapor_sonuc = rapor_olustur(
        gorsel_json=gorsel_json,
        ses_sonuc=ses_sonuc,
        hikayeler=hikayeler,
        klonlama_sonuc=klonlama_sonuc,
        output_dir=OUTPUT_DIR
    )

    print(f"\n✅ Pipeline tamamlandı!")
    print(f"   JSON : {rapor_sonuc['json_yolu']}")
    print(f"   Rapor: {rapor_sonuc['metin_yolu']}")
    print(f"   Sesler → {OUTPUT_DIR}/")

    # Japonca kurulum hatırlatması
    dosyalar = klonlama_sonuc.get("dosyalar", {})
    if dosyalar.get("japanese") is None and not args.ses_atla:
        print("\n💡 Japonca ses için: pip install cutlet fugashi unidic-lite")


if __name__ == "__main__":
    main()