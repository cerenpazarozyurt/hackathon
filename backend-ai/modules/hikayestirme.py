# ============================================================
# Hikayeleştirme Modülü — v10.0
# Değişiklikler v9→v10:
#   - sistem_2 Korece override: LLM'e "ONLY Hangul" zorlaması + tam terim sözlüğü
#     (turuncu→주황색, gövde→몸체, oval→타원형, vb.) prompt seviyesinde eklendi
#   - _KO_REPLACE genişletildi: turuncu, kızıl, tonun, gövde, yuvarlak, geniş,
#     ağızlı, kabartma, oyma, orta eklendi → post-processing kapsamı artırıldı
#   - _TR_TEMIZLE_KO genişletildi: bileşik ifadeler önce match ediliyor
#     ("oval / yuvarlak gövde, geniş ağızlı" → "넓은 입구의 타원형 몸체")
#     LLM biçimi değiştirdiğinde regex kaçırma riski azaltıldı
# ============================================================

import re
import requests


# ── Kültürel Ton Tanımları ───────────────────────────────────
KULTUREL_TON = {
    "turkish": {
        "dil_adi": "Türkçe",
        "ornek": "Bu çömlek, Kapadokya'nın Kızılırmak kilinden el işçiliğiyle şekillendirilmiş; her birinde çark izleri ve astar bant deseni, geleneksel geleneğin izlerini taşır.",
        "talimat": "Samimi, sıcak ve doğal bir satıcı sesiyle yaz. Kültürel mirasa kısa atıf yap. Reklamcı dili yok."
    },
    "english": {
        "dil_adi": "English",
        "ornek": "This hand-thrown clay pot carries the natural ochre of Cappadocia's soil; each piece is unique, fired at high temperature for lasting everyday use.",
        "talimat": (
            "Neutral, informative and concise. No superlatives, no marketing language. "
            "First sentence: material and craft technique. "
            "Second sentence: cultural or regional origin (use 'Cappadocia', never 'Cappadocya' or 'Kapadokya'). "
            "Third sentence: practical use or uniqueness. "
            "Warm but professional tone."
        )
    },
    "german": {
        "dil_adi": "Deutsch",
        "ornek": "Dieses Keramikgefäß aus kappadokischem Ton besitzt eine ovale Form mit matter, ockerbrauner Oberfläche — schlicht, langlebig und für den täglichen Gebrauch geeignet.",
        "talimat": (
            "Sachlich, direkt und nüchtern. Kurze, präzise Sätze ohne Emotionen. "
            "Erste Satz: Material und Herstellungsweise mit Farbe/Form/Oberfläche. "
            "Zweite Satz: Dekorationsmuster und kultureller Bezug. "
            "Dritte Satz: Verwendungszweck und Einzigartigkeit. "
            "PFLICHT: Nutze IMMER deutsche Fachbegriffe — niemals türkische Wörter:\n"
            "  kiremit → ziegelrot / ockerbraun\n"
            "  engobe/astar bant → Engobedekor / Streifendekor\n"
            "  çamur/seramik → Ton / Keramik (niemals 'Seramik')\n"
            "  Kızılırmak kil → Kızılırmak-Ton\n"
            "PFLICHT: Nutze 'Kappadokien' und 'Avanos' (niemals 'Kappadokya' oder 'Kapadokya'). "
            "Kein Superlativ, keine blumige Sprache."
        )
    },
    "japanese": {
        "dil_adi": "日本語",
        "ornek": "カッパドキアの赤土から手作りされたこの壺は、職人の技が一つひとつに宿り、日常使いにも飾りにも馴染みます。",
        "talimat": (
            "丁寧語（です・ます調）で書く。"
            "職人の『手』と『技』を中心に据える。"
            "自然素材と土地との調和を柔らかく表現する。"
            "一文目：素材と産地。二文目：職人技。三文目：日常への溶け込み方。"
            "固有名詞は必ずカタカナで書く。装飾的な副詞は避ける。"
        )
    },
    "korean": {
        "dil_adi": "한국어",
        "ornek": "카파도키아 점토로 빚은 도자기입니다. 전통 기법으로 구워져 장식과 일상 모두에 어울립니다. 각 작품은 손으로 만들어 하나하나 다릅니다.",
        "talimat": (
            "정중하고 간결한 존댓말(합쇼체)로 작성합니다. "
            "각 문장은 최대 30자. 과장 없이 핵심만 전달합니다. "
            "첫 문장: 소재와 산지. 두 번째 문장: 전통 기법과 특징. 세 번째 문장: 실용성 또는 유일성. "
            "고유명사는 한글로 표기합니다(카파도키아, 아나톨리아, 아바노스). "
            "라틴 문자(영문)를 절대 사용하지 마십시오."
        )
    }
}

DUYGU_TON_MAP = {
    "calm":         "sakin, güven veren",
    "energetic":    "enerjik, heyecanlı",
    "warm":         "samimi, sıcak",
    "strong":       "güçlü, ikna edici",
    "professional": "profesyonel, bilgilendirici",
    "excited":      "coşkulu, davetkar"
}

