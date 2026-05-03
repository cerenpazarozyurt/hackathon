import { useEffect, useState, type FormEvent } from 'react'

type AuthMode = 'login' | 'register'
type AuthType = 'customer' | 'seller'

const NEVSEHIR_ILCELER = [
  'Merkez',
  'Acıgöl',
  'Avanos',
  'Derinkuyu',
  'Gülşehir',
  'Hacıbektaş',
  'Kozaklı',
  'Ürgüp',
]

export interface UserRecord {
  name: string
  email: string
  password: string
  city?: string
  district?: string
  storeName?: string
}

function saveUser(type: AuthType, user: UserRecord) {
  const key = type === 'customer' ? 'elizi_customers' : 'elizi_sellers'
  const existing: UserRecord[] = JSON.parse(localStorage.getItem(key) || '[]')
  existing.push(user)
  localStorage.setItem(key, JSON.stringify(existing))
}

function findUser(type: AuthType, email: string, password: string): UserRecord | null {
  const key = type === 'customer' ? 'elizi_customers' : 'elizi_sellers'
  const users: UserRecord[] = JSON.parse(localStorage.getItem(key) || '[]')
  return users.find((u) => u.email === email && u.password === password) ?? null
}

function emailExists(type: AuthType, email: string): boolean {
  const key = type === 'customer' ? 'elizi_customers' : 'elizi_sellers'
  const users: UserRecord[] = JSON.parse(localStorage.getItem(key) || '[]')
  return users.some((u) => u.email === email)
}

const SLIDES = [
  { src: '/comlek_yeni.png', caption: "Avanos'un kırmızı kiline dokunan eller" },
  { src: '/comlek1_yeni.jpg', caption: 'Çarkta şekillenen her çömlek ayrı bir hikâye' },
  { src: '/images1_yeni.jpg', caption: 'Seramik ve toprak: gelenekten sofraya' },
  { src: '/kilim_yeni.jpg', caption: 'Nesilden nesile aktarılan dokuma zanaatı' },
] as const

export interface AuthModalProps {
  type: AuthType
  onClose: () => void
  onSuccess: (user: UserRecord) => void
  /** Örn. “Müşteri Ol” için kayıt sekmesi */
  defaultMode?: AuthMode
}

