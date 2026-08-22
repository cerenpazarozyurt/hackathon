# Perinova Yapay Zeka Pipeline 

> Yapay zeka destekli, çok dilli ürün pazarlama içeriği üretim sistemi.  
> Kapadokya bölgesi el sanatları ve turistik ürünler için optimize edilmiştir.

---

## Backend ve AI Özellikleri

Bu klasör, projenin **backend (sunucu tarafı)** ve **yapay zeka** bileşenlerini içerir. Tüm AI/ML işlemleri bu modülde gerçekleştirilir.

### AI/ML Özellikleri

| Özellik | Teknoloji | Açıklama |
|---------|-----------|----------|
| **Görsel Analizi** | BLIP (Salesforce), OpenCV, scikit-image | Ürün fotoğraflarından renk, şekil, doku, desen analizi |
| **Ses Tanıma (STT)** | OpenAI Whisper | Satıcı sesinin metne çevrilmesi (Türkçe) |
| **Duygu Analizi** | Librosa (akustik özellikler) | Pitch, enerji, tempo analizi ile ses tonu profili |
| **LLM Metin Üretimi** | Ollama (LLaMA 3 8B) | 5 dilde kültürel satış hikayesi üretimi |
| **Ses Klonlama (TTS)** | Coqui TTS (XTTS v2) | Satıcı ses tonunu koruyarak çok dilli ses sentezi |
| **Kümeleme** | scikit-learn KMeans | Dominant renk analizi |
| **Görsel Özellik** | GLCM, LBP | Doku ve yüzey analizi |

### API ve Servisler

- **Ollama API**: Yerel LLM inference sunucusu
- **REST entegrasyonu**: Frontend ile JSON tabanlı veri alışverişi
- **Dosya işleme**: Görsel ve ses dosyalarının işlenmesi

---

## Proje Özeti

Bu pipeline, satıcıların ürün fotoğrafları ve ses kayıtlarından otomatik olarak profesyonel satış hikayeleri üretir. Sistem 5 dilde (Türkçe, İngilizce, Almanca, Japonca, Korece) kültürel olarak adapte edilmiş içerik ve satıcının kendi ses tonuyla klonlanmış ses dosyaları oluşturur.

**Teknik Altyapı:**
- Görsel Analiz: BLIP, OpenCV, scikit-image
- Ses Analiz: OpenAI Whisper, Librosa
- Metin Üretimi: Ollama (LLaMA 3 8B)
- Ses Sentezi: Coqui TTS (XTTS v2)

---

## Sistem Mimarisi

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                        PERİNOVA PIPELINE                                    │
└─────────────────────────────────────────────────────────────────────────────┘

    Girdi                              İşlem                               Çıktı
┌─────────────┐
│  urun.jpg   │──────┐
│  (ürün      │      │    ┌─────────────────────────┐
│  fotoğrafı) │      └───►│  [1] GÖRSEL ANALİZ      │──────┐
└─────────────┘           │  • BLIP açıklama        │      │
                          │  • Renk analizi (KMeans)│      │    ┌─────────────────────────┐
┌─────────────┐           │  • Şekil tespiti        │      └───►│  [3] HİKAYELEŞTİRME     │
│  satis.wav  │──────┐    │  • Doku analizi (GLCM)  │           │  • Ollama LLM           │
│  (satıcı    │      │    │  • Desen tespiti        │      ┌────│  • 5 dilde prompt       │
│  sesi)      │      └───►│  • Kültürel tema        │      │    │  • Kültürel tonlama     │
└─────────────┘           └─────────────────────────┘      │    └─────────────────────────┘
                                                          │
                           ┌─────────────────────────┐    │              │
                           │  [2] SES ANALİZİ        │────┘              ▼
                           │  • Whisper transcript   │         ┌─────────────────────────┐
                           │  • Pitch analizi        │         │  [4] SES KLONLAMA       │
                           │  • Enerji/tempo         │────────►│  • XTTS v2              │
                           │  • Duygu profili        │         │  • Dil bazlı parametre  │
                           └─────────────────────────┘         │  • 5 ses dosyası        │
                                                               └─────────────────────────┘
                                                                          │
                                                                          ▼
                                                               ┌─────────────────────────┐
                                                               │  [5] RAPOR              │
                                                               │  • JSON çıktı           │
                                                               │  • TXT rapor            │
                                                               │  • Renk paleti          │
                                                               └─────────────────────────┘
