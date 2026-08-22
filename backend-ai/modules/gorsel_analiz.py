# ============================================================
# Kapadokya Ürün Özellik Çıkarım Sistemi  — v4.0  [MODÜL]
# Kullanım: from modules.gorsel_analiz import gorsel_analiz_calistir
#
# v3 Değişiklikleri (4 görsel test sonucu):
#   - Kulp tespiti: defect eşiği 20→35 ve 15→25
#   - Desen tespiti: yüksek kenar + düşük renk_std → "çark dönme izi" kategorisi eklendi
#   - Netlik uyarı eşiği: 80→60
#
# v3.1 Değişiklikleri (069_05 kase gerçek çıktı):
#   - Desen override: BLIP "line/carved/incised" → "kazıma / çizgi desen"
#   - Netlik uyarı eşiği: 60→50
#
# v3.2 Değişiklikleri (kavanoz gerçek çıktı — beyaz bant + yaprak motifi):
#   - Desen override genişletildi: BLIP "painted/floral/leaf/band" + beyaz renk var → "engobe / astar bant deseni"
#   - Beyaz renk eşiği: 220→210 (beyaz engobe bant renk analizinde yakalanmıyordu)
#
# v3.3 Değişiklikleri (modüler yapı):
#   - BLIP lazy loading: ilk çağrıda yüklenir, tekrar yüklenmez
#   - gorsel_analiz_calistir(image_path, satici_urun_tipi) fonksiyonu eklendi
#   - İnteraktif input() kaldırıldı, parametreler dışarıdan geliyor
#   - plt.show() kaldırıldı (pipeline'da görsel gösterme)
#
# v4.0 Değişiklikleri (clay_pot.png gerçek çıktı — 3 kritik düzeltme):
#   [1] renk_adi_bul(): Turuncu/kızıl kil rengi için yeni koşul eklendi (bejden ÖNCE).
#       Bej/krem eşiği sıkılaştırıldı: g > 140 → g > 150, b > 120 → b > 125.
#       Kültürel tema eşleştirmesine "turuncu / kızıl kil tonu" eklendi.
#       ham_madde_tahmini TOPRAK_RENKLER setine "turuncu / kızıl kil tonu" eklendi.
#   [2] doku_analizi(): GLCM kuantizasyonu 8 → 16 seviye (256/32 → 256/16).
#       LBP eşiği 8.5 → 7.0 (ham kil yüzeylerde lbp_std genellikle 7-9 arası).
#       Sonuç: pütürlü kil yüzeyler "mat/düz" yerine "pürüzlü/tanecikli" çıkar.
#   [3] sekil_analizi(): Kulp false-positive düzeltmesi.
#       aspect_ratio eşiği 0.85 → 0.70 (geniş ağızlı çömlek yanlış kulplu sayılıyordu).
#       hull_bosluk_orani eşiği 0.06 → 0.10 ve defect eşiği 25 → 35 (ikisi birlikte).
#       Yeni form kategorisi: "oval / yuvarlak gövde, geniş ağızlı" (circularity > 0.65).
# ============================================================

import cv2
import json
import torch
import numpy as np
import matplotlib
matplotlib.use("Agg")  # headless — ekran gerektirmez
import matplotlib.pyplot as plt

from PIL import Image
from sklearn.cluster import KMeans
from skimage.feature import graycomatrix, graycoprops, local_binary_pattern
from transformers import BlipProcessor, BlipForConditionalGeneration

# ── BLIP lazy loading ────────────────────────────────────────
_blip_processor = None
_blip_model = None
_blip_device = None

def _blip_yukle():
    global _blip_processor, _blip_model, _blip_device
    if _blip_model is None:
        _blip_device = "cuda" if torch.cuda.is_available() else "cpu"
        print(f"[gorsel_analiz] BLIP modeli yükleniyor... (cihaz: {_blip_device})")
        _blip_processor = BlipProcessor.from_pretrained("Salesforce/blip-image-captioning-base")
        _blip_model = BlipForConditionalGeneration.from_pretrained(
            "Salesforce/blip-image-captioning-base"
        ).to(_blip_device)
        print("[gorsel_analiz] BLIP hazır.")

URUN_TIPLERI = [
    "Kapadokya çömlek",
    "Avanos seramik",
    "Dekoratif obje",
    "Ahşap ürün",
    "Kupa",
    "Tekstil / kumaş ürün",
    "Cam / kristal ürün",
    "Metal ürün",
    "Taş / mermer ürün"
]

# --- BLIP AÇIKLAMASI ---
# Sadece güvenilir çalışan 2 prompt kullanılıyor:
# - "genel": ürünü genel açıkla
# - "motif": yüzey desenini tanımla
# Kulp/renk/şekil BLIP ile güvenilir sonuç vermediği için geometrik analiz kullanılıyor.
BLIP_PROMPTLAR = {
    "genel":  "a photo of",
    "motif":  "the decorative pattern on this clay object includes",
}

