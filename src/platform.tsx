/** iPhone / iPadOS Safari – WebXR immersive‑AR yok; Quick Look (model-viewer) kullanıyoruz */
export function isIosLikeTouchDevice(): boolean {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent;
    if (/iPhone|iPod/i.test(ua)) return true;
    if (/iPad/i.test(ua)) return true;
    if (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 2) return true;
    return false;
  }
  