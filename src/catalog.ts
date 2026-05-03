export type ShowcaseProduct = {
  id: string
  name: string
  artisan: string
  /** public/images/ dosyası */
  imageSrc: string
  /** Ek galeri URL’leri (ana görsel hariç) */
  galleryImages?: string[]
  shortDescription: string
  detailDescription: string
  /** Türk Lirası tutarı (liste + detay) */
  priceTry: number
  /** Ürün detay özellik tablosu; yoksa uygulama türetir */
  detailSpecs?: { key: string; value: string }[]
  /** Vitrin kartında gösterilecek küçük görsel; yoksa imageSrc kullanılır (detay galeri sırası imageSrc + galleryImages ile kalır) */
  thumbnailSrc?: string
  /** Vitrin kartında üst foto alanı düz beyaz (PNG şeffaf zemin için); kart gövdesi normal krem stilinde kalır */
  listingCardWhite?: boolean
}

export function formatTryPrice(value: number): string {
  const n = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(value)
  return `${n} TL`
}

/**
 * Görseller: `public/images/` · Avanos (p2): vitrinde `thumbnailSrc` / detayda sırayla `urun-1.jpg`, `ikon.png` (`public/card/`).
 */
export const showcaseProducts: ShowcaseProduct[] = [
  {
    id: 'p2',
    name: 'Avanos Tek Çömlek Vazo',
    artisan: 'Mehmet Usta · Ürgüp, Nevşehir',
    imageSrc: '/card/urun-1.jpg',
    galleryImages: ['/card/ikon.png'],
    thumbnailSrc: '/card/ikon.png',
    listingCardWhite: true,
    shortDescription:
      'Çarkta çekilmiş, oksikül gelenek sırlı yüzey; orta boy masa veya rafta güçlü siluet.',
    detailDescription:
      'Toprak yüzeye nefes bırakan pişirim yapılmıştır. İç sızdırmaz kullanımda ilk günleri kuru tutmak ömrü uzatır.',
    priceTry: 2490,
    detailSpecs: [
      { key: 'Ürün Tipi', value: 'Kapadokya çömlek' },
      {
        key: 'BLIP',
        value: 'düz arka plan üzerinde, yuvarlak gövdeli ve geniş ağızlı bir kil çömlek',
      },
      { key: 'Ana Renk', value: 'açık turuncu / doğal kil tonu' },
      { key: 'Form', value: 'yuvarlak gövdeli, dar tabanlı, geniş ağızlı çömlek formu' },
      {
        key: 'Doku',
        value: 'mat / pürüzlü — doğal ham kil yüzeyi, küçük tanecikli yapı',
      },
      {
        key: 'Desen',
        value: 'desensiz / düz yüzey (kabartma veya oyma yok)',
      },
      { key: 'Ham Madde', value: 'doğal kil / pişmiş toprak' },
      { key: 'Kültürel Tema', value: 'Avanos çömlekçilik geleneği' },
    ],
  },
  {
    id: 'p1',
    name: 'El Boyaması Seramik Kupa',
    artisan: 'Ayşe Usta · Avanos, Nevşehir',
    imageSrc: '/images/kupa.jpeg',
    shortDescription:
      'Yüksek fırında pişmiş sırlama; sıcak içecekler için uygun, sıcak tutmayı kolaylaştıran duvarda inceltilmiş yüz.',
    detailDescription:
      'El çizimi motivler her kupada küçük farklar gösterebilir; bu üretimin doğasıdır. Bulaşık makinesi hassas programa önerilir; ani sıcaklık şokundan kaçının.',
    priceTry: 1280,
  },
  {
    id: 'p3',
    name: 'El Yapımı Seramik Sunum Takımı',
    artisan: 'Zeynep Usta · Göreme, Nevşehir',
    imageSrc: '/images/seramikk.jpg',
    shortDescription:
      'Uyumlu seramik parçalar; kahvaltı veya peynir-sofra sunumlarında birlikte veya tek tek kullanılabilir.',
    detailDescription:
      'Gıda teması sırları EN standartlarına yakın seçilmiştır. Oval köşeler el ile tamamlanmıştır; üst üste istif önerilirken araya ince keçe koyun.',
    priceTry: 3200,
  },
  {
    id: 'p4',
    name: 'Dekoratif El Sanatları Obje',
    artisan: 'Emre Usta · Derinkuyu, Nevşehir',
    imageSrc: '/images/dekoratif.jpg',
    shortDescription:
      'İç veya korunaklı cephe için dekoratif vurgu; ışığı yumuşatan mat ve parlak sırlama geçişi.',
    detailDescription:
      'Ağır seramik gövde; düşüşe karşı yüzeyde hassastır. Tozunu kuru bezle gidin; aşındırıcı temizleyici kullanmayın.',
    priceTry: 1850,
  },
]

export function getShowcaseProduct(id: string): ShowcaseProduct | undefined {
  return showcaseProducts.find((p) => p.id === id)
}