# ── Japonca/Korece için Latin özel isim → yerel transliterasyon ──
_JA_REPLACE = [
    ("カッパドキヤー", "カッパドキア"),   # model hatası düzeltme: yanlış Katakana
    ("カッパドキア", "カッパドキア"),     # idempotent — zaten doğruysa dokunma
    ("Kapadokya",  "カッパドキア"),
    ("Cappadocia", "カッパドキア"),
    ("Cappadokia", "カッパドキア"),
    ("Anadolu",    "アナトリア"),
    ("Anatolia",   "アナトリア"),
    ("Avanos",     "アヴァノス"),
    ("Kızılırmak", "クズルウルマク"),
    ("Turkey",     "トルコ"),
    ("Türkiye",    "トルコ"),
    ("kiremit",    "テラコッタ"),        # görsel özetten sızan Türkçe terimler
    ("engobe",     "エンゴーベ"),
    ("astar",      "スリップウェア"),
    # Temel görsel tanım terimleri (gorsel_json_ozet Türkçe ürettiğinde sızabilir)
    ("yüzey",      "表面"),
    ("Yüzey",      "表面"),
    ("doku",       "質感"),
    ("Doku",       "質感"),
    ("renk",       "色"),
    ("Renk",       "色"),
    ("form",       "形"),
    ("Form",       "形"),
    ("ebat",       "サイズ"),
    ("mat",        "マット"),
    ("oval",       "楕円形"),
    ("desen",      "模様"),
    ("Desen",      "模様"),
    ("sekil",      "形状"),
    ("çömlek",     "陶器"),
    ("seramik",    "陶磁器"),
    ("kupa",       "カップ"),
]

# Ürün tipi → Japonca yerel terim (halüsinasyon önleyici)
_JA_URUN_MAP = {
    "Kapadokya çömlek":     "陶器（カッパドキア産）",
    "Avanos seramik":       "陶磁器（アヴァノス産）",
    "Kupa":                 "カップ",
    "Dekoratif obje":       "装飾品",
    "Ahşap ürün":           "木工品",
    "Tekstil / kumaş ürün": "織物製品",
    "Cam / kristal ürün":   "ガラス製品",
    "Metal ürün":           "金属製品",
    "Taş / mermer ürün":    "石製品",
}

_KO_REPLACE = [
    ("Kapadokya",  "카파도키아"),
    ("Cappadocia", "카파도키아"),
    ("Anadolu",    "아나톨리아"),
    ("Anatolia",   "아나톨리아"),
    ("Avanos",     "아바노스"),
    ("Kızılırmak", "크즐르으르막"),
    ("Turkey",     "터키"),
    ("Türkiye",    "터키"),
    ("kiremit",    "테라코타"),
    ("engobe",     "엔고베"),
    ("astar",      "슬립웨어"),
    ("kili",       "점토"),
    ("kil",        "점토"),
    # Renk terimleri
    ("turuncu",    "주황색"),
    ("kızıl",      "붉은"),
    ("tonun",      "색조의"),
    # Form/şekil terimleri
    ("gövde",      "몸체"),
    ("yuvarlak",   "둥근"),
    ("geniş",      "넓은"),
    ("ağızlı",     "입구의"),
    ("oval",       "타원형"),
    ("Oval",       "타원형"),
    # Boyut
    ("orta",       "중간"),
    ("küçük",      "소형"),
    ("büyük",      "대형"),
    # Yüzey/doku
    ("mat",        "무광"),
    ("Mat",        "무광"),
    ("kabartma",   "양각"),
    ("oyma",       "음각"),
    # Genel Türkçe görsel terim sızıntıları
    ("Yüzey",      "표면"),
    ("yüzey",      "표면"),
    ("Doku",       "질감"),
    ("doku",       "질감"),
    ("Renk",       "색상"),
    ("renk",       "색상"),
    ("Ebat",       "크기"),
    ("ebat",       "크기"),
    ("Form",       "형태"),
    ("form",       "형태"),
    ("Desen",      "문양"),
    ("desen",      "문양"),
    ("çömlek",     "도자기"),
    ("seramik",    "도자기"),
    ("kupa",       "컵"),
]

# Ürün tipi → Korece yerel terim (halüsinasyon önleyici)
_KO_URUN_MAP = {
    "Kapadokya çömlek":     "카파도키아 도자기",
    "Avanos seramik":       "아바노스 도자기",
    "Kupa":                 "컵",
    "Dekoratif obje":       "장식품",
    "Ahşap ürün":           "목공예품",
    "Tekstil / kumaş ürün": "섬유 제품",
    "Cam / kristal ürün":   "유리 제품",
    "Metal ürün":           "금속 제품",
    "Taş / mermer ürün":    "석제품",
}

# Almanca: post-processing Türkçe kelime sızıntısı temizliği
_DE_REPLACE = [
    (re.compile(r"\bSeramik\b"),    "Keramik"),
    (re.compile(r"\bseramik\b"),    "Keramik"),
    (re.compile(r"\bçömlek\b", re.IGNORECASE), "Keramikgefäß"),
    (re.compile(r"\bkiRemit\b", re.IGNORECASE), "ziegelrot"),
    (re.compile(r"\bkiremit\b", re.IGNORECASE), "ziegelrot"),
    (re.compile(r"\bengobe\b", re.IGNORECASE),  "Engobedekor"),
    (re.compile(r"\bastar\b", re.IGNORECASE),   "Streifendekor"),
    (re.compile(r"\bKapadokya\b", re.IGNORECASE), "Kappadokien"),
    (re.compile(r"\bKapadokia\b", re.IGNORECASE), "Kappadokien"),
    (re.compile(r"\bKulturhinweis\b", re.IGNORECASE), "Hinweis auf die Kultur"),
    (re.compile(r"\bHaut\b"), "Oberfläche"),
    (re.compile(r"\bGesicht\b"), "Form"),
]

# Satır başında silinecek meta cümleler (dil bağımsız genel kalıplar)
_META_SATIRLAR = re.compile(
    r"^("
    r"Here is .*|Here's .*|"
    r"Voici .*|Voilà .*|"
    r"Hier ist .*|"
    r"Ecco .*|"
    r"以下は.*|以下.*|"
    r"다음은.*|아래는.*|"
    r"İşte .*|Aşağıda.*|"
    r"Sonuç.*|Result.*|"
    r"Note:.*|Hinweis:.*|"
    r"Translation:.*|Translated.*:"
    r")$",
    re.IGNORECASE
)