```

---

## Modül Dokümantasyonu

### 1. `modules/gorsel_analiz.py` v4.0

Görsel analiz modülü, ürün fotoğraflarından zengin özellik çıkarımı yapar.

**Özellikler:**
| Analiz | Yöntem | Çıktı |
|--------|--------|-------|
| **Renk** | KMeans kümeleme (dominant renkler) | Ana renk, ikincil renk, renk adı |
| **Şekil** | Kontur analizi + convex hull | Form türü (kase, vazo, kupa vb.) |
| **Doku** | GLCM + LBP histogram | Pürüzlü, düz, tanecikli vb. |
| **Desen** | BLIP + edge detection | Desen tipi (kazıma, astar bant, kabartma vb.) |
| **Tema** | Renk-kültür eşleştirmesi | "Toprak tonları", "Avanos geleneği" vb. |

**BLIP Lazy Loading:** Model ilk çağrıda yüklenir, tekrar kullanımda bellekten okunur.

**Ürün Tipleri:**
```python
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
```
---

### 2. `modules/ses_analiz.py` v1.1

Ses analizi ve transkripsiyon modülü.

**İşlevler:**
- **Transkript:** OpenAI Whisper (Türkçe)
- **Akustik Analiz:**
  - Pitch (F0) - librosa.pyin
  - Enerji (RMS)
  - Tempo (BPM)
- **Duygu Profili:**
  - `calm` / `energetic` (pitch: 175 Hz eşik)
  - `warm` / `strong` (energy: 0.025 eşik)
  - `professional` / `excited` (tempo: 150 BPM eşik)

**Whisper Model Boyutları:**
| Model | Hız | Doğruluk | Kullanım |
|-------|-----|----------|----------|
| tiny | En hızlı | Düşük | Test |
| base | Hızlı | Orta | Geliştirme |
| small | Dengeli | İyi | Üretim (önerilen) |
| medium | Yavaş | Çok iyi | Üretim (varsayılan) |
| large | En yavaş | En iyi | Yüksek kalite |

---

### 3. `modules/hikayestirme.py` v10.0

LLM tabanlı çok dilli hikaye üretim modülü.

**Dil Kodları ve Tonlar:**

| Dil | Kod | Ton | Özellikler |
|-----|-----|-----|------------|
| **Türkçe** | `turkish` | Samimi, sıcak | Kültürel miras atıfları, bölgesel terimler |
| **İngilizce** | `english` | Nötr, profesyonel | "Cappadocia" kullanımı, teknik açıklamalar |
| **Almanca** | `german` | Doğrudan, sert | "Kappadokien", kısa cümleler, superlativ yasak |
| **Japonca** | `japanese` | Nazik, saygılı | です・ます調, 職人技 vurgusu, katakana özel isimler |
| **Korece** | `korean` | Sıcak, güvenilir | 존댓말(합쇼체), 30 karakter limit, 한글 zorunlu |

**Teknik Detaylar:**
- Ollama API kullanımı (varsayılan: `llama3:8b`)
- Her dil için özel sistem prompt'ları
- Japonca/Korece transliterasyon (Latin → yerel)
- Japonca: cutlet + fugashi + unidic-lite gerekli

---

### 4. `modules/ses_klonlama.py` v4.0

XTTS v2 tabanlı ses klonlama modülü.

**Dil Parametreleri:**
| Dil | Speed | Temperature | Açıklama |
|-----|-------|-------------|----------|
| Türkçe | 1.08 | 0.60 | Doğal, sıcak |
| İngilizce | 1.08 | 0.60 | Nötr, akıcı |
| Almanca | 0.97 | 0.50 | Yavaş, sakin, doğrudan |
| Japonca | 0.95 | 0.55 | Nazik, ölçülü |
| Korece | 1.10 | 0.63 | Biraz enerjik |

**Özellikler:**
- Otomatik metin parçalama (uzun metinler için)
- Pitch karşılaştırma ve raporlama
- GPU desteği (isteğe bağlı)

---

### 5. `modules/rapor.py` v3.0

Sonuç raporlama ve dosya yönetimi modülü.

**Çıktılar:**
- `rapor_YYYYMMDD_HHMMSS.json` - Tam pipeline çıktısı
- `rapor_YYYYMMDD_HHMMSS.txt` - İnsan okunabilir rapor
- `renk_paleti.png` - Görsel renk analizi

---

## Kurulum ve Gereksinimler

### Sistem Gereksinimleri
- Python 3.9+
- 8GB+ RAM (16GB önerilir)
- GPU (isteğe bağlı, XTTS için hızlandırır)
- ffmpeg (ses işleme için)

### Bağımlılıklar

```bash
# Python paketleri
pip install -r requirements.txt