export function AuthModal({ type, onClose, onSuccess, defaultMode = 'login' }: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>(defaultMode)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [storeName, setStoreName] = useState('')
  const [city, setCity] = useState('')
  const [district, setDistrict] = useState('')
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [slide, setSlide] = useState(0)

  const isSeller = type === 'seller'

  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [])

  useEffect(() => {
    const id = window.setInterval(() => setSlide((s) => (s + 1) % SLIDES.length), 3600)
    return () => window.clearInterval(id)
  }, [])

  const switchMode = (next: AuthMode) => {
    setMode(next)
    setError('')
    setSuccessMsg('')
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setSuccessMsg('')

    if (mode === 'register') {
      if (!name.trim() || !email.trim() || !password.trim()) {
        setError('Tüm alanları doldurun.')
        return
      }
      if (!city.trim()) {
        setError(isSeller ? 'Şehir bilgisi zorunludur.' : 'Ülke / şehir bilgisi zorunludur.')
        return
      }
      if (isSeller && !storeName.trim()) {
        setError('Mağaza adı zorunludur.')
        return
      }
      if (emailExists(type, email)) {
        setError('Bu e-posta zaten kayıtlı.')
        return
      }
      const user: UserRecord = {
        name,
        email,
        password,
        city: city.trim(),
        ...(isSeller ? { storeName, district: district || undefined } : {}),
      }
      saveUser(type, user)
      switchMode('login')
      setName('')
      setStoreName('')
      setCity('')
      setDistrict('')
      setPassword('')
      setSuccessMsg('Kayıt başarılı! Giriş yapabilirsiniz.')
    } else {
      if (!email.trim() || !password.trim()) {
        setError('E-posta ve şifre zorunludur.')
        return
      }
      const user = findUser(type, email, password)
      if (!user) {
        setError('E-posta veya şifre hatalı.')
        return
      }
      onSuccess(user)
    }
  }

  return (
    <>
      <style>{`
        @keyframes authFadeIn {
          from { opacity: 0; transform: scale(0.97) translateY(18px); }
          to   { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes slideIn {
          from { opacity: 0; transform: scale(1.06); }
          to   { opacity: 1; transform: scale(1); }
        }
        .auth-input::placeholder { color: rgba(245,236,215,0.35); }
        .auth-input { color: #f5ecd7; background: transparent; border: none; outline: none; flex: 1; font-size: 14px; font-family: 'DM Sans', sans-serif; }
        .auth-field { display: flex; align-items: center; gap: 10px; background: rgba(245,236,215,0.07); border: 1px solid rgba(245,236,215,0.14); border-radius: 12px; padding: 13px 16px; transition: border-color 0.2s; }
        .auth-field:focus-within { border-color: rgba(201,168,76,0.55); }
        .auth-slide-dot { width: 6px; height: 6px; border-radius: 50%; background: rgba(245,236,215,0.35); transition: background 0.3s, transform 0.3s; cursor: pointer; border: none; padding: 0; }
        .auth-slide-dot.active { background: #c9a84c; transform: scale(1.35); }
        .auth-submit { width: 100%; margin-top: 6px; background: linear-gradient(135deg, #8b4513 0%, #6b3410 100%); color: #f5ecd7; border: 1px solid rgba(201,168,76,0.3); border-radius: 14px; padding: 15px; font-weight: 700; font-size: 15px; letter-spacing: 0.06em; cursor: pointer; font-family: 'DM Sans', sans-serif; transition: opacity 0.15s, transform 0.15s; }
        .auth-submit:hover { opacity: 0.88; transform: translateY(-1px); }
        .auth-toggle-btn { background: none; border: none; color: #c9a84c; font-weight: 700; cursor: pointer; font-size: 13px; font-family: 'DM Sans', sans-serif; padding: 0; }
        .auth-close-btn { position: absolute; top: 14px; right: 14px; background: rgba(26,18,8,0.45); border: 1px solid rgba(245,236,215,0.2); border-radius: 50%; width: 32px; height: 32px; color: #f5ecd7; font-size: 13px; cursor: pointer; display: flex; align-items: center; justify-content: center; z-index: 2; transition: background 0.2s; }
        .auth-close-btn:hover { background: rgba(139,69,19,0.6); }
        .auth-modal-root-grid { display: grid; grid-template-columns: 1fr 1fr; border-radius: 26px; overflow: hidden; min-height: 560px; animation: authFadeIn 0.34s cubic-bezier(.22,1,.36,1); box-shadow: 0 40px 100px rgba(0,0,0,0.65); width: 100%; max-width: 820px; }
        .auth-modal-slide-col { position: relative; overflow: hidden; min-height: 220px; }
        @media (max-width: 720px) {
          .auth-modal-root-grid { grid-template-columns: 1fr; min-height: unset; max-width: 440px; }
          .auth-modal-slide-col { min-height: 200px; height: 32vh; max-height: 280px; }
        }
      `}</style>

      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose()
        }}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9999,
          background: 'rgba(10,7,3,0.78)',
          backdropFilter: 'blur(12px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px',
        }}
        role="presentation"
      >
        <div
          className="auth-modal-root-grid"
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-heading"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose()
          }}
        >
          {/* Sol: kayan fotoğraf */}
          <div className="auth-modal-slide-col">
            {SLIDES.map((s, i) => (
              <div
                key={s.src}
                style={{
                  position: 'absolute',
                  inset: 0,
                  opacity: i === slide ? 1 : 0,
                  transition: 'opacity 0.5s ease',
                  animation: i === slide ? 'slideIn 0.5s ease' : 'none',
                }}
              >
                <img
                  src={s.src}
                  alt=""
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background:
                      'linear-gradient(to top, rgba(26,18,8,0.88) 0%, rgba(26,18,8,0.18) 55%, transparent 100%)',
                  }}
                />
              </div>
            ))}

            <div
              style={{
                position: 'absolute',
                top: '28px',
                left: '28px',
                zIndex: 2,
              }}
            >
              <p
                style={{
                  margin: 0,
                  fontSize: '11px',
                  fontWeight: 700,
                  letterSpacing: '0.2em',
                  color: '#c9a84c',
                }}
              >
                PERINOVA
              </p>
              <h2
                style={{
                  margin: '4px 0 0',
                  fontFamily: "'Cormorant Garamond', serif",
                  fontSize: 'clamp(22px, 4vw, 28px)',
                  fontWeight: 700,
                  color: '#f5ecd7',
                  lineHeight: 1.2,
                }}
              >
                Her eser bir
                <br />
                elin{' '}
                <em style={{ fontStyle: 'italic', color: '#c9a84c' }}>izini</em> taşır
              </h2>
            </div>

            <div style={{ position: 'absolute', bottom: '24px', left: '24px', right: '24px', zIndex: 2 }}>
              <p
                style={{
                  margin: '0 0 12px',
                  fontFamily: "'Cormorant Garamond', serif",
                  fontSize: '16px',
                  fontStyle: 'italic',
                  color: 'rgba(245,236,215,0.75)',
                  lineHeight: 1.4,
                }}
              >
                {SLIDES[slide].caption}
              </p>
              <div style={{ display: 'flex', gap: '8px' }}>
                {SLIDES.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    className={`auth-slide-dot${i === slide ? ' active' : ''}`}
                    onClick={() => setSlide(i)}
                    aria-label={`Slayt ${i + 1}`}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Sağ: form */}
          <div
            style={{
              background: '#1e1710',
              padding: '40px 36px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              position: 'relative',
            }}
          >
            <button className="auth-close-btn" type="button" onClick={onClose} aria-label="Kapat">
              ✕
            </button>

            <p
              style={{
                margin: '0 0 4px',
                fontSize: '11px',
                fontWeight: 700,
                letterSpacing: '0.15em',
                color: '#c9a84c',
              }}
            >
              {isSeller ? 'SATICI PORTALI' : 'MÜŞTERİ PORTALI'}
            </p>
            <h2
              id="auth-modal-heading"
              style={{
                margin: '0 0 6px',
                fontFamily: "'Cormorant Garamond', serif",
                fontSize: 'clamp(28px, 5vw, 36px)',
                fontWeight: 700,
                color: '#f5ecd7',
                lineHeight: 1.1,
              }}
            >
              {mode === 'login' ? 'Giriş Yap' : 'Kayıt Ol'}
            </h2>
            <p style={{ margin: '0 0 24px', fontSize: '13px', color: 'rgba(245,236,215,0.45)' }}>
              {mode === 'login' ? 'Hesabınıza giriş yapın' : 'Yeni hesap oluşturun'}
            </p>

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '11px' }}>
              {mode === 'register' ? (
                <div className="auth-field">
                  <span style={{ fontSize: '14px', opacity: 0.6 }} aria-hidden="true">
                    👤
                  </span>
                  <input
                    className="auth-input"
                    type="text"
                    placeholder="Ad Soyad"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoComplete="name"
                  />
                </div>
              ) : null}

              {mode === 'register' && !isSeller ? (
                <div className="auth-field">
                  <span style={{ fontSize: '14px', opacity: 0.6 }} aria-hidden="true">
                    🌍
                  </span>
                  <input
                    className="auth-input"
                    type="text"
                    placeholder="Ülke / Şehir"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    autoComplete="off"
                    aria-label="Ülke ve şehir"
                  />
                </div>
              ) : null}

              {mode === 'register' && isSeller ? (
                <div className="auth-field">
                  <span style={{ fontSize: '14px', opacity: 0.6 }} aria-hidden="true">
                    🏙️
                  </span>
                  <input
                    className="auth-input"
                    type="text"
                    placeholder="Şehir"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    autoComplete="address-level2"
                    aria-label="Şehir"
                  />
                </div>
              ) : null}

              {mode === 'register' && isSeller ? (
                <>
                  <div className="auth-field">
                    <span style={{ fontSize: '14px', opacity: 0.6 }} aria-hidden="true">
                      🏪
                    </span>
                    <input
                      className="auth-input"
                      type="text"
                      placeholder="Mağaza Adı"
                      value={storeName}
                      onChange={(e) => setStoreName(e.target.value)}
                      autoComplete="organization"
                    />
                  </div>
                  <div className="auth-field">
                    <span style={{ fontSize: '14px', opacity: 0.6 }} aria-hidden="true">
                      📌
                    </span>
                    <select
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      aria-label="İlçe (Nevşehir)"
                      style={{
                        flex: 1,
                        background: 'transparent',
                        border: 'none',
                        outline: 'none',
                        color: district ? '#f5ecd7' : 'rgba(245,236,215,0.35)',
                        fontSize: '14px',
                        fontFamily: "'DM Sans', sans-serif",
                        cursor: 'pointer',
                      }}
                    >
                      <option value="" style={{ background: '#1e1710', color: 'rgba(245,236,215,0.5)' }}>
                        İlçe seçin (Nevşehir)
                      </option>
                      {NEVSEHIR_ILCELER.map((ilce) => (
                        <option key={ilce} value={ilce} style={{ background: '#1e1710', color: '#f5ecd7' }}>
                          {ilce}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              ) : null}

              <div className="auth-field">
                <span style={{ fontSize: '14px', opacity: 0.6 }} aria-hidden="true">
                  ✉️
                </span>
                <input
                  className="auth-input"
                  type="email"
                  placeholder="E-posta"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                />
              </div>

              <div className="auth-field" style={{ position: 'relative' }}>
                <span style={{ fontSize: '14px', opacity: 0.6 }} aria-hidden="true">
                  🔒
                </span>
                <input
                  className="auth-input"
                  type={showPass ? 'text' : 'password'}
                  placeholder="Şifre"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: '13px',
                    color: 'rgba(245,236,215,0.4)',
                    padding: 0,
                  }}
                  aria-label={showPass ? 'Şifreyi gizle' : 'Şifreyi göster'}
                >
                  {showPass ? '🙈' : '👁️'}
                </button>
              </div>

              {error ? <p style={{ color: '#e07b5a', fontSize: '13px', margin: 0 }}>{error}</p> : null}
              {successMsg ? (
                <p style={{ color: '#c9a84c', fontSize: '13px', margin: 0, fontWeight: 600 }}>{successMsg}</p>
              ) : null}

              <button type="submit" className="auth-submit">
                {mode === 'login' ? 'Giriş Yap →' : 'Hesap Oluştur →'}
              </button>
            </form>

            <p
              style={{
                textAlign: 'center',
                marginTop: '20px',
                fontSize: '13px',
                color: 'rgba(245,236,215,0.4)',
                marginBottom: 0,
              }}
            >
              {mode === 'login' ? 'Hesabınız yok mu?' : 'Zaten üye misiniz?'}{' '}
              <button
                className="auth-toggle-btn"
                type="button"
                onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
              >
                {mode === 'login' ? 'Kayıt Ol' : 'Giriş Yap'}
              </button>
            </p>
          </div>
        </div>
      </div>
    </>
  )
}