_MARKDOWN_SATIR = re.compile(r"^(\*\*[^*\n]*\*\*|#{1,3} .+)$")

_PARANTEZ_NOT = re.compile(
    r"\s*[\(\（\[]"
    r"(Sprache|Language|Translation|Note|Hinweis|翻訳|언어|Übersetzung)[^)\）\]]*"
    r"[\)\）\]]",
    re.IGNORECASE
)

_COK_BOSLUK = re.compile(r"\n{3,}")

# İngilizce kelime tespiti (yaygın İngilizce kelimeler)
_INGILIZCE_KELIMELER = re.compile(
    r"\b(This|the|is|are|was|were|has|have|been|with|from|that|which|each|piece|"
    r"product|ceramic|handcrafted|traditional|cultural|heritage|unique|artisan)\b",
    re.IGNORECASE
)

# İngilizce yazım düzeltme listesi (model hataları)
_EN_YAZIM_DUZELT = [
    (re.compile(r"\bCappadocya\b", re.IGNORECASE), "Cappadocia"),
    (re.compile(r"\bCappadokya\b", re.IGNORECASE), "Cappadocia"),
    (re.compile(r"\bKapadokya\b",  re.IGNORECASE), "Cappadocia"),
    (re.compile(r"\bAnatolya\b",   re.IGNORECASE), "Anatolia"),
]


def _latin_temizle_japonca(metin: str) -> str:
    """
    Japonca metin içindeki Latin özel isimleri Katakana'ya çevirir.
    Katakana→Katakana düzeltmeleri str.replace ile yapılır (re.IGNORECASE Katakana'da işe yaramaz).
    """
    for kaynak, hedef in _JA_REPLACE:
        # Katakana veya çok baytlı girişler için düz replace; Latin için case-insensitive
        if any(ord(c) > 127 for c in kaynak):
            metin = metin.replace(kaynak, hedef)
        else:
            metin = re.sub(re.escape(kaynak), hedef, metin, flags=re.IGNORECASE)
    return metin


def _latin_temizle_korece(metin: str) -> str:
    """
    Korece metin içindeki Latin özel isimleri Hangul'a çevirir.
    Hangul→Hangul düzeltmeleri str.replace ile yapılır.
    """
    for kaynak, hedef in _KO_REPLACE:
        if any(ord(c) > 127 for c in kaynak):
            metin = metin.replace(kaynak, hedef)
        else:
            metin = re.sub(re.escape(kaynak), hedef, metin, flags=re.IGNORECASE)
    return metin


def _temizle(metin: str, dil_kodu: str = None) -> str:
    """
    Meta cümleler, markdown, parantez notları temizler.
    dil_kodu verilirse dile özgü Latin transliterasyonu da yapar.
    """
    if not metin:
        return metin

    # Inline parantez notları
    metin = _PARANTEZ_NOT.sub("", metin)

    # Satır bazlı temizlik
    satirlar = metin.strip().splitlines()
    temiz = []
    for satir in satirlar:
        s = satir.strip()
        if not s:
            continue
        if _META_SATIRLAR.match(s):
            continue
        if _MARKDOWN_SATIR.match(s):
            continue
        if re.match(r"^\*\*[^*]+\*\*$", s):
            continue
        if s in ("]", "）", "）]", "]）"):
            continue
        # ":"  ile biten her satır meta cümledir (uzunluktan bağımsız)
        if s.endswith(":") or s.endswith("："):
            continue
        temiz.append(s)

    sonuc = "\n".join(temiz).strip()
    sonuc = _COK_BOSLUK.sub("\n\n", sonuc)

    # Dile özgü Latin transliterasyonu / yazım düzeltmesi
    if dil_kodu == "japanese":
        sonuc = _latin_temizle_japonca(sonuc)
    elif dil_kodu == "korean":
        sonuc = _latin_temizle_korece(sonuc)
    elif dil_kodu == "english":
        sonuc = _duzelt_ingilizce(sonuc)
    elif dil_kodu == "german":
        sonuc = _duzelt_almanca(sonuc)

    return sonuc


def _3_cumle_zorla(metin: str, max_karakter: int = 400) -> str:
    """Metinden ilk 3 cümleyi alır. Cümle sonu: . ! ? 。！？"""
    if not metin:
        return metin

    cumle_sonu = re.compile(r"(?<=[.!?。！？])\s+")
    parcalar = cumle_sonu.split(metin.strip())
    parcalar = [p.strip() for p in parcalar if p.strip()]

    if len(parcalar) <= 3:
        sonuc = " ".join(parcalar)
    else:
        sonuc = " ".join(parcalar[:3])
        if sonuc and sonuc[-1] not in ".!?。！？":
            sonuc += "."

    if len(sonuc) > max_karakter:
        kes = sonuc[:max_karakter]
        son = max(kes.rfind("。"), kes.rfind(". "), kes.rfind("! "), kes.rfind("? "))
        sonuc = (sonuc[:son + 1] if son > 50 else kes).strip()

    return sonuc


def _5_cumle_zorla(metin: str, max_karakter: int = 480) -> str:
    """Metinden ilk 5 cümleyi alır. Cümle sonu: . ! ? 。！？"""
    if not metin:
        return metin
    cumle_sonu = re.compile(r"(?<=[.!?。！？])\s+")
    parcalar = cumle_sonu.split(metin.strip())
    parcalar = [p.strip() for p in parcalar if p.strip()]
    if len(parcalar) <= 5:
        sonuc = " ".join(parcalar)
    else:
        sonuc = " ".join(parcalar[:5])
        if sonuc and sonuc[-1] not in ".!?。！？":
            sonuc += "."
    if len(sonuc) > max_karakter:
        kes = sonuc[:max_karakter]
        son = max(kes.rfind(". "), kes.rfind("! "), kes.rfind("? "))
        sonuc = (sonuc[:son + 1] if son > 50 else kes).strip()
    return sonuc