# Japonca ses için ek paketler
pip install cutlet fugashi unidic-lite

# ffmpeg (sistem seviyesinde)
# Windows: choco install ffmpeg
# macOS: brew install ffmpeg
# Ubuntu: sudo apt install ffmpeg
```

### Ollama Kurulumu

```bash
# Ollama'yı indir: https://ollama.ai

# Model çek
ollama pull llama3:8b

# Alternatif modeller
ollama pull mistral:7b
ollama pull llama3.1:8b
```

---

## Kullanım Rehberi

### Temel Kullanım

```bash
# İnteraktif mod
python main.py

# Argümanlı kullanım
python main.py \
  --gorsel urun.jpg \
  --ses satis.wav \
  --urun-tipi "Kapadokya çömlek"
```

### Gelişmiş Seçenekler

```bash
# Tüm parametreler
python main.py \
  --gorsel urun.jpg \
  --ses satis.wav \
  --urun-tipi "Avanos seramik" \
  --ollama-model "llama3.1:8b" \
  --ollama-url "http://localhost:11434" \
  --whisper "medium" \
  --gpu \
  --hiz 1.05
```

### Hızlı Test (Ses Klonlama Olmadan)

```bash
python main.py \
  --gorsel urun.jpg \
  --ses satis.wav \
  --urun-tipi "Kapadokya çömlek" \
  --ses-atla
```

### Parametreler

| Parametre | Varsayılan | Açıklama |
|-----------|------------|----------|
| `--gorsel` | - | Görsel dosya yolu (jpg/png) |
| `--ses` | - | Ses dosyası yolu (mp4/mp3/wav/m4a) |
| `--urun-tipi` | - | Ürün tipi (URUN_TIPLERI listesinden) |
| `--ollama-model` | `llama3:8b` | Ollama model adı |
| `--ollama-url` | `http://localhost:11434` | Ollama API URL |
| `--whisper` | `medium` | Whisper model boyutu |
| `--gpu` | False | XTTS için GPU kullan |
| `--ses-atla` | False | Ses klonlama adımını atla |
| `--hiz` | 1.08 | Konuşma hızı (genel varsayılan) |

---

## Çıktı Yapısı

### Dizin Yapısı

```
outputs/
├── rapor_20260503_010817.json    # Tam pipeline JSON
├── rapor_20260503_010817.txt     # İnsan okunabilir rapor
├── renk_paleti.png               # Renk analizi görseli
├── turkish.wav                   # Türkçe ses klonu
├── english.wav                   # İngilizce ses klonu
├── german.wav                    # Almanca ses klonu
├── japanese.wav                  # Japonca ses klonu
└── korean.wav                    # Korece ses klonu
```

### JSON Çıktı Örneği

