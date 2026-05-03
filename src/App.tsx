import QRCode from 'qrcode'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AuthModal, type UserRecord } from './AuthModal'
import { showcaseProducts, type ShowcaseProduct } from './catalog'
import { useShopCurrency } from './ShopCurrencyContext'
import { getCurrencyName } from './utils/currency'
import { getArShareOrigin } from './utils/arShareOrigin'
import './App.css'
import logo from './assets/yaprak_el_logo_detay.svg'

type UserPortal = 'storefront' | 'seller'
type UploadedPhoto = { name: string; url: string }
type SellerVoiceClip = { name: string; objectUrl: string }

const VISUAL_ANALYSIS_MARKER = '── GÖRSEL ANALİZ'


type SellerVisualAnalysisRow = { label: string; value: string }

const DEFAULT_VISUAL_ANALYSIS_ROWS: SellerVisualAnalysisRow[] = [
  { label: 'Ürün Tipi', value: 'Kapadokya çömlek' },
  {
    label: 'BLIP',
    value: 'düz arka plan üzerinde, yuvarlak gövdeli ve geniş ağızlı bir kil çömlek',
  },
  { label: 'Ana Renk', value: 'açık turuncu / doğal kil tonu' },
  { label: 'Form', value: 'yuvarlak gövdeli, dar tabanlı, geniş ağızlı çömlek formu' },
  {
    label: 'Doku',
    value: 'mat / pürüzlü — doğal ham kil yüzeyi, küçük tanecikli yapı',
  },
  {
    label: 'Desen',
    value: 'desensiz / düz yüzey (kabartma veya oyma yok)',
  },
  { label: 'Ham Madde', value: 'doğal kil / pişmiş toprak' },
  { label: 'Kültürel Tema', value: 'Avanos çömlekçilik geleneği' },
]

const VISUAL_ANALYSIS_LABEL_PAD = 15

/** QR / localStorage ile uyum için düz metin blok */
function formatVisualAnalysisBlock(rows: SellerVisualAnalysisRow[]): string {
  const body = rows
    .map(({ label, value }) => `${label.padEnd(VISUAL_ANALYSIS_LABEL_PAD)}: ${value}`)
    .join('\n\n')
  return `${VISUAL_ANALYSIS_MARKER} ───────────────────────────────────────\n\n${body}`
}

const CUSTOMER_SESSION_KEY = 'elizi_customer_session'

type CustomerSession = Pick<UserRecord, 'name' | 'email' | 'city' | 'district'>

function readStoredCustomer(): CustomerSession | null {
  try {
    const raw = localStorage.getItem(CUSTOMER_SESSION_KEY)
    if (!raw) return null
    const u = JSON.parse(raw) as Partial<CustomerSession>
    if (!u.email || typeof u.name !== 'string') return null
    return {
      name: u.name,
      email: u.email,
      ...(u.city != null ? { city: u.city } : {}),
      ...(u.district != null ? { district: u.district } : {}),
    }
  } catch {
    return null
  }
}

function NavbarLogoutIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M16 17l5-5-5-5M21 12H9"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function SellerVisualAnalysisReadout({ rows }: { rows: SellerVisualAnalysisRow[] }) {
  return (
    <div className="seller-visual-analysis-readout" aria-label="Görsel analiz özeti">
      <div className="seller-visual-analysis-readout-inner">
        <p className="seller-visual-analysis-eyebrow">{VISUAL_ANALYSIS_MARKER}</p>
        <div className="seller-visual-analysis-accent" aria-hidden />
        <dl className="seller-visual-analysis-list">
          {rows.map((row) => (
            <div key={row.label} className="seller-visual-analysis-item">
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  )
}

function ShopProductCard({ product }: { product: ShowcaseProduct }) {
  const [imageFailed, setImageFailed] = useState(false)
  const { formatProductPrice } = useShopCurrency()

  return (
    <article className="product-card">
      <div
        className={`photo-panel photo-panel-product${imageFailed ? ' photo-panel-img-fallback' : ''}${product.listingCardWhite ? ' photo-panel-product--white' : ''}`}
      >
        <div className="product-card-thumb-frame">
          {!imageFailed ? (
            <img
              src={product.thumbnailSrc ?? product.imageSrc}
              alt={product.name}
              className="product-card-cover-img"
              loading="lazy"
              onError={() => setImageFailed(true)}
            />
          ) : (
            <div className="product-card-image-placeholder" role="img" aria-label={product.name}>
              <span className="product-card-image-placeholder-icon" aria-hidden="true" />
              <span className="product-card-image-placeholder-text">{product.name}</span>
            </div>
          )}
        </div>
      </div>
      <div className="product-card-body">
        <div className="product-card-text-block">
          <h3>{product.name}</h3>
          <p className="artisan">{product.artisan}</p>
        </div>
        <div className="product-card-footer">
          <p className="product-card-price">{formatProductPrice(product.priceTry)}</p>
        </div>
      </div>
      <Link className="btn-detailed-inspect" to={`/urun/${product.id}`}>
        Detaylı İncele
      </Link>
    </article>
  )
}

function App() {
  const heroVideos = ['/videos/hero-bg.mp4', '/videos/hero-bg-2.mp4']
  const [activeVideo, setActiveVideo] = useState(0)
  const [isScrolled, setIsScrolled] = useState(false)
  const [userPortal, setUserPortal] = useState<UserPortal>('storefront')
  const [selectedProductType, setSelectedProductType] = useState('Çömlek')
  const [storeName, setStoreName] = useState('Perinova Atölye')
  const [storeLocation, setStoreLocation] = useState('Avanos, Nevsehir')
  const [sellerVoice, setSellerVoice] = useState<SellerVoiceClip | null>(null)
  const [sellerPhotos, setSellerPhotos] = useState<UploadedPhoto[]>([])
  const [isDraggingFile, setIsDraggingFile] = useState(false)
  const [productName, setProductName] = useState('Avanos Mağara Vazosu')
  const [productPriceTry, setProductPriceTry] = useState('2490')
  const [artisan, setArtisan] = useState('Mehmet Usta')
  const [sellerVisualAnalysisRows, setSellerVisualAnalysisRows] = useState<SellerVisualAnalysisRow[] | null>(
    null,
  )
  const [sellerVisualAnalysisBusy, setSellerVisualAnalysisBusy] = useState(false)
  const [sellerSaveQrCode, setSellerSaveQrCode] = useState('')
  const [customerAuthOpen, setCustomerAuthOpen] = useState(false)
  const [customerUser, setCustomerUser] = useState<CustomerSession | null>(() => readStoredCustomer())
  const [sellerAuthOpen, setSellerAuthOpen] = useState(false)
  const voiceInputRef = useRef<HTMLInputElement>(null)
  const galleryInputRef = useRef<HTMLInputElement>(null)
  const sellerProductTypeRef = useRef<HTMLDivElement>(null)
  const sellerVisualAnalysisTimerRef = useRef<number | undefined>(undefined)
  const [sellerProductTypeOpen, setSellerProductTypeOpen] = useState(false)
  const cappadociaProductTypes = ['Çömlek', 'Seramik tabak', 'Kilim', 'El yapımı takı', 'Dekoratif obje']

  const {
    displayCurrency,
    setDisplayCurrency,
    currencyOptions,
    ratesLoading,
  } = useShopCurrency()
  useEffect(() => {
    const timer = window.setInterval(() => {
      setActiveVideo((prev) => (prev + 1) % heroVideos.length)
    }, 6000)

    return () => window.clearInterval(timer)
  }, [heroVideos.length])

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll)
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    if (userPortal !== 'storefront') return

    const targets = document.querySelectorAll<HTMLElement>('[data-animate]')
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible')
            observer.unobserve(entry.target)
          }
        })
      },
      { threshold: 0, rootMargin: '0px 0px 12% 0px' }
    )
    targets.forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [userPortal])

  useEffect(() => {
    return () => {
      if (sellerVisualAnalysisTimerRef.current) window.clearTimeout(sellerVisualAnalysisTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!sellerProductTypeOpen) return
    const onPointerDown = (event: PointerEvent) => {
      const root = sellerProductTypeRef.current
      if (root && !root.contains(event.target as Node)) {
        setSellerProductTypeOpen(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [sellerProductTypeOpen])

  const handleVoiceSelect = (file?: File) => {
    if (!file) return
    setSellerVoice((prev) => {
      if (prev) URL.revokeObjectURL(prev.objectUrl)
      return { name: file.name, objectUrl: URL.createObjectURL(file) }
    })
    if (voiceInputRef.current) voiceInputRef.current.value = ''
  }

  const clearSellerVoice = () => {
    setSellerVoice((prev) => {
      if (prev) URL.revokeObjectURL(prev.objectUrl)
      return null
    })
    if (voiceInputRef.current) voiceInputRef.current.value = ''
  }

  const handleSellerPhotoSelect = (files: FileList | null) => {
    if (!files?.length) return
    setSellerPhotos((prev) => {
      const next = [...prev]
      Array.from(files).forEach((file) => {
        if (next.length < 3) {
          next.push({ name: file.name, url: URL.createObjectURL(file) })
        }
      })
      return next
    })
  }

  const removeSellerPhoto = (photoUrl: string) => {
    setSellerPhotos((prev) => {
      const target = prev.find((photo) => photo.url === photoUrl)
      if (target) URL.revokeObjectURL(target.url)
      const next = prev.filter((photo) => photo.url !== photoUrl)
      if (next.length === 0) {
        setSellerVisualAnalysisBusy(false)
        setSellerVisualAnalysisRows(null)
        if (sellerVisualAnalysisTimerRef.current) {
          window.clearTimeout(sellerVisualAnalysisTimerRef.current)
          sellerVisualAnalysisTimerRef.current = undefined
        }
      }
      return next
    })
  }

  const runSellerVisualAnalysis = () => {
    if (sellerPhotos.length === 0 || sellerVisualAnalysisBusy) return
    if (sellerVisualAnalysisTimerRef.current) window.clearTimeout(sellerVisualAnalysisTimerRef.current)
    setSellerVisualAnalysisBusy(true)
    sellerVisualAnalysisTimerRef.current = window.setTimeout(() => {
      sellerVisualAnalysisTimerRef.current = undefined
      setSellerVisualAnalysisRows([...DEFAULT_VISUAL_ANALYSIS_ROWS])
      setSellerVisualAnalysisBusy(false)
    }, 2600)
  }

  const goStorefront = () => {
    clearSellerVoice()
    setUserPortal('storefront')
    setSellerAuthOpen(false)
    setCustomerAuthOpen(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const closeAuthDialogs = () => {
    setCustomerAuthOpen(false)
    setSellerAuthOpen(false)
  }

  const logoutCustomer = () => {
    localStorage.removeItem(CUSTOMER_SESSION_KEY)
    setCustomerUser(null)
  }

  if (userPortal === 'seller') {
    return (
      <main className="seller-ai" aria-label="Perinova satıcı analiz ekranı">
        <header className="seller-ai-header">
          <div>
            <p className="kicker">PERINOVA · SATICI STÜDYOSU</p>
            <h1>Ürün Yönetim Paneli</h1>
          </div>
          <button type="button" onClick={goStorefront}>
            Vitrine Dön
          </button>
        </header>

        <section className="seller-ai-layout">
          <article className="seller-ai-card seller-left">
            <h2>Ürün Görsel Galerisi (Maks. 3)</h2>
            <div
              className={`upload-zone ${isDraggingFile ? 'is-dragging' : ''}`}
              onClick={(event) => {
                if ((event.target as HTMLElement).closest('.seller-photo-item')) return
                galleryInputRef.current?.click()
              }}
              onDragEnter={(event) => {
                event.preventDefault()
                setIsDraggingFile(true)
              }}
              onDragOver={(event) => event.preventDefault()}
              onDragLeave={(event) => {
                event.preventDefault()
                setIsDraggingFile(false)
              }}
              onDrop={(event) => {
                event.preventDefault()
                setIsDraggingFile(false)
                handleSellerPhotoSelect(event.dataTransfer.files)
              }}
            >
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={(event) => handleSellerPhotoSelect(event.target.files)}
                hidden
              />
              {sellerPhotos.length ? (
                <div className="seller-photo-grid">
                  {sellerPhotos.map((photo) => (
                    <div key={photo.url} className="seller-photo-item">
                      <img src={photo.url} alt={photo.name} />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          removeSellerPhoto(photo.url)
                        }}
                      >
                        Kaldır
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p>Birden fazla açıdan en fazla 3 fotoğraf yükleyin</p>
              )}
            </div>
            <p className="upload-meta">
              {sellerPhotos.length
                ? `${sellerPhotos.length}/3 fotoğraf yüklendi.`
                : 'Henüz ürün görseli yüklenmedi.'}
            </p>

            {sellerPhotos.length ? (
              <div className="seller-visual-analyze-row">
                <button
                  type="button"
                  className="seller-analyze-btn"
                  disabled={sellerVisualAnalysisBusy}
                  aria-busy={sellerVisualAnalysisBusy}
                  onClick={() => runSellerVisualAnalysis()}
                >
                  {sellerVisualAnalysisBusy ? (
                    <>
                      <span className="seller-analyze-spinner" aria-hidden />
                      Görsel analiz ediliyor…
                    </>
                  ) : (
                    'Analiz et'
                  )}
                </button>
              </div>
            ) : null}

            <label htmlFor="seller-product-type-trigger">Ürün türü</label>
            <div
              className={`seller-select${sellerProductTypeOpen ? ' is-open' : ''}`}
              ref={sellerProductTypeRef}
            >
              <button
                type="button"
                id="seller-product-type-trigger"
                className="seller-select-trigger"
                aria-haspopup="listbox"
                aria-expanded={sellerProductTypeOpen}
                aria-controls="seller-product-type-listbox"
                onClick={() => setSellerProductTypeOpen((prev) => !prev)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault()
                    setSellerProductTypeOpen(false)
                  } else if (!sellerProductTypeOpen && event.key === 'ArrowDown') {
                    event.preventDefault()
                    setSellerProductTypeOpen(true)
                  }
                }}
              >
                <span className="seller-select-value">{selectedProductType}</span>
                <span className="seller-select-chevron" aria-hidden />
              </button>
              {sellerProductTypeOpen ? (
                <ul id="seller-product-type-listbox" className="seller-select-panel" role="listbox">
                  {cappadociaProductTypes.map((type) => (
                    <li
                      key={type}
                      role="option"
                      aria-selected={selectedProductType === type}
                      className={`seller-select-option${selectedProductType === type ? ' is-selected' : ''}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        setSelectedProductType(type)
                        setSellerProductTypeOpen(false)
                      }}
                    >
                      {type}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            <label htmlFor="seller-store-name">Mağaza adı</label>
            <input id="seller-store-name" value={storeName} onChange={(event) => setStoreName(event.target.value)} />
            <label htmlFor="seller-store-location">Mağaza konumu</label>
            <input
              id="seller-store-location"
              value={storeLocation}
              onChange={(event) => setStoreLocation(event.target.value)}
              placeholder="Ilce, Sehir"
            />
            <label htmlFor="seller-product-name">Ürün adı</label>
            <input id="seller-product-name" value={productName} onChange={(event) => setProductName(event.target.value)} />
            <label htmlFor="seller-price">Fiyat</label>
            <input
              id="seller-price"
              value={productPriceTry}
              onChange={(event) => setProductPriceTry(event.target.value)}
              placeholder="Örn: 2490"
              inputMode="decimal"
              autoComplete="off"
            />
            <label htmlFor="seller-artisan">Usta</label>
            <input id="seller-artisan" value={artisan} onChange={(event) => setArtisan(event.target.value)} />
            <button
              type="button"
              className="seller-simple-primary"
              onClick={async () => {
                const id = crypto.randomUUID()

                const productData = {
                  id,
                  name: productName,
                  category: selectedProductType,
                  artisan,
                  priceTry: productPriceTry,
                  description: sellerVisualAnalysisRows?.length
                    ? formatVisualAnalysisBlock(sellerVisualAnalysisRows)
                    : '',
                  storeName,
                  storeLocation,
                  glbUrl: '/models/clay_pot.glb',
                  usdzUrl: '/models/clay_pot_small.usdz',
                  imageUrl: sellerPhotos[0]?.url ?? null,
                  audioUrl: sellerVoice?.name ?? null,
                }

                localStorage.setItem(`product_${id}`, JSON.stringify(productData))

                const encoded = encodeURIComponent(JSON.stringify(productData))
                const url = `${getArShareOrigin()}/ar/${id}?data=${encoded}`
                const qr = await QRCode.toDataURL(url, { width: 256 })
                setSellerSaveQrCode(qr)
              }}
            >
              Ürünü Kaydet
            </button>

            {sellerSaveQrCode ? (
              <div className="seller-qr-panel">
                <p className="seller-qr-caption">QR Kod hazır — telefonla okut</p>
                <img className="seller-qr-img" src={sellerSaveQrCode} alt="Ürün QR kodu" />
                <a
                  className="seller-qr-download"
                  href={sellerSaveQrCode}
                  download={`${productName.replace(/[/\\?%*:|"<>]/g, '-').slice(0, 80)}-qr.png`}
                >
                  QR İndir
                </a>
              </div>
            ) : null}
          </article>

          <article className="seller-ai-card seller-right-panel">
            <h2>Satıcı Medya ve Notlar</h2>
            <div className="story-editor-wrap seller-voice-card">
              <div className="story-header-row">
                <h3>Satıcı Ses Kaydı</h3>
              </div>
              <input
                ref={voiceInputRef}
                type="file"
                accept="audio/*"
                onChange={(event) => handleVoiceSelect(event.target.files?.[0])}
                hidden
              />
              <div className="seller-voice-row">
                <button type="button" className="seller-simple-primary" onClick={() => voiceInputRef.current?.click()}>
                  Ses Yükle
                </button>
                <span className="seller-voice-file">{sellerVoice?.name || 'Henüz ses kaydı yüklenmedi.'}</span>
              </div>
              {sellerVoice ? (
                <div className="seller-voice-player">
                  <audio
                    key={sellerVoice.objectUrl}
                    className="seller-voice-audio-el"
                    src={sellerVoice.objectUrl}
                    controls
                    preload="metadata"
                  >
                    Ses önizlemesi için tarayıcınızı güncelleyin.
                  </audio>
                  <button type="button" className="seller-voice-clear-btn" onClick={() => clearSellerVoice()}>
                    Kaldır
                  </button>
                </div>
              ) : null}
            </div>

            {sellerVisualAnalysisRows?.length ? (
              <div className="story-editor-wrap seller-visual-analysis-wrap">
                <SellerVisualAnalysisReadout rows={sellerVisualAnalysisRows} />
              </div>
            ) : null}
          </article>
        </section>
      </main>
    )
  }

  return (
    <main className="app" aria-label="Perinova dijital zanaat pazaryeri">
      <header className={`navbar ${isScrolled ? 'is-scrolled' : ''}`}>
        <a className="brand" href="#" aria-label="Perinova ana sayfa">
          <img src={logo} alt="Perinova logosu" className="brand-logo" />
          <span className="brand-text-wrap">
            <strong>PERINOVA</strong>
            <small>Türk El Sanatları</small>
          </span>
        </a>
        <div className="nav-actions">
          {customerUser ? (
            <button type="button" className="nav-logout-btn" onClick={logoutCustomer} aria-label="Çıkış yap">
              <NavbarLogoutIcon />
            </button>
          ) : (
            <>
              <button
                type="button"
                className="seller-login"
                onClick={() => {
                  setCustomerAuthOpen(true)
                  setSellerAuthOpen(false)
                }}
              >
                Müşteri Ol
              </button>
              <button
                type="button"
                className="seller-login seller-login-secondary"
                onClick={() => {
                  setSellerAuthOpen(true)
                  setCustomerAuthOpen(false)
                }}
              >
                Satıcı Girişi
              </button>
            </>
          )}
        </div>
      </header>

      {customerAuthOpen ? (
        <AuthModal
          key="customer-auth"
          type="customer"
          defaultMode="login"
          onClose={closeAuthDialogs}
          onSuccess={(user) => {
            const session: CustomerSession = {
              name: user.name,
              email: user.email,
              ...(user.city != null && user.city !== '' ? { city: user.city } : {}),
              ...(user.district != null && user.district !== '' ? { district: user.district } : {}),
            }
            localStorage.setItem(CUSTOMER_SESSION_KEY, JSON.stringify(session))
            setCustomerUser(session)
            closeAuthDialogs()
          }}
        />
      ) : null}

      {sellerAuthOpen ? (
        <AuthModal
          key="seller-auth"
          type="seller"
          onClose={closeAuthDialogs}
          onSuccess={(user: UserRecord) => {
            /** Kayıtta girilen bilgileri ürün yönetim panelinde hazır göster */
            if (user.storeName?.trim()) setStoreName(user.storeName.trim())
            const loc = [user.district?.trim(), user.city?.trim()].filter(Boolean).join(', ')
            if (loc) setStoreLocation(loc)
            else if (user.city?.trim()) setStoreLocation(user.city.trim())
            if (user.name?.trim()) setArtisan(user.name.trim())
            setSellerAuthOpen(false)
            setCustomerAuthOpen(false)
            setUserPortal('seller')
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
        />
      ) : null}

      <section className="hero" data-animate>
        <div className="hero-stage" aria-hidden="true">
          <div className="hero-video-track">
            {heroVideos.map((src, index) => (
              <video
                key={src}
                className={`hero-video ${activeVideo === index ? 'is-active' : ''}`}
                autoPlay
                muted
                loop
                playsInline
              >
                <source src={src} type="video/mp4" />
              </video>
            ))}
          </div>
          <div className="stage-glow"></div>
          <div className="vignette"></div>
        </div>

        <div className="hero-layout">
          <div className="hero-content">
            <h1>
              Her eser bir
              <br />
              elin <em className="hero-emphasis">izini</em>
              <br />
              taşır
            </h1>
            <p className="hero-question">QR · AR · Zanaat</p>
            <p className="hero-copy">
              QR okutun — ustanın sesini mağara akustiğiyle dinleyin.
              <br />
              Ürünü satın almadan AR ile evinizde görün.
            </p>
          </div>
        </div>
      </section>

      <section className="hero-info-cards" data-animate>
        <div className="hero-info-cards-inner">
          <article>
            <p>Mistik Bir Yolculuk</p>
            <h3>Mağaranın Atmosferi, Ustanın Sesi</h3>
            <span>QR kodla sahneye dal: ustanın sesi arkada yankılanır, eser üç boyutta açılır.</span>
          </article>
          <article>
            <p>Sanatı Odanıza Taşıyın</p>
            <h3>Ortamda Dene ile Anında Gör</h3>
            <span>Evinizde görmek istediğiniz eseri Ortamda Dene ile masanıza yerleştir, yakından seç.</span>
          </article>
          <article>
            <p>Sizin Dilinizde, Sizin Hikayeniz</p>
            <h3>Yerel ve Samimi Deneyim</h3>
            <span>Hikâyeni kendi dilinde dinle. Fiyat ve para birimi sana uygun görünsün.</span>
          </article>
        </div>
      </section>

      <section id="magaza" className="shop" data-animate>
        <header className="section-head">
          <p className="kicker">Öne Çıkan Ürünler</p>
          <h2>Ustalardan Sınırlı Koleksiyon</h2>
        </header>

        <div className="shop-currency-row">
          <label htmlFor="shop-currency-select" className="shop-currency-label">
            Para birimi
          </label>
          <select
            id="shop-currency-select"
            className="shop-currency-select"
            value={displayCurrency}
            onChange={(event) => setDisplayCurrency(event.target.value)}
            disabled={ratesLoading}
            aria-busy={ratesLoading}
          >
            {currencyOptions.map((code) => (
              <option key={code} value={code}>
                {code} · {getCurrencyName(code)}
              </option>
            ))}
          </select>
        </div>

        <div className="product-scroller">
          {showcaseProducts.map((product) => (
            <ShopProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>

      <footer className="classic-footer">
        <div className="classic-footer-inner">
          <div>
            <a className="brand footer-brand" href="#" aria-label="Perinova ana sayfa">
              <img src={logo} alt="Perinova logosu" className="brand-logo" />
              <span>Perinova</span>
            </a>
            <p>Zanaatin dijital vitrini: güvenli alışveriş, özgün hikayeler.</p>
          </div>
          <nav className="classic-footer-links" aria-label="Footer linkleri">
            <a href="#">Hakkında</a>
            <a href="#">İletişim</a>
            <a href="#">Gizlilik</a>
            <a href="#">Yardım</a>
          </nav>
        </div>
        <p className="classic-copyright">© 2026 Perinova. Tüm hakları saklıdır.</p>
      </footer>
    </main>
  )
}

export default App