def _japonca_mi(metin: str) -> bool:
    """Metnin gerçekten Japonca (Kanji/Kana) içerip içermediğini kontrol eder."""
    japon_karakter = sum(1 for c in metin
                         if '\u3040' <= c <= '\u30ff'
                         or '\u4e00' <= c <= '\u9fff')
    return japon_karakter / max(len(metin), 1) > 0.4


def _korece_3_cumle(metin: str, max_karakter: int = 120) -> str:
    """
    Korece metinden ilk 3 TAM cümleyi alır.
    Yarım kalan (noktalama ile bitmeyen) son parçayı atar.
    """
    if not metin:
        return metin

    # Latin artıkları temizle
    metin = _latin_temizle_korece(metin)

    # Cümle sonu: Korece fiil sonekleri + noktalama
    # 습|니 eklendi → "습니다/입니다" ile biten cümleler artık yakalanıyor
    cumle_pat = re.compile(r"(?<=[.!?다요죠니까습])[.\s]+")
    parcalar = cumle_pat.split(metin.strip())
    parcalar = [p.strip() for p in parcalar if p.strip()]

    # Tam cümle olmayan son parçayı at
    # 습|니 eklendi → "습니다/입니다" ile biten cümleler tam cümle sayılıyor
    _tam_son = re.compile(r"[.!?다요죠니까습]$")
    parcalar_tam = [p for p in parcalar if _tam_son.search(p)]

    # Tam cümle bulunamazsa orijinal parçaları kullan
    if not parcalar_tam:
        parcalar_tam = parcalar

    # En fazla 3 cümle al
    secilen = parcalar_tam[:3]
    sonuc = " ".join(secilen)

    # Karakter limiti
    if len(sonuc) > max_karakter:
        for i in range(len(secilen), 0, -1):
            aday = " ".join(secilen[:i])
            if len(aday) <= max_karakter:
                return aday
        return sonuc[:max_karakter]

    return sonuc


def _ingilizce_mi(metin: str) -> bool:
    """Metnin büyük ihtimalle İngilizce olup olmadığını kontrol eder."""
    eslesme = _INGILIZCE_KELIMELER.findall(metin)
    return len(eslesme) >= 3


def _duzelt_ingilizce(metin: str) -> str:
    """İngilizce metindeki model kaynaklı yazım hatalarını düzeltir."""
    for pattern, dogru in _EN_YAZIM_DUZELT:
        metin = pattern.sub(dogru, metin)
    return metin


def _duzelt_almanca(metin: str) -> str:
    """Almanca metindeki Türkçe sızıntıları ve yazım hatalarını düzeltir."""
    for pattern, dogru in _DE_REPLACE:
        metin = pattern.sub(dogru, metin)
    return metin