```json
{
  "pipeline_versiyonu": "2.0",
  "zaman_damgasi": "2026-05-03T01:08:17.123456",
  "gorsel_analiz": {
    "satici_urun_tipi": "Kapadokya çömlek",
    "blip_aciklama": "a clay pot with orange-brown texture",
    "renk": {
      "ana_renk": [185, 95, 45],
      "ana_renk_adi": "turuncu / kızıl kil tonu",
      "ikincil_renk": [210, 180, 160],
      "ikincil_renk_adi": "bej / krem tonu"
    },
    "sekil": {
      "sekil_tanimi": "oval / yuvarlak gövde, geniş ağızlı"
    },
    "doku": {
      "doku_tanimi": "pürüzlü / tanecikli",
      "yuzey": "ham kil görünümü"
    },
    "desen": {
      "desen_tipi": "engobe / astar bant deseni"
    },
    "ham_madde": {
      "gorsel_tahmin": "Kızılırmak kili"
    },
    "kulturel_tema": {
      "tema_adi": "Avanos çömlek geleneği"
    }
  },
  "ses_analiz": {
    "akustik": {
      "ort_pitch_hz": 165.5,
      "energy": 0.022,
      "tempo_bpm": 125.0
    },
    "duygu": ["calm", "warm", "professional"]
  },
  "hikayeler": {
    "turkish": "Bu çömlek, Kapadokya'nın...",
    "english": "This hand-thrown clay pot...",
    "german": "Dieses Keramikgefäß aus...",
    "japanese": "カッパドキアの赤土から...",
    "korean": "카파도키아 점토로 빚은..."
  },
  "ses_dosyalari": {
    "turkish": "outputs/turkish.wav",
    "english": "outputs/english.wav",
    "german": "outputs/german.wav",
    "japanese": "outputs/japanese.wav",
    "korean": "outputs/korean.wav"
  }
}
```

---

## Mimari Kararlar

### Lazy Loading
Tüm büyük modeller (BLIP, Whisper, XTTS) lazy loading ile yönetilir:
- İlk çağrıda yüklenir
- Bellekte kalır (tekrar yükleme yok)
- Pipeline başlatma süresi optimize edilir

### Dil Bazlı Optimizasyonlar
- Her dil için özel konuşma hızı ve temperature
- Kültürel tonlama (formal/samimi)
- Dil spesifik karakter limitleri

### Hata Yönetimi
- Güvenli anahtar erişimi (`.get()` ile fallback)
- Opsiyonel bağımlılıklar (Japonca için cutlet)
- Açıklı hata mesajları

---

## Geliştirme ve Test

### Modül Testi

```python
# Görsel analiz test
from modules.gorsel_analiz import gorsel_analiz_calistir
sonuc = gorsel_analiz_calistir("urun.jpg", "Kapadokya çömlek")

# Ses analiz test
from modules.ses_analiz import ses_analiz_calistir
sonuc = ses_analiz_calistir("satis.wav", model_boyutu="small")
```

### Profil Çıkarma

```bash
# CPU profili
python -m cProfile -o pipeline.prof main.py --gorsel urun.jpg --ses satis.wav --urun-tipi "Kupa"

# Bellek profili
python -m memory_profiler main.py
```

---

## Sürüm Geçmişi

| Sürüm | Tarih | Değişiklikler |
|-------|-------|---------------|
| v4.0 | 2026-05 | Görsel analiz iyileştirmeleri (turuncu kil, kulp tespiti) |
| v3.2 | 2026-05 | Desen override genişletildi, beyaz engobe desteği |
| v3.1 | 2026-05 | Netlik eşiği düşürüldü (60→50), BLIP override |
| v3.0 | 2026-05 | Hikayeleştirme: dil bazlı görsel özetler, ses parametreleri |
| v2.0 | 2026-04 | Modüler yapı, lazy loading, interaktif mod |
| v1.0 | 2026-04 | İlk sürüm |

---

## Lisans

Bu proje Kapadokya Hackathon kapsamında geliştirilmiştir.

---

**Kapadokya'nın eşsiz el sanatlarını dünyaya duyurmak için geliştirildi.**