def blip_cok_prompt(pil_image, promptlar):
    """BLIP ile çoklu prompt analizi. Lazy loading ile modeli ilk çağrıda yükler."""
    _blip_yukle()
    sonuclar = {}
    for anahtar, prompt in promptlar.items():
        inputs = _blip_processor(pil_image, text=prompt, return_tensors="pt").to(_blip_device)
        with torch.no_grad():
            output = _blip_model.generate(
                **inputs,
                max_new_tokens=25,
                repetition_penalty=2.5,   # döngü cezası
                no_repeat_ngram_size=3,
                num_beams=3,
            )
        yanit = _blip_processor.decode(output[0], skip_special_tokens=True)
        # BLIP prompt'u yanıtın başına ekler — temizle
        if yanit.lower().startswith(prompt.lower()):
            yanit_temiz = yanit[len(prompt):].strip().lstrip(":").strip()
        else:
            yanit_temiz = yanit.strip()
        # Tekrar döngüsü kurtarma: 4 kelimeden fazla tekrar varsa reddet
        kelimeler = yanit_temiz.split()
        if len(kelimeler) >= 4:
            benzersiz_oran = len(set(kelimeler)) / len(kelimeler)
            if benzersiz_oran < 0.5:   # kelimelerin %50'den azı benzersizse döngü var
                yanit_temiz = ""
        sonuclar[anahtar] = yanit_temiz if yanit_temiz else "—"
    return sonuclar


# ============================================================
# ANALİZ FONKSİYONLARI
# ============================================================

def fotograf_kalite_kontrol(img_rgb, mask=None):
    """
    Netlik ve parlaklık yalnızca ürün maskesi içinde hesaplanıyor.
    Arka planın bulanık/parlak olması artık skoru bozmaz.
    """
    gray = cv2.cvtColor(img_rgb, cv2.COLOR_RGB2GRAY)

    # Maske varsa yalnızca ürün bölgesini kullan
    if mask is not None and np.sum(mask == 1) > 200:
        piksel_degerleri = gray[mask == 1]
        parlaklik = float(np.mean(piksel_degerleri))

        # Netlik: sadece maskeli bölge üzerinde Laplacian
        # float64'e çevir, dışarıyı ortalama ile doldur (sınır etkisini azaltır)
        masked_for_lap = gray.astype(np.float64)
        masked_for_lap[mask == 0] = float(np.mean(piksel_degerleri))
        lap = cv2.Laplacian(masked_for_lap, cv2.CV_64F)
        netlik = float(np.var(lap[mask == 1]))
    else:
        parlaklik = float(np.mean(gray))
        netlik = float(cv2.Laplacian(gray, cv2.CV_64F).var())

    uyarilar = []
    if parlaklik < 55:
        uyarilar.append("Fotoğraf karanlık. Daha aydınlık ortamda çekilmelidir.")
    elif parlaklik > 230:
        uyarilar.append("Fotoğraf çok parlak. Işık yansıması azaltılmalıdır.")

    # Eşik 30: ham kil ürünler genellikle düşük kontrast verir
    if netlik < 30:
        uyarilar.append("Fotoğraf bulanık olabilir. Ürün daha net çekilmelidir.")
    elif netlik < 50:
        # mat seramik/kil yüzeyler Laplacian'ı yapısal olarak düşük tutar
        uyarilar.append("Fotoğraf netliği orta düzeyde; daha keskin çekim önerilir.")

    if not uyarilar:
        uyarilar.append("Fotoğraf kalitesi analiz için uygundur.")

    return {
        "parlaklik": round(parlaklik, 2),
        "netlik": round(netlik, 2),
        "uyarilar": uyarilar
    }