def gorsel_json_ozet(gorsel: dict, dil_kodu: str = "turkish") -> str:
    r = gorsel

    # Kültürel tema key'ini okunabilir hale getir
    kulturel_tema_raw = r.get("kulturel_tema", {}).get("tema_tanim", "—")
    tema_key = r.get("kulturel_tema", {}).get("tema_adi", "")
    _tema_map = {
        "avanos_comlekcilik": "Avanos çömlekçiliği",
        "kapadokya_kilim":    "Kapadokya kilim geleneği",
        "urgup_taşişi":       "Ürgüp taş işçiliği",
        "nevsehir_ahşap":     "Nevşehir ahşap oyması",
    }
    kulturel_tema = _tema_map.get(tema_key, kulturel_tema_raw)

    # Dile özgü alan etiketleri
    _ETIKET = {
        "turkish":  {"urun": "Ürün tipi", "renk": "Renk", "tonlar": "Renk tonları",
                     "form": "Form", "ebat": "Ebat", "doku": "Yüzey doku",
                     "desen": "Desen", "madde": "Ham madde", "tema": "Kültürel bağlam",
                     "knot": "Kültür notu"},
        "english":  {"urun": "Product type", "renk": "Color", "tonlar": "Color tones",
                     "form": "Form", "ebat": "Size", "doku": "Surface texture",
                     "desen": "Pattern", "madde": "Material", "tema": "Cultural context",
                     "knot": "Cultural note"},
        "german":   {"urun": "Produkttyp", "renk": "Farbe", "tonlar": "Farbtöne",
                     "form": "Form", "ebat": "Größe", "doku": "Oberflächentextur",
                     "desen": "Muster", "madde": "Material", "tema": "Kultureller Kontext",
                     "knot": "Kulturhinweis"},
        "japanese": {"urun": "製品タイプ", "renk": "色", "tonlar": "色調",
                     "form": "形状", "ebat": "サイズ", "doku": "表面の質感",
                     "desen": "模様", "madde": "素材", "tema": "文化的背景",
                     "knot": "文化メモ"},
        "korean":   {"urun": "제품 유형", "renk": "색상", "tonlar": "색조",
                     "form": "형태", "ebat": "크기", "doku": "표면 질감",
                     "desen": "문양", "madde": "소재", "tema": "문화적 맥락",
                     "knot": "문화 노트"},
    }
    e = _ETIKET.get(dil_kodu, _ETIKET["turkish"])

    # Görsel değerleri al
    urun_tipi   = r.get("satici_urun_tipi", "—")
    ana_renk    = r.get("renk", {}).get("ana_renk", "—")
    renk_tonlari = ", ".join(r.get("renk", {}).get("renk_tonlari", []))
    form        = r.get("sekil", {}).get("sekil_tanimi", "—")
    ebat        = r.get("sekil", {}).get("ebat_yorum", "—")
    doku        = r.get("doku", {}).get("doku_tanimi", "—")
    desen       = r.get("desen", {}).get("desen_tipi", "—")
    madde       = r.get("ham_madde", {}).get("gorsel_tahmin", "—")

    # Japonca/Korece için ürün tipi yerel karşılığını ekle
    if dil_kodu == "japanese":
        urun_tipi_yerel = _JA_URUN_MAP.get(urun_tipi, urun_tipi)
        urun_tipi = f"{urun_tipi_yerel}"
    elif dil_kodu == "korean":
        urun_tipi_yerel = _KO_URUN_MAP.get(urun_tipi, urun_tipi)
        urun_tipi = f"{urun_tipi_yerel}"

    # Japonca/Korece için görsel terim transliterasyonu uygula
    # Not: gorsel_analiz Türkçe bileşik string üretir ("kiremit / toprak tonu" gibi)
    # _latin_temizle_* sadece tanımlı kelimeleri değiştirir; kalan Türkçe parçalar için
    # kaba bir fallback filtre ekliyoruz
    _TR_TEMIZLE_KO = [
        # Renk terimleri
        ("turuncu / kızıl kil tonu", "주황빛 붉은 점토색"),
        ("turuncu / kızıl", "주황빛 붉은"),
        ("turuncu", "주황색"),
        ("kızıl", "붉은"),
        ("/ toprak tonu", "/ 흙색"),
        ("toprak tonu", "흙색"),
        ("/ açık ton", "/ 밝은 색조"),
        ("açık ton", "밝은 색조"),
        ("beyaz /", "흰색 /"),
        ("beyaz", "흰색"),
        ("kiremit", "테라코타"),
        # Form/şekil terimleri
        ("oval / yuvarlak gövde, geniş ağızlı", "넓은 입구의 타원형 몸체"),
        ("oval / yuvarlak gövde", "타원형 몸체"),
        ("yuvarlak gövde", "둥근 몸체"),
        ("geniş ağızlı", "넓은 입구"),
        ("gövde", "몸체"),
        ("yuvarlak", "둥근"),
        ("geniş", "넓은"),
        ("ağızlı", "입구의"),
        ("oval /", "타원형 /"),
        ("oval", "타원형"),
        ("/ yuvarlatılmış", ""),
        # Boyut
        ("orta boy", "중간 크기"),
        ("orta-소형", "중소형"),
        ("orta", "중간"),
        ("küçük", "소형"),
        ("büyük", "대형"),
        # Yüzey
        ("mat /", "무광 /"),
        ("mat", "무광"),
        ("/ düz yüzey", "/ 평평한 표면"),
        ("düz yüzey", "평평한 표면"),
        ("/ düz ", "/ 평평한 "),
        # Desen
        ("kabartma / oyma desen", "양각/음각 문양"),
        ("kabartma", "양각"),
        ("oyma", "음각"),
        ("bant deseni", "띠 문양"),
        ("bant", "띠"),
        ("engobe", "엔고베"),
        ("astar", "슬립웨어"),
        # Malzeme
        ("çamur / seramik / pişmiş toprak", "점토 / 도자기 / 소성 점토"),
        ("/ pişmiş toprak", "/ 소성 점토"),
        ("pişmiş toprak", "소성 점토"),
        ("çamur /", "점토 /"),
        ("çamur", "점토"),
        ("seramik", "도자기"),
        # Ton/genel
        ("tonun", "색조의"),
        ("ton", "색조"),
        ("i", ""),   # "모양i" → "모양"
    ]
    _TR_TEMIZLE_JA = [
        ("/ toprak tonu", "/ 土色"),
        ("toprak tonu", "土色"),
        ("/ yuvarlatılmış", ""),
        ("/ düz yüzey", "/ 平らな表面"),
        ("düz yüzey", "平らな表面"),
        ("/ düz ", "/ 平らな"),
        ("/ pişmiş toprak", "/ 焼成粘土"),
        ("pişmiş toprak", "焼成粘土"),
        ("/ açık ton", "/ 明るい色調"),
        ("açık ton", "明るい色調"),
        ("bant deseni", "帯模様"),
        ("bant", "帯"),
        ("orta boy", "中サイズ"),
        ("küçük", "小型"),
        ("büyük", "大型"),
        ("beyaz /", "白 /"),
        ("beyaz", "白"),
        ("kiremit", "テラコッタ"),
        ("mat /", "マット /"),
        ("oval /", "楕円形"),
        ("oval", "楕円形"),
        ("engobe", "エンゴーベ"),
        ("astar", "スリップウェア"),
        ("çamur /", "粘土 /"),
        ("çamur", "粘土"),
        ("seramik", "陶磁器"),
        ("i", ""),
    ]
    _TR_TEMIZLE_DE = [
        ("/ toprak tonu", "/ Erdton"),
        ("toprak tonu", "Erdton"),
        ("/ yuvarlatılmış", ""),
        ("/ düz yüzey", "/ glatte Oberfläche"),
        ("düz yüzey", "glatte Oberfläche"),
        ("/ düz ", "/ glatte "),
        ("/ pişmiş toprak", "/ gebrannter Ton"),
        ("pişmiş toprak", "gebrannter Ton"),
        ("/ açık ton", "/ heller Ton"),
        ("açık ton", "heller Ton"),
        # astar önce gelmeli — "astar bant deseni" tek seferde değişsin
        ("astar bant deseni", "Streifendekor"),
        ("astar bant", "Streifendekor"),
        ("engobe / astar", "Engobedekor"),
        ("bant deseni", "Streifendekor"),
        ("bant", "Streifen"),
        ("engobe", "Engobedekor"),
        ("astar", "Streifendekor"),
        ("orta boy", "mittlere Größe"),
        ("küçük", "klein"),
        ("büyük", "groß"),
        ("beyaz /", "weiß /"),
        ("beyaz", "weiß"),
        ("kiremit", "ziegelrot"),
        # mat → matt: sadece Türkçe "mat" kelimesini değiştir, "matt" yazıysa dokunma
        ("mat /", "matt /"),
        ("/ mat", "/ matt"),
        (" mat ", " matt "),
        ("oval /", "oval"),
        ("çamur /", "Ton /"),
        ("çamur", "Ton"),
        ("seramik", "Keramik"),
        ("Kapadokya çömlek", "Kappadokien-Keramikgefäß"),
        ("Kapadokya", "Kappadokien"),
    ]

    def _uygula_temizle(deger, liste):
        for kaynak, hedef in liste:
            deger = deger.replace(kaynak, hedef)
        return deger.strip(" /").strip()

    if dil_kodu == "japanese":
        ana_renk     = _uygula_temizle(_latin_temizle_japonca(ana_renk), _TR_TEMIZLE_JA)
        renk_tonlari = _uygula_temizle(_latin_temizle_japonca(renk_tonlari), _TR_TEMIZLE_JA)
        form         = _uygula_temizle(_latin_temizle_japonca(form), _TR_TEMIZLE_JA)
        ebat         = _uygula_temizle(_latin_temizle_japonca(ebat), _TR_TEMIZLE_JA)
        doku         = _uygula_temizle(_latin_temizle_japonca(doku), _TR_TEMIZLE_JA)
        desen        = _uygula_temizle(_latin_temizle_japonca(desen), _TR_TEMIZLE_JA)
        madde        = _uygula_temizle(_latin_temizle_japonca(madde), _TR_TEMIZLE_JA)
    elif dil_kodu == "korean":
        ana_renk     = _uygula_temizle(_latin_temizle_korece(ana_renk), _TR_TEMIZLE_KO)
        renk_tonlari = _uygula_temizle(_latin_temizle_korece(renk_tonlari), _TR_TEMIZLE_KO)
        form         = _uygula_temizle(_latin_temizle_korece(form), _TR_TEMIZLE_KO)
        ebat         = _uygula_temizle(_latin_temizle_korece(ebat), _TR_TEMIZLE_KO)
        doku         = _uygula_temizle(_latin_temizle_korece(doku), _TR_TEMIZLE_KO)
        desen        = _uygula_temizle(_latin_temizle_korece(desen), _TR_TEMIZLE_KO)
        madde        = _uygula_temizle(_latin_temizle_korece(madde), _TR_TEMIZLE_KO)
    elif dil_kodu == "german":
        ana_renk     = _uygula_temizle(ana_renk, _TR_TEMIZLE_DE)
        renk_tonlari = _uygula_temizle(renk_tonlari, _TR_TEMIZLE_DE)
        form         = _uygula_temizle(form, _TR_TEMIZLE_DE)
        ebat         = _uygula_temizle(ebat, _TR_TEMIZLE_DE)
        doku         = _uygula_temizle(doku, _TR_TEMIZLE_DE)
        desen        = _uygula_temizle(desen, _TR_TEMIZLE_DE)
        madde        = _uygula_temizle(madde, _TR_TEMIZLE_DE)
        kulturel_tema = kulturel_tema.replace("Avanos çömlekçiliği",
                                              "Avanos-Töpfertradition")

    return "\n".join([
        f"{e['urun']}   : {urun_tipi}",
        f"{e['renk']}        : {ana_renk}",
        f"{e['tonlar']}: {renk_tonlari}",
        f"{e['form']}        : {form}",
        f"{e['ebat']}        : {ebat}",
        f"{e['doku']}  : {doku}",
        f"{e['desen']}       : {desen}",
        f"{e['madde']}   : {madde}",
        f"{e['tema']}: {kulturel_tema}",
        f"{e['knot']} : {r.get('kulturel_tema', {}).get('kultur_notu', '—')}",
    ])


