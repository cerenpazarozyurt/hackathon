import QRCode from 'qrcode'
import { Link, useParams } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import logo from './assets/yaprak_el_logo_detay.svg'
import { getShowcaseProduct, type ShowcaseProduct } from './catalog'
import { useShopCurrency } from './ShopCurrencyContext'
import { getArShareOrigin } from './utils/arShareOrigin'
import { fetchModifyPreviewItems, getDefaultModifyPreviewItems } from './utils/modifyPreviewAssets'
import './App.css'
import './product-detail-page.css'

const MODIFY_AR_GLB = '/models/pot_new.glb'
const MODIFY_AR_USDZ = '/models/pot_new.usdz'

const PROMPT_MAX = 200

function leadingUpperTr(text: string): string {
  if (!text) return text
  return text.charAt(0).toLocaleUpperCase('tr-TR') + text.slice(1)
}

function deriveSpecs(product: ShowcaseProduct): { key: string; value: string }[] {
  if (product.detailSpecs?.length) return product.detailSpecs
  const sep = product.artisan.indexOf('·')
  const usta = sep >= 0 ? product.artisan.slice(0, sep).trim() : product.artisan
  const yer = sep >= 0 ? product.artisan.slice(sep + 1).trim() : 'Kapadokya'
  const story =
    product.shortDescription.length > 140
      ? `${product.shortDescription.slice(0, 140)}…`
      : product.shortDescription

  return [
    { key: 'Usta / Atölye', value: usta },
    { key: 'Köken', value: yer },
    { key: 'İşçilik', value: 'El yapımı' },
    { key: 'Bakım & not', value: story },
    { key: 'Ayrıntı', value: `${product.detailDescription.slice(0, 100)}${product.detailDescription.length > 100 ? '…' : ''}` },
  ]
}

/** Ürün detayı → `public/checkout.html` (sipariş özeti için sessionStorage). */
function navigateToPerinovaCheckout(product: ShowcaseProduct, mainImageSrc: string) {
  try {
    sessionStorage.setItem(
      'perinova_checkout',
      JSON.stringify({
        subtotalTRY: Math.round(product.priceTry),
        productName: product.name,
        productImage: mainImageSrc.trim() || product.imageSrc.trim(),
        productId: product.id,
      }),
    )
  } catch {
    /* private mode vb. — yine de ödeme sayfası açılır */
  }
  const base = import.meta.env.BASE_URL || '/'
  const slug = `${base.endsWith('/') ? base : `${base}/`}checkout.html`
  window.location.assign(slug)
}

function buildGallery(product: ShowcaseProduct): string[] {
  const extra = product.galleryImages ?? []
  const seen = new Set<string>()
  const list: string[] = []
  for (const url of [product.imageSrc, ...extra]) {
    const u = url.trim()
    if (u && !seen.has(u)) {
      seen.add(u)
      list.push(u)
    }
  }
  return list.length ? list : ['/images/comlekk.jpg']
}

