# Perinova

> **Her eser bir elin izini taşır.**  
> Kapadokya el sanatlarını ekranda değil, yaşanır kılan dijital vitrin.

**QR · AR · 3D Mağara Sahnesi · Çok Dilli Ses · Yapay Zeka Pipeline**

---

[![Perinova Demo](https://img.youtube.com/vi/eEdGuVNHkZc/maxresdefault.jpg)](https://www.youtube.com/watch?v=eEdGuVNHkZc)

> 🎬 Demo videosunu izlemek için görsele tıklayın.

---

## Problem

Kapadokya'da 47 yıldır çömlek yapan bir usta var. Almanya'da onu arayan bir alıcı da var. İkisi hiç buluşamıyor.

Usta ne İngilizce biliyor, ne platform biliyor, ne dijital kimliği var. Alıcı ise ekranda gördüğü çömleğin evinde nasıl duracağını, o atölyenin gerçekten var olup olmadığını bilemiyor. Satın almadan önce görmek, hissetmek, bağ kurmak istiyor.

Bu uçurum — bir tarafta dijital dünyaya erişemeyen milyonlarca KOBİ, diğer tarafta güvenemediği için vazgeçen milyonlarca alıcı — Perinova'nın çözdüğü problemdir.

---

## Çözüm

Perinova, Anadolu zanaatkârlarının **ürününü değil, kimliğini** küresel pazara taşır.

Usta sadece fotoğraf ve ses yükler. Platform bunu otomatik olarak şuna dönüştürür:

- **3D mağara deneyimi** — alıcı tarayıcıda Kapadokya atölyesine giriyor
- **8 dilli usta sesi** — Mustafa Usta kendi sesiyle, Almanca, hikayesini anlatıyor  
- **AR ürün deneyimi** — çömlek masaya oturuyor, satın almadan önce evinizde görüyorsunuz
- **Tek QR ile paylaşım** — usta QR üretir, alıcı okutunca tüm deneyim açılır

---

## Demo

| Ekran | Açıklama |
|-------|----------|
| Ana Vitrin | Ürün listesi, çoklu para birimi, 3D önizleme |
| Ürün Detay | Galeri, özellikler, ses hikayesi, AR butonu |
| AR Sahnesi | 3D mağara + çömlek + eller animasyonu, WebXR & Quick Look |
| Satıcı Stüdyosu | Fotoğraf yükle, ses ekle, QR üret |

---

## Özellikler

### Alıcı Deneyimi
- Ürün kartından 3D detay sayfasına geçiş
- Tarayıcıda interaktif mağara sahnesi (OrbitControls ile döndür, yaklaştır)
- **"Masanda Gör"** — AR ile ürünü gerçek ortamında gör
  - Android: WebXR ile zemine yerleştirme
  - iPhone: Apple Quick Look (uygulama indirmeden)
- Çok dilli ses hikayesi — ustanın kendi sesiyle, seçilen dilde
- 22 para birimi desteği, gerçek zamanlı kur çevirisi

### Satıcı Deneyimi
- Fotoğraf galerisi yükleme (maks. 3, drag & drop)
- Ses kaydı yükleme
- Ürün bilgileri formu
- Tek tıkla QR kod üretimi ve indirme

### Yapay Zeka Pipeline
- Ürün fotoğrafından otomatik görsel analiz (renk, şekil, doku, desen)
- Satıcı ses kaydından transkripsiyon ve duygu analizi
- 5 dilde kültürel satış hikayesi üretimi
- Satıcının ses tonuyla çok dilli ses klonlama

---

## Teknoloji Stack

### Frontend
| Teknoloji | Kullanım |
|-----------|----------|
| React 19 + TypeScript | Ana framework |
| Vite | Build tool |
| React Router | Çok sayfalı yapı (`/`, `/urun/:id`, `/ar/:id`) |
| Three.js + React Three Fiber | 3D mağara sahnesi |
| @react-three/drei | OrbitControls, Environment, Sparkles |
| @react-three/xr | WebXR AR oturumu |
| @google/model-viewer | iOS Quick Look AR |
| qrcode | QR kod üretimi |

### Yapay Zeka (Backend Pipeline)
| Teknoloji | Kullanım |
|-----------|----------|
| BLIP (Salesforce) | Ürün görseli açıklaması |
| OpenCV + scikit-image | Renk, şekil, doku analizi |
| OpenAI Whisper | Türkçe ses → metin |
| Librosa | Pitch, enerji, tempo analizi |
| Ollama (LLaMA 3 8B) | 5 dilde satış hikayesi üretimi |
| Coqui TTS (XTTS v2) | Ses klonlama ile çok dilli seslendirme |

---

## Kurulum

### Frontend

```bash
cd perinova
npm install
npm run dev
```

Mobil QR testi için:

```bash
npm run dev -- --host
```

Terminalde çıkan `Network:` IP'sini `.env` dosyasına ekle:

```env
VITE_AR_QR_ORIGIN=http://192.168.x.x:5173
VITE_IOS_MV_SCALE=0.1
VITE_IOS_POT_USDZ=/models/clay_pot_small.usdz
```

### Yapay Zeka Pipeline

```bash
cd ai-pipeline
pip install -r requirements.txt

# Japonca ses için ek paketler
pip install cutlet fugashi unidic-lite

# Ollama kurulumu
ollama pull llama3:8b
```

Kullanım:

```bash
python main.py \
  --gorsel urun.jpg \
  --ses satis.wav \
  --urun-tipi "Kapadokya çömlek"
```

---

## Proje Yapısı

```
perinova/
├── src/
│   ├── AppRouter.tsx          # Route yönetimi (/, /urun/:id, /ar/:id)
│   ├── App.tsx                # Ana vitrin + satıcı stüdyosu
│   ├── ARViewer.tsx           # 3D sahne + WebXR + Quick Look
│   ├── ProductDetailRoute.tsx # Ürün detay sayfası
│   ├── ShopCurrencyContext.tsx # Çoklu para birimi state
│   ├── catalog.ts             # Vitrin ürün tanımları
│   ├── platform.tsx           # iOS / Android tespiti
│   └── utils/
│       ├── currency.ts        # Kur çevirme fonksiyonları
│       └── arShareOrigin.ts   # QR URL yönetimi
├── public/
│   ├── models/                # GLB + USDZ dosyaları
│   ├── videos/                # Hero videoları
│   ├── ses/                   # Çok dilli ses dosyaları
│   └── exchange-rates.txt     # Günlük kur verileri
└── ai-pipeline/
    ├── main.py                # Pipeline giriş noktası
    └── modules/
        ├── gorsel_analiz.py   # BLIP + OpenCV görsel analiz
        ├── ses_analiz.py      # Whisper + Librosa ses analiz
        ├── hikayestirme.py    # Ollama LLM hikaye üretimi
        ├── ses_klonlama.py    # XTTS v2 ses klonlama
        └── rapor.py           # JSON + TXT rapor üretimi
```

---

## Yapay Zeka Pipeline Çıktısı

Bir ürün fotoğrafı ve ses kaydından pipeline şunları üretir:

```
outputs/
├── rapor_YYYYMMDD_HHMMSS.json  # Tam analiz çıktısı
├── rapor_YYYYMMDD_HHMMSS.txt   # Okunabilir rapor
├── renk_paleti.png              # Görsel renk analizi
├── turkish.wav                  # Türkçe ses klonu
├── english.wav                  # İngilizce ses klonu
├── german.wav                   # Almanca ses klonu
├── japanese.wav                 # Japonca ses klonu
└── korean.wav                   # Korece ses klonu
```

---

## AR Nasıl Çalışır?

```
Satıcı QR üretir
        ↓
Alıcı telefon kamerasıyla okutur
        ↓
Tarayıcıda /ar/:id açılır (uygulama indirme yok)
        ↓
Android → WebXR ile zemine yerleştirme
iPhone  → Apple Quick Look ile masaya yerleştirme
```

---

## Ekip

Kapadokya Hackathon 2026 — Cave2Cloud teması  
**Perinova** — Her eser bir elin izini taşır.

---

## Lisans

Bu proje Kapadokya Hackathon kapsamında geliştirilmiştir.