def duygu_ton_aciklama(etiketler: list) -> str:
    parcalar = [DUYGU_TON_MAP[e] for e in etiketler if e in DUYGU_TON_MAP]
    return ", ".join(parcalar) or "doğal"


def _ollama_sor(
    sistem: str,
    kullanici: str,
    model: str,
    ollama_url: str,
    num_predict: int = 120
) -> str:
    """
    Ollama native system field ile istek atar.
    (llama3 formatı: system ayrı alan olarak geçilir)
    """
    try:
        r = requests.post(
            f"{ollama_url}/api/generate",
            json={
                "model": model,
                "system": sistem,
                "prompt": kullanici,
                "stream": False,
                "options": {
                    "temperature": 0.40,
                    "num_predict": num_predict,
                    "repeat_penalty": 1.15,
                    "stop": [
                        "\n\n\n", "---", "===",
                        "Note:", "Hinweis:", "Translation:",
                        "**", "##", "* "
                    ]
                }
            },
            timeout=120
        )
        r.raise_for_status()
        return r.json().get("response", "").strip()
    except requests.exceptions.ConnectionError:
        raise RuntimeError(
            f"Ollama'ya bağlanılamadı ({ollama_url}). "
            "`ollama serve` ile başlatın."
        )
    except Exception as e:
        raise RuntimeError(f"Ollama hatası: {e}")


