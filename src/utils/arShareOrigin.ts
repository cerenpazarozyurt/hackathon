/**
 * QR’daki tam URL kökü (satıcı “Ürünü Kaydet” ve modifiye “AR'da dene” aynı mantık; sadece modeller farklı).
 *
 * - `npm run dev -- --host` ile Network satırından IP’nizi yazın (`LAN_ORIGIN_WHEN_LOCALHOST`).
 * - Sayfayı zaten `http://192.168.x.x:5173` üzerinden açtıysanız QR otomatik aynı origin’i kullanır.
 * - Üretim / sabit dağıtım: `.env` içinde `VITE_AR_QR_ORIGIN` (en yüksek öncelik).
 */

/** `npm run dev -- --host` çıktısındaki `Network:` adresi — kendi makinen için güncelle. */
const LAN_ORIGIN_WHEN_LOCALHOST = 'http://172.20.10.2:5173/'

export function getArShareOrigin(): string {
  if (typeof window === 'undefined') return ''

  const fromEnv = import.meta.env.VITE_AR_QR_ORIGIN
  if (typeof fromEnv === 'string' && fromEnv.trim() !== '') {
    return fromEnv.trim().replace(/\/$/, '')
  }

  const h = window.location.hostname
  if (h === 'localhost' || h === '127.0.0.1') {
    return LAN_ORIGIN_WHEN_LOCALHOST.replace(/\/$/, '')
  }
  return window.location.origin
}