export default function ProductDetail() {
  const { id } = useParams()
  const product = id ? getShowcaseProduct(id) : undefined
  const { formatProductPrice } = useShopCurrency()

  const [imgFailed, setImgFailed] = useState(false)
  const [galleryIndex, setGalleryIndex] = useState(0)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [promptRaw, setPromptRaw] = useState('')
  const [previewPhase, setPreviewPhase] = useState<'empty' | 'loading' | 'done'>('empty')
  const [savedPromptSnippet, setSavedPromptSnippet] = useState('')
  const [completedPrompt, setCompletedPrompt] = useState('')
  const [variantIndex, setVariantIndex] = useState(0)
  const [sellerSent, setSellerSent] = useState(false)
  const [modifyArQrSrc, setModifyArQrSrc] = useState<string | null>(null)
  const [modifyArQrBusy, setModifyArQrBusy] = useState(false)
  const [modifyPreviewItems, setModifyPreviewItems] = useState(() => getDefaultModifyPreviewItems())
  const loadingTimerRef = useRef<number | undefined>(undefined)
  const promptTextareaRef = useRef<HTMLTextAreaElement>(null)
  const thumbStripRef = useRef<HTMLDivElement>(null)
  const swipeRef = useRef<{ x: number; y: number } | null>(null)

  const gallery = product ? buildGallery(product) : []
  const specs = product ? deriveSpecs(product) : []
  const listPriceTry = product ? Math.round(product.priceTry * 1.115) : 0

  const promptDisplay = promptRaw.slice(0, PROMPT_MAX)

  const mainSrc = gallery[galleryIndex] ?? ''

  useEffect(() => {
    let cancelled = false
    void fetchModifyPreviewItems().then((items) => {
      if (!cancelled && items.length) setModifyPreviewItems(items)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const n = modifyPreviewItems.length
    setVariantIndex((i) => (n <= 0 ? 0 : Math.min(Math.max(i, 0), n - 1)))
  }, [modifyPreviewItems.length])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    return () => {
      if (loadingTimerRef.current) window.clearTimeout(loadingTimerRef.current)
    }
  }, [])

  useEffect(() => {
    setGalleryIndex(0)
    setImgFailed(false)
  }, [product?.id])

  useEffect(() => {
    if (gallery.length <= 1 || !thumbStripRef.current) return
    const btns = thumbStripRef.current.querySelectorAll<HTMLElement>('[data-gallery-thumb]')
    const el = btns[galleryIndex]
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })
  }, [galleryIndex, gallery.length])

  const goGallery = (i: number) => {
    const n = gallery.length
    if (n <= 0) return
    setGalleryIndex((i + n) % n)
    setImgFailed(false)
  }

  const generate = () => {
    const val = promptDisplay.trim()
    if (!val) return
    if (previewPhase === 'loading') return
    if (loadingTimerRef.current) window.clearTimeout(loadingTimerRef.current)

    setSellerSent(false)
    setPreviewPhase('loading')
    loadingTimerRef.current = window.setTimeout(() => {
      setCompletedPrompt(val)
      setSavedPromptSnippet(val.length > 30 ? `${val.slice(0, 30)}…` : val)
      setVariantIndex(0)
      setPreviewPhase('done')
      loadingTimerRef.current = undefined
    }, 2200)
  }

  const selectPreview = (i: number) => {
    setVariantIndex(i)
    setSellerSent(false)
  }

  const sendToSeller = () => {
    if (sellerSent) return
    if (previewPhase !== 'done') {
      promptTextareaRef.current?.focus()
      return
    }
    setSellerSent(true)
  }

  const generateModifyArQr = async () => {
    if (!product) return
    setModifyArQrBusy(true)
    try {
      const sessionId = crypto.randomUUID()
      const artisanShort = product.artisan.split('·')[0]?.trim() ?? product.artisan
      const productData = {
        id: sessionId,
        name: `${product.name} — modifiye`,
        category: 'Modifiye',
        artisan: artisanShort,
        glbUrl: MODIFY_AR_GLB,
        usdzUrl: MODIFY_AR_USDZ,
      }
      localStorage.setItem(`product_${sessionId}`, JSON.stringify(productData))

      const encoded = encodeURIComponent(JSON.stringify(productData))
      const origin = getArShareOrigin()
      const url = `${origin}/ar/${sessionId}?data=${encoded}`
      const qr = await QRCode.toDataURL(url, {
        width: 300,
        margin: 3,
        errorCorrectionLevel: 'M',
        color: { dark: '#121212', light: '#ffffff' },
      })
      setModifyArQrSrc(qr)
    } catch (e) {
      console.warn(e)
      setModifyArQrSrc(null)
    } finally {
      setModifyArQrBusy(false)
    }
  }

  const swipeThresholdPx = 45

  const onCarouselTouchStart = (e: React.TouchEvent) => {
    if (gallery.length <= 1) return
    const t = e.touches[0]
    swipeRef.current = { x: t.clientX, y: t.clientY }
  }

  const onCarouselTouchEnd = (e: React.TouchEvent) => {
    if (gallery.length <= 1) return
    const start = swipeRef.current
    swipeRef.current = null
    if (!start) return
    const t = e.changedTouches[0]
    const dx = t.clientX - start.x
    const dy = t.clientY - start.y
    if (Math.abs(dx) < swipeThresholdPx || Math.abs(dx) < Math.abs(dy)) return
    if (dx > 0) goGallery(galleryIndex - 1)
    else goGallery(galleryIndex + 1)
  }

  if (!product) {
    return (
      <main className="product-detail-page">
        <p className="product-detail-muted">Ürün bulunamadı.</p>
        <Link className="product-detail-backlink" to="/">
          Ana sayfaya dön
        </Link>
      </main>
    )
  }

  const showArrows = gallery.length > 1

  return (
    <div id="product-detail-route">
      <div className="pd-layout">
        <div
          role="presentation"
          className={`pd-lightbox${lightboxOpen ? ' pd-open' : ''}`}
          onClick={() => setLightboxOpen(false)}
        >
          <div className="pd-lightbox-inner" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <button type="button" className="pd-lightbox-close" onClick={() => setLightboxOpen(false)}>
              ×
            </button>
            <img src={mainSrc} alt="" decoding="async" />
          </div>
        </div>

        <header className="pd-icon-bar" aria-label="Üst araç çubuğu">
          <div style={{ marginRight: 'auto', display: 'flex', alignItems: 'center', gap: 12 }}>
            <Link className="brand" to="/" aria-label="Perinova ana sayfa" style={{ textDecoration: 'none', color: 'inherit' }}>
              <img src={logo} alt="Perinova logosu" className="brand-logo" width={28} height={36} />
            </Link>
          </div>
          <button type="button" className="pd-nav-icon-btn" aria-label="İstek listesi">
            <svg className="pd-svg-icon" width="14" height="14" viewBox="0 0 24 24" fill="none">
              <path
                d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"
                stroke="currentColor"
                strokeWidth={2}
              />
            </svg>
          </button>
          <button type="button" className="pd-nav-icon-btn" aria-label="Sepet">
            <svg className="pd-svg-icon" width="14" height="14" viewBox="0 0 24 24" fill="none">
              <circle cx="9" cy="21" r="1" stroke="currentColor" strokeWidth={2} />
              <circle cx="20" cy="21" r="1" stroke="currentColor" strokeWidth={2} />
              <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" stroke="currentColor" strokeWidth={2} />
            </svg>
          </button>
        </header>

        <nav className="breadcrumb" aria-label="Sayfa yolu">
          <Link to="/">Ana sayfa</Link>
          <span className="breadcrumb-sep">/</span>
          <Link to="/#magaza">Mağaza</Link>
          <span className="breadcrumb-sep">/</span>
          <span className="breadcrumb-current">{product.name}</span>
        </nav>

        <div className="pd-main-grid">
          <section className="pd-left-section" aria-labelledby="pd-product-heading">
            <div className="pd-media-title-row">
              <div
                className="pd-col-media"
                role="region"
                aria-roledescription="Görsel galerisi"
                aria-label={`${product.name} görselleri, ${gallery.length} adet`}
              >
                <div
                  className="pd-image-wrapper"
                  onTouchStart={onCarouselTouchStart}
                  onTouchEnd={onCarouselTouchEnd}
                >
                  {!showArrows ? null : (
                    <button type="button" className="pd-img-arrow pd-prev" aria-label="Önceki görsel" onClick={() => goGallery(galleryIndex - 1)}>
                      ‹
                    </button>
                  )}
                  <button
                    type="button"
                    className="pd-image-container"
                    onClick={() => setLightboxOpen(true)}
                    aria-label="Görseli büyüt"
                  >
                    {!imgFailed ? (
                      <img
                        key={mainSrc}
                        src={mainSrc}
                        alt={product.name}
                        onError={() => setImgFailed(true)}
                      />
                    ) : (
                      <div className="pd-image-fallback-msg" role="img" aria-label={product.name}>
                        Görsel yüklenemedi
                      </div>
                    )}
                    <span className="pd-img-badge-new">YENİ</span>
                  </button>
                  {!showArrows ? null : (
                    <button type="button" className="pd-img-arrow pd-next" aria-label="Sonraki görsel" onClick={() => goGallery(galleryIndex + 1)}>
                      ›
                    </button>
                  )}
                </div>
                <div className="pd-thumb-strip" ref={thumbStripRef}>
                  {gallery.map((src, i) => (
                    <button
                      key={`${i}-${src}`}
                      type="button"
                      data-gallery-thumb
                      className={`pd-thumb${i === galleryIndex ? ' active' : ''}`}
                      data-active={i === galleryIndex}
                      onClick={() => {
                        setGalleryIndex(i)
                        setImgFailed(false)
                      }}
                      aria-current={i === galleryIndex ? 'true' : undefined}
                      aria-label={`Görsel ${i + 1}`}
                    >
                      <img src={src} alt="" decoding="async" />
                    </button>
                  ))}
                </div>
              </div>

              <div className="pd-col-title">
                <h1 id="pd-product-heading" className="pd-product-title">
                  {product.name}
                </h1>
                <p className="pd-product-subtitle">{product.artisan}</p>

                <div className="pd-price-block">
                  <div className="pd-price-old">{formatProductPrice(listPriceTry)}</div>
                  <div className="pd-price-main-row">
                    <div className="pd-price-amount">{formatProductPrice(product.priceTry)}</div>
                    <span className="pd-price-badge-low">ÖNE ÇIKAN FİYAT</span>
                  </div>
                  <div className="pd-price-note">Kapadokyadan · El işçiliği</div>
                </div>

                <div className="pd-cta-row">
                  <Link
                    className="pd-btn pd-btn-outline"
                    to={`/ar/${product.id}?hikaye=1`}
                    aria-label={`Hikayesini dinle — 3 boyutlu görünüm: ${product.name}`}
                  >
                    <svg className="pd-svg-icon" width="14" height="14" viewBox="0 0 24 24" fill="none">
                      <path
                        d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"
                        stroke="currentColor"
                        strokeWidth={1.8}
                      />
                      <polyline points="3.27 6.96 12 12.01 20.73 6.96" stroke="currentColor" strokeWidth={1.8} />
                      <line x1="12" y1="22.08" x2="12" y2="12" stroke="currentColor" strokeWidth={1.8} />
                    </svg>
                    Hikayesini dinle (3D)
                  </Link>
                  <button
                    type="button"
                    className="pd-btn pd-btn-primary"
                    onClick={() => navigateToPerinovaCheckout(product, mainSrc)}
                  >
                    <svg className="pd-svg-icon" width="14" height="14" viewBox="0 0 24 24" fill="none">
                      <circle cx="9" cy="21" r="1" stroke="currentColor" strokeWidth={2} />
                      <circle cx="20" cy="21" r="1" stroke="currentColor" strokeWidth={2} />
                      <path
                        d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"
                        stroke="currentColor"
                        strokeWidth={2}
                      />
                    </svg>
                    Satın Al
                  </button>
                </div>
              </div>
            </div>

            <div className="pd-col-info">
              <div className="rating-row">
                <div className="stars">
                  <span className="star">
                    ★
                  </span>
                  <span className="star">★</span>
                  <span className="star">★</span>
                  <span className="star">★</span>
                  <span className="star">★</span>
                </div>
                <span className="rating-score">4.9</span>
                <span className="rating-count">(143)</span>
                <span className="rating-sep">·</span>
                <span className="rating-verified">
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" aria-hidden>
                    <polyline points="20 6 9 17 4 12" stroke="currentColor" strokeWidth={2.5} />
                  </svg>
                  Onaylı satıcı
                </span>
              </div>

              <div>
                <div className="pd-specs-label">Ürün Özellikleri</div>
                <div className="pd-specs-list">
                  {specs.map((row) => (
                    <div key={`${row.key}-${row.value}`} className="pd-spec-row">
                      <span className="pd-spec-key">{leadingUpperTr(row.key)}</span>
                      <span className="pd-spec-val">{leadingUpperTr(row.value)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <aside
            className={`pd-right-sidebar${sidebarCollapsed ? ' pd-collapsed' : ''}`}
            aria-label="Kişiselleştirme"
          >
            <button
              type="button"
              className="pd-sidebar-toggle"
              onClick={() => setSidebarCollapsed((c) => !c)}
              title="Genişlet / daralt"
            >
              {sidebarCollapsed ? '›' : '‹'}
            </button>

            <div className="pd-sidebar-body">
              <div className="pd-sidebar-header">
                <div className="pd-sidebar-title">
                  <span className="pd-title-icon">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                      <path d="M12 20h9" stroke="#d4834a" strokeWidth={2} />
                      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" stroke="#d4834a" strokeWidth={2} />
                    </svg>
                  </span>
                  Modifiye et
                </div>
                <div className="pd-sidebar-sub">İstediğin değişikliği yaz, görsel önizlemesi oluştur</div>
              </div>

              <div className="prompt-section">
                <div className="prompt-label">Prompt</div>
                <div className="prompt-wrap">
                  <textarea
                    ref={promptTextareaRef}
                    className="prompt-input"
                    value={promptDisplay}
                    onChange={(e) => setPromptRaw(e.target.value.slice(0, PROMPT_MAX))}
                    rows={4}
                    maxLength={PROMPT_MAX}
                    placeholder="ör. Kenar çizgisinde lacivert vurgula, motif aynı kalsın…"
                  />
                  <div className="prompt-footer">
                    <span className="prompt-hint">{promptDisplay.length} / {PROMPT_MAX}</span>
                    <button type="button" className="generate-btn" disabled={previewPhase === 'loading'} onClick={() => generate()}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
                        <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" stroke="currentColor" strokeWidth={2} />
                      </svg>
                      Görsel üret
                    </button>
                  </div>
                </div>
              </div>

              <div className="preview-section">
                {previewPhase === 'empty' ? (
                  <div className="pd-empty-state">
                    <div className="pd-empty-icon" aria-hidden>
                      🖼️
                    </div>
                    <div className="pd-empty-title">Henüz görsel yok</div>
                    <div className="pd-empty-sub">
                      Yukarıya bir istek yazın ve
                      <br />
                      &quot;Görsel üret&quot; butonuna basın.
                    </div>
                  </div>
                ) : null}
                {previewPhase === 'loading' ? (
                  <div className="loading-state">
                    <div className="pd-spinner" />
                    <div className="loading-text">Önizleme oluşturuluyor…</div>
                  </div>
                ) : null}
                {previewPhase === 'done' ? (
                  <>
                    <div className="pd-result-header">
                      <div className="pd-result-label">Önizleme varyasyonları</div>
                      <div className="pd-result-prompt-tag" title={completedPrompt}>
                        {savedPromptSnippet}
                      </div>
                    </div>
                    <div className="pd-preview-grid">
                      {modifyPreviewItems.map((item, i) => (
                        <figure key={item.url}>
                          <button
                            type="button"
                            className={`pd-preview-card${i === variantIndex ? ' pd-selected' : ''}`}
                            onClick={() => selectPreview(i)}
                          >
                            <img
                              className="pd-preview-img"
                              src={item.url}
                              alt={`${product?.name ?? 'Ürün'} — ${item.label}`}
                              loading="lazy"
                              decoding="async"
                              draggable={false}
                            />
                            <span className="pd-preview-check" aria-hidden>
                              ✓
                            </span>
                          </button>
                          <figcaption className="pd-preview-sub">{item.label}</figcaption>
                        </figure>
                      ))}
                    </div>
                  </>
                ) : null}
              </div>

              <div className="seller-section">
                <div className="pd-modify-actions">
                  <button
                    type="button"
                    className="pd-btn-ar-try"
                    disabled={modifyArQrBusy}
                    onClick={() => void generateModifyArQr()}
                  >
                    <svg className="pd-svg-icon" width="14" height="14" viewBox="0 0 24 24" fill="none">
                      <path
                        d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"
                        stroke="currentColor"
                        strokeWidth={1.8}
                      />
                      <polyline points="3.27 6.96 12 12.01 20.73 6.96" stroke="currentColor" strokeWidth={1.8} />
                      <line x1="12" y1="22.08" x2="12" y2="12" stroke="currentColor" strokeWidth={1.8} />
                    </svg>
                    {modifyArQrBusy ? 'QR oluşturuluyor…' : `AR'da dene`}
                  </button>

                  {modifyArQrSrc ? (
                    <div className="pd-ar-qr-panel">
                      <p className="pd-ar-qr-caption">
                        QR’yi telefonla taratın — AR ekranında modifiye modeli masa üzerinde görürsünüz.
                      </p>
                      <img
                        className="pd-ar-qr-img"
                        src={modifyArQrSrc}
                        alt="Modifiye AR bağlantısı için QR kodu"
                        decoding="async"
                      />
                      <a
                        className="pd-ar-qr-download"
                        href={modifyArQrSrc}
                        download={`modifiye-ar-${product.id}-qr.png`}
                      >
                        QR indir
                      </a>
                    </div>
                  ) : null}

                  <button type="button" className={`seller-btn${sellerSent ? ' pd-sent' : ''}`} onClick={sendToSeller}>
                    {sellerSent ? (
                      <>
                        <svg className="pd-svg-icon" width="14" height="14" viewBox="0 0 24 24" fill="none">
                          <polyline points="20 6 9 17 4 12" stroke="currentColor" strokeWidth={2.5} />
                        </svg>
                        Satıcıya gönderildi
                      </>
                    ) : (
                      <>
                        <svg className="pd-svg-icon" width="14" height="14" viewBox="0 0 24 24" fill="none">
                          <line x1="22" y1="2" x2="11" y2="13" stroke="currentColor" strokeWidth={2.5} />
                          <polygon points="22 2 15 22 11 13 2 9 22 2" stroke="currentColor" strokeWidth={2.5} />
                        </svg>
                        Satıcıya gönder
                      </>
                    )}
                  </button>
                </div>
                <p className="seller-note">
                  {sellerSent ? 'İsteğiniz ustayla paylaşıldı; en geç birkaç iş günü içinde haber bekleyebilirsiniz.' : 'Seçili özet satıcıya iletilir · Demo modundasınız'}
                </p>
              </div>
            </div>
          </aside>
        </div>

        <footer className="pd-footer-strip">
          <div>© {new Date().getFullYear()} Perinova — Türkiye el sanatları</div>
          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
            <Link to="/">Ana sayfa</Link>
            <Link to="/#magaza">Mağaza</Link>
            <span>İletişim</span>
          </div>
        </footer>
      </div>
    </div>
  )
}