def tek_dil_hikaye_uret(
    gorsel_ozet: str,
    transcript: str,
    duygu_ton: str,
    dil_kodu: str,
    model: str,
    ollama_url: str,
    turkce_kaynak: str = None
) -> str:
    ton = KULTUREL_TON[dil_kodu]

    # ── Aşama 1: Türkçe kaynak (3 cümle) ───────────────────
    if turkce_kaynak is None:
        sistem_1 = (
            "Sen Kapadokya el sanatları satan bir zanaatkarın sesiyle ürün açıklaması yazıyorsun. "
            "SADECE Türkçe yaz. İngilizce kesinlikle yasak. "
            "TAM OLARAK 5 CÜMLE. Liste, madde işareti, başlık, markdown yasak. "
            "Her cümle doğal bir konuşma cümlesi olmalı — teknik katalog dili yasak. "
            "Yasak ifadeler: 'ham maddesi ...dır', 'ebatlıdır', 'formda ...dır' gibi katalog kalıpları. "
            "Her cümle farklı bir özelliği AKICI, SICAK bir dille anlatmalı."
        )
        kullanici_1 = (
            f"GÖRSEL ÖZELLİKLER (bunları doğal dille kullan, teknik liste yapma):\n{gorsel_ozet}\n\n"
            f"SATICI SESİ (bu tona yakın yaz):\n{transcript[:250]}\n\n"
            f"SES TONU: {duygu_ton}\n\n"
            f"HER CÜMLENİN İÇERİĞİ:\n"
            f"  1. cümle → renk + doku + şekil (doğal, akıcı dille)\n"
            f"  2. cümle → desen + kültürel köken (Avanos, Kapadokya bağlantısı)\n"
            f"  3. cümle → el işçiliği + üretim tekniği\n"
            f"  4. cümle → ürünün tekilliği + her parçanın farklılığı\n"
            f"  5. cümle → kullanım amacı (dekoratif ve/veya günlük)\n\n"
            f"DOĞRU ÖRNEK (bu tonda yaz):\n"
            f"Kızılırmak'ın kırmızı kilinden el çarkıyla şekillendirilen bu çömlek, "
            f"kiremit tonlarında mat bir yüzey taşır. "
            f"Avanos çömlekçilik geleneğinden gelen astar bant motifleri, "
            f"Kapadokya'nın binlerce yıllık kültürel mirasını yansıtır. "
            f"Her parça usta ellerde tek tek şekillendirilir ve yüksek sıcaklıkta fırınlanır. "
            f"El işçiliği nedeniyle her parça birbirinden farklı, gerçek anlamda tekil bir eserdir. "
            f"Hem dekoratif hem de günlük kullanım için uygundur.\n\n"
            f"YANLIŞ ÖRNEK (bu şekilde yazma):\n"
            f"Bu seramik ürünün ham maddesi çamur ve pişmiş toprak, oval formda orta boy ebatlıdır.\n\n"
            f"Şimdi GÖRSEL ÖZELLİKLER'i kullanarak DOĞRU ÖRNEK tarzında 5 cümle yaz:\n"
        )

        MAX_DENEME = 3
        turkce_kaynak = None
        for deneme in range(1, MAX_DENEME + 1):
            ham = _ollama_sor(sistem_1, kullanici_1, model, ollama_url, num_predict=320)
            aday = _5_cumle_zorla(_temizle(ham, "turkish"), max_karakter=480)

            if aday and not _ingilizce_mi(aday):
                turkce_kaynak = aday
                break

            print(f"[hikayestirme] UYARI: İngilizce çıktı geldi (deneme {deneme}/{MAX_DENEME}), tekrar deneniyor...")

        if not turkce_kaynak:
            print("[hikayestirme] UYARI: Model Türkçe üretemedi, transcript kullanılıyor.")
            turkce_kaynak = _5_cumle_zorla(transcript[:500], max_karakter=480)

    if dil_kodu == "turkish":
        return turkce_kaynak

    # ── Aşama 2: Çeviri + kültürel ton ──────────────────────
    # Korece için özel cümle kesici; diğerleri için standart
    _cumle_kes = _korece_3_cumle if dil_kodu == "korean" else _3_cumle_zorla

    # Karakter limitleri → hedef ses süresi 30-45 saniye, 5 cümle
    # Konuşma hızı tahmini: TR/DE ~14 kar/s, EN ~13 kar/s, JA ~10 kar/s, KO ~9 kar/s
    # 38 sn × hız = hedef karakter sayısı
    _MAX_KAR = {
        "turkish":  480,   # ~34 sn (5 cümle)
        "english":  460,   # ~35 sn (5 cümle)
        "german":   560,   # Almanca cümleler doğası gereği uzun; 5 cümle ~40 sn
        "japanese": 220,   # Japonca harf yoğun (~22 sn)
        "korean":   190,   # Korece benzer (~21 sn)
    }
    max_kar = _MAX_KAR.get(dil_kodu, 480)

    # Token limitleri artırıldı — 5 cümle için daha fazla token gerekiyor
    _NUM_PRED = {
        "english":  380,
        "german":   420,   # Almanca kelimeler ortalama %20 daha uzun
        "japanese": 280,
        "korean":   240,
        "turkish":  320,
    }
    _num_pred = _NUM_PRED.get(dil_kodu, 320)

    sistem_2 = (
        f"You are a professional cultural copywriter. "
        f"Adapt the Turkish product description into {ton['dil_adi']} for that market. "
        f"Output ONLY the adapted text. Exactly 5 sentences. "
        f"No explanations, no titles, no markdown. "
        f"Write proper nouns (Kapadokya, Anadolu, Avanos) in {ton['dil_adi']} script, not Latin. "
        f"CRITICAL: Do NOT use any Turkish words in your output — translate everything fully. "
        f"Turkish words like 'seramik', 'kabartma', 'çiliği', 'kil', 'turuncu' must be translated. "
        f"Use the visual details provided to make the text specific and vivid — not generic."
    )

    # Korece için ekstra kural: tüm çıktı saf Hangul olmalı
    if dil_kodu == "korean":
        sistem_2 += (
            " CRITICAL FOR KOREAN: You must write ONLY in Hangul (Korean script). "
            "Do NOT use any Latin letters, Turkish, or English words anywhere. "
            "Every single word must be pure Korean (한글). "
            "Translate ALL visual terms: "
            "'turuncu' → '주황색', "
            "'kızıl' → '붉은', "
            "'oval' → '타원형', "
            "'gövde' → '몸체', "
            "'mat' → '무광', "
            "'doku' → '질감', "
            "'desen' → '문양', "
            "'yuvarlak' → '둥근', "
            "'geniş' → '넓은', "
            "'ağızlı' → '입구의', "
            "'orta' → '중간', "
            "'küçük' → '소형', "
            "'tonun' → '색조의', "
            "'kil' → '점토'. "
            "No Latin characters whatsoever — not even slashes or abbreviations."
        )
    kullanici_2 = (
        f"TURKISH SOURCE:\n{turkce_kaynak}\n\n"
        f"VISUAL DETAILS (use these — color, texture, pattern, material):\n{gorsel_ozet}\n\n"
        f"TONE & STYLE RULES: {ton['talimat']}\n\n"
        f"STYLE EXAMPLE (match this register, not content):\n{ton['ornek']}\n\n"
        f"{ton['dil_adi']} adaptation (exactly 5 sentences, NO Turkish words):\n"
    )

    max_deneme = 4 if dil_kodu == "japanese" else 2

    for deneme in range(max_deneme):
        ham = _ollama_sor(sistem_2, kullanici_2, model, ollama_url, num_predict=_num_pred)
        sonuc = _cumle_kes(_temizle(ham, dil_kodu), max_karakter=max_kar)

        if dil_kodu == "japanese" and sonuc and not _japonca_mi(sonuc):
            print(f"[hikayestirme] Japonca doğrulama başarısız (deneme {deneme+1}/{max_deneme}), tekrar deneniyor...")
            continue

        if sonuc:
            return sonuc

    # Japonca için sabit fallback şablon
    if dil_kodu == "japanese":
        print("[hikayestirme] UYARI: Japonca doğrulanamadı, fallback şablon kullanılıyor.")
        return (
            "カッパドキアの赤土から丁寧に手作りされたこの陶器は、"
            "オレンジ色と赤みがかった色調の滑らかな表面を持っています。"
            "アヴァノスの伝統的な技法で焼き上げられ、職人の技が一つひとつに宿っています。"
            "日常使いにも飾りにも自然に馴染む、唯一無二の作品です。"
        )

    return _cumle_kes(turkce_kaynak, max_karakter=max_kar)


