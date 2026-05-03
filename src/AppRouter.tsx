import { lazy, Suspense, useLayoutEffect, useEffect, useState } from 'react'
import { Routes, Route, useLocation } from 'react-router-dom'
import App from './App'
import ProductDetail from './ProductDetail'
import { ShopCurrencyProvider } from './ShopCurrencyContext'

const ARViewer = lazy(() => import('./ARViewer'))

/** Geri / BFCache sonrası ürün sayfasını sıfırdan mount eder; WebGL çıkışından kalan bozuk görünümü giderir */
function ProductDetailRoute() {
  const location = useLocation()
  const [bfcBump, setBfcBump] = useState(0)

  useLayoutEffect(() => {
    if (!location.pathname.startsWith('/urun')) return
    try {
      if (sessionStorage.getItem('perinova:afterAr') === '1') {
        sessionStorage.removeItem('perinova:afterAr')
        setBfcBump((n) => n + 1)
        document.body.style.removeProperty('overflow')
        document.documentElement.style.removeProperty('overflow')
        window.scrollTo(0, 0)
      }
    } catch {
      /* private mode vb. */
    }
  }, [location.pathname, location.key])

  useEffect(() => {
    const onPageShow = (e: PageTransitionEvent) => {
      if (!e.persisted || !location.pathname.startsWith('/urun')) return
      setBfcBump((n) => n + 1)
      document.body.style.removeProperty('overflow')
      document.documentElement.style.removeProperty('overflow')
      window.scrollTo(0, 0)
    }
    window.addEventListener('pageshow', onPageShow)
    return () => window.removeEventListener('pageshow', onPageShow)
  }, [location.pathname])

  return <ProductDetail key={`${location.pathname}-${location.key}-${bfcBump}`} />
}

/** Her geçişte yeni WebGL ömrü — 3D çıkışında bir sonraki giriş daha temiz */
function ARViewerRoute() {
  const { key } = useLocation()
  return (
    <Suspense fallback={<ArRouteFallback />}>
      <ARViewer key={key} />
    </Suspense>
  )
}

/** 3D/AR veya diyalog çıkışında body overflow sıkışmasını temizler; geri ile dönüşte sayfa yenilenmiş gibi kaydırır. */
function RouteBodyReset() {
  const location = useLocation()
  useLayoutEffect(() => {
    document.body.style.removeProperty('overflow')
    document.documentElement.style.removeProperty('overflow')
    window.scrollTo(0, 0)
    /* BFCache’te paint takılabilir; layout’u zorla yeniden hesaplat */
    window.requestAnimationFrame(() => {
      void document.body.offsetHeight
    })
  }, [location.pathname, location.key])
  return null
}

function ArRouteFallback() {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        background: '#050505',
        color: '#e2c494',
        fontFamily: 'system-ui, sans-serif',
        fontSize: 14,
      }}
    >
      3D görünüm hazırlanıyor…
    </div>
  )
}

export default function AppRouter() {
  return (
    <ShopCurrencyProvider>
      <RouteBodyReset />
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/urun/:id" element={<ProductDetailRoute />} />
        <Route path="/ar/:id" element={<ARViewerRoute />} />
      </Routes>
    </ShopCurrencyProvider>
  )
}