def urun_maskesi_olustur(img_rgb):
    """
    GrabCut başarısız olursa HSV renk tabanlı arka plan
    ayrımı deneniyor. Açık/beyaz/gri arka planlar için daha güvenilir.
    """
    h, w = img_rgb.shape[:2]
    mask = np.zeros((h, w), np.uint8)
    rect = (int(w * 0.05), int(h * 0.05), int(w * 0.90), int(h * 0.90))
    bgd_model = np.zeros((1, 65), np.float64)
    fgd_model = np.zeros((1, 65), np.float64)

    try:
        cv2.grabCut(img_rgb, mask, rect, bgd_model, fgd_model, 7, cv2.GC_INIT_WITH_RECT)
        mask_gc = np.where(
            (mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 1, 0
        ).astype("uint8")
    except Exception as e:
        print("GrabCut çalışmadı, renk tabanlı maskeleme deneniyor:", e)
        mask_gc = np.ones((h, w), dtype=np.uint8)

    # GrabCut yeterince iyi çalışmadıysa ürün rengini doğrudan maskele
    if np.sum(mask_gc == 1) < 0.15 * h * w or np.sum(mask_gc == 1) > 0.95 * h * w:
        hsv = cv2.cvtColor(img_rgb, cv2.COLOR_RGB2HSV)
        # Turuncu/kızıl/kahve pişmiş kil renk aralığı (HSV)
        urun_maske = (
            (hsv[:, :, 0] >= 5)  &
            (hsv[:, :, 0] <= 25) &
            (hsv[:, :, 1] > 50)  &
            (hsv[:, :, 2] > 60)
        ).astype(np.uint8)
        kahve_maske = (
            (hsv[:, :, 0] >= 8)  &
            (hsv[:, :, 0] <= 30) &
            (hsv[:, :, 1] > 40)  &
            (hsv[:, :, 2] > 50)
        ).astype(np.uint8)
        mask_gc = np.clip(urun_maske + kahve_maske, 0, 1)

    kernel = np.ones((7, 7), np.uint8)
    mask_gc = cv2.morphologyEx(mask_gc, cv2.MORPH_OPEN,  kernel, iterations=1)
    mask_gc = cv2.morphologyEx(mask_gc, cv2.MORPH_CLOSE, kernel, iterations=3)

    if np.sum(mask_gc == 1) < 200:
        mask_gc = np.ones((h, w), dtype=np.uint8)

    return mask_gc


def renk_adi_bul(rgb):
    r, g, b = int(rgb[0]), int(rgb[1]), int(rgb[2])

    if r > 210 and g > 210 and b > 210:
        return "beyaz / açık ton"   # 220→210, beyaz bant daha kolay yakalanır
    if r < 45  and g < 45  and b < 45:
        return "siyah / koyu ton"
    if b > r + 30 and b > g + 20:
        return "mavi / lacivert tonu"
    if g > r + 30 and g > b + 20:
        return "yeşil tonu"
    if r > 200 and g > 180 and b < 100:
        return "sarı / altın tonu"

    # ── v4.0 DÜZELTMESİ [1]: Turuncu/kızıl kil rengi ──────────────────────
    # Pişmiş kil / ham seramik tipik renk aralığı: r~160-210, g~80-150, b~40-100
    # Bej/krem koşulundan ÖNCE gelmeli; yoksa turuncu beje yanlış düşer.
    # Koşul: r baskın, g orta (80-150), b düşük (<110), r-g farkı belirgin (>40)
    if r > 150 and 70 <= g <= 155 and b < 110 and r - g > 35 and r - b > 60:
        return "turuncu / kızıl kil tonu"

    # ── Bej/krem eşiği sıkılaştırıldı (v4.0) ──────────────────────────────
    # Önceki: g > 140, b > 120 → turuncu yanlışlıkla beje girebiliyordu
    # Yeni:   g > 150, b > 125 → gerçek bej için g ve b daha yüksek olmalı
    if r > 160 and g > 150 and b > 125 and r - b < 60 and g - b < 50:
        return "bej / krem tonu"

    # Mor eşiği: r/b benzer ve her ikisi b'ye yakın olmalı
    if b > 130 and r > 130 and abs(r - b) < 30 and g < r - 20:
        return "mor / lila tonu"

    if r > g + 40 and r > b + 40 and g < 80:
        return "kırmızı / bordo tonu"
    if r > g + 15 and r > b + 20 and r > 100 and b < 130:
        return "kiremit / toprak tonu"
    if r > 80 and g > 50 and b > 30 and r > g + 5 and r > b + 15:
        return "kahverengi / doğal ton"
    if abs(r - g) < 25 and abs(g - b) < 25 and 60 < r < 220:
        return "gri / nötr ton"
    return "karışık renk tonu"


def renk_analizi(img_rgb, mask, k=5):
    pixels = img_rgb[mask == 1]
    if len(pixels) < 50:
        pixels = img_rgb.reshape(-1, 3)
    k = min(k, len(pixels))
    kmeans = KMeans(n_clusters=k, random_state=42, n_init=10)
    kmeans.fit(pixels)
    colors = kmeans.cluster_centers_.astype(int)
    labels, counts = np.unique(kmeans.labels_, return_counts=True)
    sirali = sorted(zip(colors, counts), key=lambda x: x[1], reverse=True)
    renkler_rgb = [x[0].tolist() for x in sirali]
    renk_oranlari = [round(float(x[1] / len(pixels)), 3) for x in sirali]
    ana_renk_rgb = renkler_rgb[0]
    ana_renk = renk_adi_bul(ana_renk_rgb)
    renk_tonlari = []
    for renk in renkler_rgb:
        ad = renk_adi_bul(renk)
        if ad not in renk_tonlari:
            renk_tonlari.append(ad)
    return {
        "ana_renk": ana_renk,
        "ana_renk_rgb": ana_renk_rgb,
        "renk_tonlari": renk_tonlari,
        "renkler_rgb": renkler_rgb,
        "renk_oranlari": renk_oranlari
    }


def sekil_analizi(mask, img_shape):
    """
    v4.0 DÜZELTMESİ [3]: Kulp false-positive düzeltmesi.
    Geniş ağızlı yuvarlak çömlekler convex hull boşluğu nedeniyle yanlışlıkla
    "kulplu" sınıflandırılıyordu. Eşikler sıkılaştırıldı, yeni form eklendi.
    """
    mask_uint8 = (mask * 255).astype(np.uint8)
    contours, _ = cv2.findContours(mask_uint8, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return {"sekil": "belirsiz", "ebat_yorum": "belirlenemedi", "sayisal_ozellikler": {}}

    cnt = max(contours, key=cv2.contourArea)
    area = cv2.contourArea(cnt)
    perimeter = cv2.arcLength(cnt, True)
    x, y, w, h = cv2.boundingRect(cnt)
    aspect_ratio = w / h if h != 0 else 0
    circularity = 4 * np.pi * area / (perimeter ** 2) if perimeter != 0 else 0

    hull = cv2.convexHull(cnt)
    hull_area = cv2.contourArea(hull)
    solidity = area / hull_area if hull_area != 0 else 0
    hull_bosluk_orani = (hull_area - area) / hull_area if hull_area > 0 else 0

    # Convex defect maksimum derinliği (piksel)
    max_defect_derinlik = 0.0
    try:
        hull_idx = cv2.convexHull(cnt, returnPoints=False)
        defects = cv2.convexityDefects(cnt, hull_idx)
        if defects is not None:
            max_defect_derinlik = float(np.max(defects[:, 0, 3]) / 256.0)
    except Exception:
        pass

    gorsel_alani = img_shape[0] * img_shape[1]
    kaplama_orani = round(float(area / gorsel_alani), 3)

    if kaplama_orani < 0.10:       ebat_yorum = "küçük / minyatür"
    elif kaplama_orani < 0.30:     ebat_yorum = "orta-küçük"
    elif kaplama_orani < 0.55:     ebat_yorum = "orta boy"
    elif kaplama_orani < 0.75:     ebat_yorum = "büyük / belirgin"
    else:                          ebat_yorum = "çok büyük / tam kare"

    # ── v4.0: Kulp tespiti eşikleri sıkılaştırıldı ─────────────────────────
    # Önceki sorun: geniş ağızlı çömleğin üst kenarı hull boşluğu yaratıyor
    #   → hull_bosluk_orani > 0.06 AND defect > 25 koşuluna yanlış giriyordu
    #
    # Değişiklikler:
    #   - aspect_ratio eşiği: 0.85 → 0.70  (daha dar form = daha güvenli kulp)
    #   - hull_bosluk_orani eşiği: 0.06 → 0.10 (daha belirgin boşluk gerekli)
    #   - defect eşiği (3. kural): 25 → 35 (ikisi birlikte sıkılaştırıldı)
    kulp_ihtimali = (
        (max_defect_derinlik > 35 and aspect_ratio < 0.70) or   # 0.85 → 0.70
        (max_defect_derinlik > 120) or
        (hull_bosluk_orani > 0.10 and max_defect_derinlik > 35)  # 0.06/25 → 0.10/35
    )

    if kulp_ihtimali:
        sekil = "kulplu / kupa formuna yakın"
    # ── v4.0: Yeni form kategorisi ─────────────────────────────────────────
    # Geniş ağızlı yuvarlak çömlek: circularity yüksek + aspect_ratio orta
    # Önceki kodda bu form "oval/yuvarlatılmış" veya yanlışlıkla "kulplu" çıkıyordu
    elif circularity > 0.65 and aspect_ratio >= 0.70:
        sekil = "oval / yuvarlak gövde, geniş ağızlı"
    elif circularity > 0.75:
        sekil = "dairesel / yuvarlak"
    elif circularity > 0.55:
        sekil = "oval / yuvarlatılmış"
    elif aspect_ratio < 0.55:
        sekil = "uzun ve ince / dikey"
    elif aspect_ratio > 1.6:
        sekil = "geniş / yatay"
    elif h > w * 1.1:
        sekil = "dikey form"
    else:
        sekil = "düzensiz / karmaşık form"

    return {
        "sekil": sekil,
        "ebat_yorum": ebat_yorum,
        "sayisal_ozellikler": {
            "alan_piksel": round(float(area), 2),
            "cevre_piksel": round(float(perimeter), 2),
            "genislik_piksel": int(w),
            "yukseklik_piksel": int(h),
            "en_boy_orani": round(float(aspect_ratio), 2),
            "dairesellik": round(float(circularity), 2),
            "doluluk_solidity": round(float(solidity), 2),
            "hull_bosluk_orani": round(float(hull_bosluk_orani), 3),
            "max_defect_derinlik_px": round(max_defect_derinlik, 1),
            "gorsel_kaplama_orani": kaplama_orani,
            "kulp_ihtimali": bool(kulp_ihtimali)
        }
    }


def doku_analizi(img_rgb, mask):
    """
    v4.0 DÜZELTMESİ [2]: GLCM kuantizasyonu 8 → 16 seviye.
    256/32 = 8 seviye çok kabaydi; ham kil yüzeyinin pütürlü dokusu kayboluyordu.
    256/16 = 16 seviye ile doku detayı korunuyor.
    LBP eşiği 8.5 → 7.0: ham kil yüzeylerde lbp_std genellikle 7-9 arası gelir,
    8.5 eşiği "lifli/desenli" yerine "mat/düz" çıkmasına neden oluyordu.
    """
    gray = cv2.cvtColor(img_rgb, cv2.COLOR_RGB2GRAY)
    pixels = gray[mask == 1]
    if len(pixels) < 50:
        pixels = gray.reshape(-1)
    parlaklik = np.mean(pixels)
    std_dev = np.std(pixels)
    masked_gray = gray.copy()
    ortalama_parlaklik = int(np.mean(gray[mask == 1])) if np.sum(mask == 1) > 0 else 128
    masked_gray[mask == 0] = ortalama_parlaklik

    # ── v4.0: 32 → 16 ile böl; 8 yerine 16 seviye ─────────────────────────
    gray_small = (masked_gray / 16).astype(np.uint8)
    glcm = graycomatrix(gray_small, distances=[1], angles=[0],
                        levels=16, symmetric=True, normed=True)
    contrast = graycoprops(glcm, "contrast")[0, 0]
    homogeneity = graycoprops(glcm, "homogeneity")[0, 0]
    energy = graycoprops(glcm, "energy")[0, 0]

    lbp = local_binary_pattern(gray, 16, 2, method="uniform")
    lbp_pixels = lbp[mask == 1]
    lbp_std = np.std(lbp_pixels) if len(lbp_pixels) > 0 else 0

    if parlaklik > 165 and homogeneity > 0.40 and std_dev < 15:
        doku = "parlak / pürüzsüz"
    elif contrast > 5.5 and std_dev > 50:
        doku = "pürüzlü / tanecikli"
    elif lbp_std > 7.0:
        doku = "pürüzlü / tanecikli"
    elif std_dev > 15 and homogeneity > 0.90:
        # Ham kil: homojenlik yüksek AMA std_dev orta → mat ama dokulu
        doku = "mat / hafif dokulu — ham kil yüzeyi"
    elif homogeneity > 0.65:
        doku = "mat / düz yüzey"
    elif std_dev > 35:
        doku = "desenli / dokulu yüzey"
    else:
        doku = "mat / hafif dokulu"

    return {
        "doku": doku,
        "sayisal_ozellikler": {
            "parlaklik": round(float(parlaklik), 2),
            "kontrast": round(float(contrast), 2),
            "homojenlik": round(float(homogeneity), 2),
            "enerji": round(float(energy), 2),
            "standart_sapma": round(float(std_dev), 2),
            "lbp_std": round(float(lbp_std), 2)
        }
    }


def desen_motif_analizi(img_rgb, mask, blip_motif_yaniti=""):
    """
    BLIP motif yanıtı desen açıklamasına ekleniyor.
    Kelebek, çiçek gibi spesifik motifler artık raporlanabiliyor.
    """
    gray = cv2.cvtColor(img_rgb, cv2.COLOR_RGB2GRAY)
    masked_gray = gray.copy()
    masked_gray[mask == 0] = 0

    edges = cv2.Canny(masked_gray, 30, 80)
    maske_piksel = np.sum(mask == 1)
    kenar_yogunlugu = np.sum(edges > 0) / maske_piksel if maske_piksel > 0 else 0

    fft_shift = np.fft.fftshift(np.fft.fft2(masked_gray.astype(float)))
    magnitude = np.abs(fft_shift)
    h, w = magnitude.shape
    cy, cx = h // 2, w // 2
    r = int(min(h, w) * 0.15)
    y_idx, x_idx = np.ogrid[:h, :w]
    merkez_maske = (y_idx - cy) ** 2 + (x_idx - cx) ** 2 <= r ** 2
    dusuk_f = np.sum(magnitude[merkez_maske])
    toplam_f = np.sum(magnitude)
    yuksek_frekans_orani = 1 - (dusuk_f / toplam_f) if toplam_f > 0 else 0

    urun_pikseller = img_rgb[mask == 1]
    renk_std = np.mean([np.std(urun_pikseller[:, c]) for c in range(3)]) if len(urun_pikseller) > 50 else 0

    desen_skoru = kenar_yogunlugu * 0.5 + yuksek_frekans_orani * 0.3 + min(renk_std / 100, 1) * 0.2

    if desen_skoru < 0.08:
        desen_tipi = "desensiz / sade yüzey"
        motif_aciklama = "Yüzey tekdüze, belirgin motif tespit edilmedi."
    elif desen_skoru < 0.15:
        if kenar_yogunlugu > 0.05:
            desen_tipi = "hafif çizgisel desen"
            motif_aciklama = "Yüzeyde hafif çizgisel izler veya çömlek çarkı dönme izi var."
        else:
            desen_tipi = "minimal / sade desen"
            motif_aciklama = "Çok az detay; gradient veya hafif doku var."
    elif desen_skoru < 0.40:
        # Yüksek kenar yoğunluğu + düşük renk çeşitliliği → çark dönme izi
        if kenar_yogunlugu > 0.12 and renk_std < 45:
            desen_tipi = "çizgisel desen (çömlek çarkı izi)"
            motif_aciklama = "Yüzeyde çömlek çarkına özgü yatay dönme izleri tespit edildi; dekoratif oyma değil."
        elif renk_std > 50:
            desen_tipi = "çok renkli geometrik desen"
            motif_aciklama = "Farklı renklerde geometrik veya floral motifler içeriyor olabilir."
        else:
            desen_tipi = "kabartma / oyma desen"
            motif_aciklama = "Yüzeyde kabartma, kazıma veya oyma tekniğiyle yapılmış motifler var."
    else:
        if renk_std > 55:
            desen_tipi = "yoğun çok renkli desen (İznik/Çini stili)"
            motif_aciklama = "Yoğun ve renkli; İznik çinisi, Türk ebru veya geleneksel el boyama stili."
        else:
            desen_tipi = "kabartma / oyma desen"
            motif_aciklama = "Yüzeyde kabartma, kazıma veya oyma tekniğiyle yapılmış yoğun motifler var."

    # BLIP motif yanıtı varsa açıklamaya ekle
    if blip_motif_yaniti and len(blip_motif_yaniti) > 3:
        motif_aciklama += f" (Görsel analiz: {blip_motif_yaniti})"

    # BLIP motif yanıtına göre desen tipini override et
    blip_lower = blip_motif_yaniti.lower() if blip_motif_yaniti else ""

    # Kazıma / çizgi: line, carved, incised, scratch, groove, etched
    kazima_anahtar = ["line", "carved", "incised", "scratch", "groove", "etched"]
    # Boya / engobe: painted, floral, leaf, plant, band, stripe, geometric
    boyali_anahtar = ["painted", "floral", "leaf", "plant", "band", "stripe", "geometric", "flower"]

    if any(k in blip_lower for k in kazima_anahtar):
        desen_tipi = "kazıma / çizgi desen"
        motif_aciklama = (
            "Yüzeyde kazıma veya çizgi tekniğiyle yapılmış motifler tespit edildi. "
            f"(Görsel analiz: {blip_motif_yaniti})"
        )
    elif any(k in blip_lower for k in boyali_anahtar):
        # el boyama / engobe bant deseni tespiti
        beyaz_var = any(renk_adi_bul(r) in ["beyaz / açık ton", "bej / krem tonu"]
                        for r in urun_pikseller[::500].tolist()) if len(urun_pikseller) > 500 else False
        if beyaz_var and renk_std > 35:
            desen_tipi = "engobe / astar bant deseni"
            motif_aciklama = (
                "Beyaz/açık astar (engobe) üzerine kazıma veya boya ile yapılmış bant deseni. "
                "Geleneksel Anadolu çömlekçiliğinde yaygın teknik. "
                f"(Görsel analiz: {blip_motif_yaniti})"
            )
        else:
            desen_tipi = "el boyama / dekoratif desen"
            motif_aciklama = (
                "Yüzeyde el boyama veya dekoratif motif uygulaması tespit edildi. "
                f"(Görsel analiz: {blip_motif_yaniti})"
            )

    return {
        "desen_tipi": desen_tipi,
        "motif_aciklama": motif_aciklama,
        "sayisal_ozellikler": {
            "kenar_yogunlugu": round(float(kenar_yogunlugu), 4),
            "yuksek_frekans_orani": round(float(yuksek_frekans_orani), 4),
            "renk_std": round(float(renk_std), 2),
            "desen_skoru": round(float(desen_skoru), 4)
        }
    }


def ham_madde_tahmini(renk_sonucu, doku_sonucu, desen_sonucu, satici_urun_tipi):
    ana_renk = renk_sonucu["ana_renk"]
    renk_tonlari = renk_sonucu["renk_tonlari"]
    doku = doku_sonucu["doku"]
    parlaklik = doku_sonucu["sayisal_ozellikler"]["parlaklik"]
    renk_std = desen_sonucu["sayisal_ozellikler"]["renk_std"]

    # ── v4.0 DÜZELTMESİ [1b]: "turuncu / kızıl kil tonu" sete eklendi ──────
    # Önceden bu renk TOPRAK_RENKLER'de yoktu → ham madde tahmini "karma malzeme" çıkıyordu
    TOPRAK_RENKLER = {
        "kiremit / toprak tonu",
        "kahverengi / doğal ton",
        "kırmızı / bordo tonu",
        "bej / krem tonu",
        "turuncu / kızıl kil tonu"   # v4.0: eklendi
    }

    toprak_var = any(t in TOPRAK_RENKLER for t in renk_tonlari) or ana_renk in TOPRAK_RENKLER

    if toprak_var:
        if doku in [
            "mat / düz yüzey",
            "pürüzlü / tanecikli",
            "mat / hafif dokulu",
            "desenli / dokulu yüzey",
            "mat / hafif dokulu — ham kil yüzeyi",   # v4.1: yeni etiket eklendi
        ]:
            gorsel_tahmin = "çamur / seramik / pişmiş toprak"
        else:
            gorsel_tahmin = "seramik / boyalı toprak ürün"
    elif parlaklik > 160 and doku == "parlak / pürüzsüz":
        if ana_renk in ["gri / nötr ton", "siyah / koyu ton"]:
            gorsel_tahmin = "metal / çelik"
        else:
            gorsel_tahmin = "cam / porselen / glazürlü seramik"
    elif ana_renk == "kahverengi / doğal ton" and doku == "lifli / desenli":
        gorsel_tahmin = "ahşap"
    elif renk_std > 55:
        gorsel_tahmin = "boyalı seramik / çini / tekstil"
    elif ana_renk in ["beyaz / açık ton", "bej / krem tonu"] and doku == "parlak / pürüzsüz":
        gorsel_tahmin = "porselen / beyaz seramik"
    elif ana_renk == "gri / nötr ton":
        gorsel_tahmin = "taş / mermer / beton"
    else:
        gorsel_tahmin = "karma malzeme / belirlenemeyen"

    URUN_MADDE_MAP = {
        "Kapadokya çömlek":       ["çamur", "seramik", "toprak"],
        "Avanos seramik":         ["seramik", "çini", "boyalı"],
        "Kupa":                   ["seramik", "porselen", "cam", "çamur", "toprak"],
        "Ahşap ürün":             ["ahşap"],
        "Dekoratif obje":         ["seramik", "taş", "metal", "cam", "reçine"],
        "Tekstil / kumaş ürün":   ["tekstil", "kumaş"],
        "Cam / kristal ürün":     ["cam", "kristal"],
        "Metal ürün":             ["metal", "çelik"],
        "Taş / mermer ürün":      ["taş", "mermer"]
    }
    beklenen = URUN_MADDE_MAP.get(satici_urun_tipi, [])
    uyum = any(k in gorsel_tahmin for k in beklenen)
    uyum_notu = (
        "Görsel analiz satıcı bilgisiyle uyumlu."
        if uyum else
        f"⚠️ Görsel analiz '{gorsel_tahmin}' tahmin etti; satıcı tipiyle çelişiyor olabilir."
    )
    return {"gorsel_tahmin": gorsel_tahmin, "satici_urun_tipi": satici_urun_tipi, "uyum_notu": uyum_notu}


def kulturel_tema_eslestir(renk_sonucu, desen_sonucu, hf_aciklama, satici_urun_tipi):
    TEMALAR = {
        "avanos_comlekcilik": {
            "kelimeler": ["pot", "clay", "ceramic", "bowl", "vessel", "pottery", "mug", "cup", "handle"],
            # ── v4.0 DÜZELTMESİ [1c]: "turuncu / kızıl kil tonu" tema renk listesine eklendi
            "renkler":   ["kiremit / toprak tonu", "kahverengi / doğal ton",
                          "kırmızı / bordo tonu", "bej / krem tonu",
                          "turuncu / kızıl kil tonu"],   # v4.0: eklendi
            "tanim":     "Avanos çömlekçiliği — Kızılırmak kili kullanılan 4000 yıllık gelenek.",
            "not":       "Avanos, Kapadokya'nın en önemli çömlekçilik merkezidir."
        },
        "iznik_cini": {
            "kelimeler": ["plate", "tile", "painted", "decorated", "floral", "blue", "ornament"],
            "renkler":   ["mavi / lacivert tonu", "turuncu / sıcak ton", "kırmızı / bordo tonu"],
            "tanim":     "İznik/Kütahya çini sanatı — geleneksel Türk floral ve geometrik motifleri.",
            "not":       "Osmanlı döneminden gelen el boyama geleneği; lale, karanfil ve rumi motifleri karakteristiktir."
        },
        "kapadokya_hatirasi": {
            "kelimeler": ["balloon", "fairy chimney", "cappadocia", "kapadokya", "souvenir", "figure"],
            "renkler":   ["bej / krem tonu", "kahverengi / doğal ton"],
            "tanim":     "Kapadokya hatıra ürünü — peribacası, balon veya yerleşim figürleri.",
            "not":       "Göreme ve Ürgüp bölgelerine özgü peri bacası ve balon temalı objeler."
        },
        "modern_kupa": {
            "kelimeler": ["mug", "cup", "coffee", "kapadokya", "starbucks"],
            "renkler":   ["beyaz / açık ton", "sarı / altın tonu"],
            "tanim":     "Bölgesel tasarımlı modern kupa / anı ürünü.",
            "not":       "Kapadokya temalı modern baskılı ürünler; turizm ekonomisinin önemli parçası."
        },
        "genel_turistik": {
            "kelimeler": [],
            "renkler":   [],
            "tanim":     "Genel Kapadokya el sanatı veya turistik ürün.",
            "not":       "Kapadokya bölgesine ait yerel üretim ürün."
        }
    }
    aciklama = hf_aciklama.lower()
    ana_renk = renk_sonucu["ana_renk"]
    desen_tipi = desen_sonucu["desen_tipi"]
    skorlar = {}
    for adi, tema in TEMALAR.items():
        skor = sum(2 for kw in tema["kelimeler"] if kw in aciklama)
        if ana_renk in tema["renkler"]:
            skor += 1
        if "çini" in desen_tipi or "geometrik" in desen_tipi:
            if adi == "iznik_cini":
                skor += 2
        if "kapadokya" in satici_urun_tipi.lower() and adi in ["kapadokya_hatirasi", "avanos_comlekcilik"]:
            skor += 1
        skorlar[adi] = skor
    en_iyi = max(skorlar, key=skorlar.get)
    if skorlar[en_iyi] == 0:
        en_iyi = "genel_turistik"
    return {
        "tema_adi": en_iyi,
        "tema_tanim": TEMALAR[en_iyi]["tanim"],
        "kultur_notu": TEMALAR[en_iyi]["not"],
        "tema_skorlari": skorlar
    }


def satici_geri_bildirimi_uret(kalite_sonucu, mask, ham_madde_sonucu):
    mesajlar = list(kalite_sonucu["uyarilar"])
    # "uygundur" mesajını geri bildirimden çıkar
    mesajlar = [m for m in mesajlar if "uygundur" not in m]
    mask_orani = np.sum(mask == 1) / mask.size
    if mask_orani < 0.15:
        mesajlar.append("Ürün fotoğrafta küçük kalmış olabilir. Daha yakından çekim önerilir.")
    elif mask_orani > 0.90:
        mesajlar.append("Arka plan ürünle birlikte algılanmış olabilir. Daha sade arka plan önerilir.")
    if "⚠️" in ham_madde_sonucu["uyum_notu"]:
        mesajlar.append(ham_madde_sonucu["uyum_notu"])
    if not mesajlar:
        mesajlar.append("Fotoğraf ve ürün bilgileri analiz için uygundur.")
    return mesajlar


# ============================================================
# ANA MODÜL FONKSİYONU — main.py'den çağrılır
# ============================================================

def gorsel_analiz_calistir(image_path: str, satici_urun_tipi: str, gorsel_kaydet: str = None) -> dict:
    """
    Parametreler:
        image_path       : Görsel dosya yolu (jpg/png)
        satici_urun_tipi : URUN_TIPLERI listesinden biri
        gorsel_kaydet    : Renk paleti PNG kayıt yolu (None = kaydetme)

    Döndürür:
        final_sonuc (dict) — JSON serileştirilebilir
    """
    print(f"\n[gorsel_analiz] Başlatılıyor: {image_path}")
    print(f"[gorsel_analiz] Ürün tipi: {satici_urun_tipi}")

    pil_image = Image.open(image_path).convert("RGB")
    img_rgb = np.array(pil_image)
    print(f"[gorsel_analiz] Görsel boyutu: {img_rgb.shape[1]}x{img_rgb.shape[0]} piksel")

    # BLIP
    print("[gorsel_analiz] BLIP çoklu analiz yapılıyor...")
    blip_sonuclar = blip_cok_prompt(pil_image, BLIP_PROMPTLAR)
    hf_aciklama = blip_sonuclar["genel"]
    print(f"[gorsel_analiz] BLIP genel: {hf_aciklama}")
    print(f"[gorsel_analiz] BLIP motif: {blip_sonuclar['motif']}")

    print("[1/7] Ürün maskesi oluşturuluyor...")
    mask = urun_maskesi_olustur(img_rgb)

    print("[2/7] Fotoğraf kalite kontrolü (maskelenmiş bölge)...")
    kalite_sonucu = fotograf_kalite_kontrol(img_rgb, mask)

    print("[3/7] Renk analizi...")
    renk_sonucu = renk_analizi(img_rgb, mask)

    # DEBUG
    print(f"[DEBUG] Ana renk RGB: {renk_sonucu['ana_renk_rgb']}")
    print(f"[DEBUG] Tüm renkler: {list(zip(renk_sonucu['renkler_rgb'], renk_sonucu['renk_oranlari']))}")

    print("[4/7] Şekil ve ebat analizi...")
    sekil_sonucu = sekil_analizi(mask, img_rgb.shape)

    # DEBUG
    print(f"[DEBUG] Şekil sayısallar: {sekil_sonucu['sayisal_ozellikler']}")

    print("[5/7] Doku analizi...")
    doku_sonucu = doku_analizi(img_rgb, mask)

    # DEBUG
    print(f"[DEBUG] Doku sayısallar: {doku_sonucu['sayisal_ozellikler']}")
    print(f"[DEBUG] Doku etiketi: {doku_sonucu['doku']}")
    print(f"[DEBUG] Şekil etiketi: {sekil_sonucu['sekil']}")

    print("[6/7] Desen / motif analizi...")
    desen_sonucu = desen_motif_analizi(img_rgb, mask, blip_sonuclar.get("motif", ""))

    print("[7/7] Ham madde ve kültürel tema...")
    ham_madde_sonucu = ham_madde_tahmini(renk_sonucu, doku_sonucu, desen_sonucu, satici_urun_tipi)
    tema_sonucu = kulturel_tema_eslestir(renk_sonucu, desen_sonucu, hf_aciklama, satici_urun_tipi)
    satici_mesajlari = satici_geri_bildirimi_uret(kalite_sonucu, mask, ham_madde_sonucu)

    # ── Renk paleti kaydet ───────────────────
    if gorsel_kaydet:
        plt.figure(figsize=(10, 2))
        for i, color in enumerate(renk_sonucu["renkler_rgb"]):
            plt.subplot(1, len(renk_sonucu["renkler_rgb"]), i + 1)
            plt.imshow([[np.array(color) / 255]])
            plt.axis("off")
            plt.title(
                f"{renk_adi_bul(color)}\nRGB{color}\n%{round(renk_sonucu['renk_oranlari'][i]*100,1)}",
                fontsize=7
            )
        plt.suptitle("Baskın Renkler (Ürün Maskesi İçinde)")
        plt.tight_layout()
        plt.savefig(gorsel_kaydet, dpi=150)
        plt.close()
        print(f"[gorsel_analiz] Renk paleti kaydedildi: {gorsel_kaydet}")

    # ── Final JSON ──────────────────────────
    final_sonuc = {
        "satici_urun_tipi": satici_urun_tipi,
        "blip_aciklama": hf_aciklama,
        "blip_motif": blip_sonuclar.get("motif", "—"),
        "renk": {
            "ana_renk": renk_sonucu["ana_renk"],
            "ana_renk_rgb": renk_sonucu["ana_renk_rgb"],
            "renk_tonlari": renk_sonucu["renk_tonlari"],
            "renkler_rgb": renk_sonucu["renkler_rgb"],
            "renk_oranlari": renk_sonucu["renk_oranlari"]
        },
        "sekil": {
            "sekil_tanimi": sekil_sonucu["sekil"],
            "ebat_yorum": sekil_sonucu["ebat_yorum"],
            "sayisal_ozellikler": sekil_sonucu["sayisal_ozellikler"]
        },
        "doku": {
            "doku_tanimi": doku_sonucu["doku"],
            "sayisal_ozellikler": doku_sonucu["sayisal_ozellikler"]
        },
        "desen": {
            "desen_tipi": desen_sonucu["desen_tipi"],
            "motif_aciklama": desen_sonucu["motif_aciklama"],
            "sayisal_ozellikler": desen_sonucu["sayisal_ozellikler"]
        },
        "ham_madde": {
            "gorsel_tahmin": ham_madde_sonucu["gorsel_tahmin"],
            "uyum_notu": ham_madde_sonucu["uyum_notu"]
        },
        "kulturel_tema": {
            "tema_adi": tema_sonucu["tema_adi"],
            "tema_tanim": tema_sonucu["tema_tanim"],
            "kultur_notu": tema_sonucu["kultur_notu"]
        },
        "fotograf_kalitesi": kalite_sonucu,
        "satici_geri_bildirimi": satici_mesajlari
    }

    print("[gorsel_analiz] Tamamlandı.")
    return final_sonuc