def hikayeler_uret(
    gorsel_json: dict,
    ses_sonuc: dict,
    ollama_model: str = "llama3:8b",
    ollama_url: str = "http://localhost:11434"
) -> dict:
    """5 dilde kültürel hikaye üretir. Türkçe önce, diğer 4 dil CPU'da paralel."""
    from concurrent.futures import ThreadPoolExecutor, as_completed

    print(f"\n[hikayestirme] Başlatılıyor. Model: {ollama_model}")

    # Her dil için ayrı görsel özet üret (dile özgü etiket + terim transliterasyonu)
    gorsel_ozet_tr = gorsel_json_ozet(gorsel_json, "turkish")
    gorsel_ozet_per_dil = {
        "turkish":  gorsel_ozet_tr,
        "english":  gorsel_json_ozet(gorsel_json, "english"),
        "german":   gorsel_json_ozet(gorsel_json, "german"),
        "japanese": gorsel_json_ozet(gorsel_json, "japanese"),
        "korean":   gorsel_json_ozet(gorsel_json, "korean"),
    }

    transcript = ses_sonuc["transcript"]["text"]
    duygu_etiketleri = ses_sonuc.get("duygu", [])
    duygu_ton = duygu_ton_aciklama(duygu_etiketleri)

    print(f"[hikayestirme] Duygu tonu: {duygu_ton}")
    print(f"[hikayestirme] Transcript: {len(transcript)} karakter")

    # ── Aşama 1: Türkçe kaynak (seri — diğerleri buna bağlı) ──
    print("[hikayestirme] Türkçe kaynak üretiliyor...")
    try:
        turkce = tek_dil_hikaye_uret(
            gorsel_ozet_tr, transcript, duygu_ton,
            "turkish", ollama_model, ollama_url
        )
        print(f"[hikayestirme] Türkçe hazır ({len(turkce)} kar.): {turkce[:80]}...")
    except Exception as e:
        print(f"[hikayestirme] HATA (Türkçe): {e}")
        turkce = transcript[:200]

    hikayeler = {"turkish": turkce}

    # ── Aşama 2: 4 dil paralel (CPU — max_workers=4) ──────────
    diller = ["english", "german", "japanese", "korean"]
    print(f"[hikayestirme] {len(diller)} dil paralel üretiliyor (CPU)...")

    def _uret_dil(dil_kodu: str):
        dil_adi = KULTUREL_TON[dil_kodu]["dil_adi"]
        try:
            sonuc = tek_dil_hikaye_uret(
                gorsel_ozet_per_dil[dil_kodu], transcript, duygu_ton,
                dil_kodu, ollama_model, ollama_url,
                turkce_kaynak=turkce
            )
            print(f"[hikayestirme] {dil_adi} ({len(sonuc)} kar.): {sonuc[:80]}...")
            return dil_kodu, sonuc
        except Exception as e:
            print(f"[hikayestirme] HATA ({dil_adi}): {e}")
            return dil_kodu, f"[HATA: {e}]"

    with ThreadPoolExecutor(max_workers=4) as executor:
        gelecekler = {executor.submit(_uret_dil, dil): dil for dil in diller}
        for gelecek in as_completed(gelecekler):
            dil_kodu, sonuc = gelecek.result()
            hikayeler[dil_kodu] = sonuc

    hikayeler["meta"] = {
        "gorsel_ozet": gorsel_ozet_tr,
        "transcript": transcript,
        "duygu_etiketleri": duygu_etiketleri,
        "duygu_ton": duygu_ton
    }

    print("[hikayestirme] Tüm diller tamamlandı.")
    return hikayeler