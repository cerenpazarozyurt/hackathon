/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** QR kökünü kod değiştirmeden sabitle (örn. prod). Yoksa localhost’ta `LAN_ORIGIN_WHEN_LOCALHOST`, aksi halde `origin`. */
  readonly VITE_AR_QR_ORIGIN?: string

  /** Modifiye `pot_new` — masaüstü atölye zemine göre çömlek Y (+ yukarı, sahne birimi). */
  readonly VITE_POT_DESKTOP_FLOOR_LIFT?: string
  /** Modifiye `pot_new` — WebXR zemine göre ek Y. */
  readonly VITE_POT_AR_FLOOR_LIFT?: string
  /** Kil çömlek / vitrin (`Hikaye dinle`) masaüstü atölye. */
  readonly VITE_POT_SHOWCASE_DESKTOP_FLOOR_LIFT?: string
  /** Kil çömlek vitrin — WebXR masa. */
  readonly VITE_POT_SHOWCASE_AR_FLOOR_LIFT?: string
}
