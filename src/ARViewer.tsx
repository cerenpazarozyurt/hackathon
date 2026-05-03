import { useParams, useSearchParams } from 'react-router-dom'
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, useGLTF, PerspectiveCamera, Environment, Center, Sparkles, Html } from '@react-three/drei';
import { Suspense, useRef, useEffect, useMemo, Component, type ReactNode, useState, useSyncExternalStore, type ChangeEvent } from 'react';
import {
  XR,
  createXRStore,
  IfInSessionMode,
  useXRHitTest,
  XRDomOverlay,
  useXRSessionModeSupported,
} from '@react-three/xr';
import * as THREE from 'three';
import { isIosLikeTouchDevice } from './platform';
import './ar-story-lang-panel.css';

/** iOS: model-viewer chunk’ını sadece dokunmatik Apple cihazlarda yükle (masaüstü/Android ilk açılışı hızlanır). */
function useLazyModelViewer(): boolean {
  const [ready, setReady] = useState(
    () => typeof customElements !== 'undefined' && !!customElements.get('model-viewer'),
  );
  useEffect(() => {
    if (!isIosLikeTouchDevice()) return;
    if (typeof customElements !== 'undefined' && customElements.get('model-viewer')) {
      queueMicrotask(() => setReady(true));
      return;
    }
    let alive = true;
    void import('@google/model-viewer').then(() => {
      if (alive) setReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);
  return isIosLikeTouchDevice() ? ready : true;
}

/** model-viewer / Quick Look: bazı iOS sürümleri tam https URL ister */
function absolutePublicAssetUrl(path: string): string {
  if (typeof window === 'undefined') return path;
  if (/^https?:\/\//i.test(path)) return path;
  try {
    return new URL(path, window.location.href).href;
  } catch {
    return path;
  }
}

const IOS_MV_SCALE_RAW = import.meta.env.VITE_IOS_MV_SCALE;
/** model-viewer sahne ölçeği — AR’de devasa görünümü azaltır; "x y z" veya tek sayı .env: VITE_IOS_MV_SCALE */
function iosModelViewerScaleAttr(): string {
  const raw = typeof IOS_MV_SCALE_RAW === 'string' ? IOS_MV_SCALE_RAW.trim() : '';
  if (!raw) return '0.1 0.1 0.1';
  const n = Number(raw);
  if (Number.isFinite(n)) return `${n} ${n} ${n}`;
  return raw;
}
/** pmndrs xr store — bileşen ömrü ile sınırlı; ana sayfa yükünde oluşturulmaz (lazy route). */
type XrViewerStore = ReturnType<typeof createXRStore>;

/** WebXR masada çömlek: sınır kutusunun en uzun kenarı hedefi (~m). */
const AR_POT_TARGET_MAX_EXTENT_M = 0.035;
const AR_POT_MIN_BBOX_EXTENT = 1e-5;
/** Atölye masası üç boyutlu ön izlemede çömlek: modele göre normalize (clay_pot’taki sabit 0.006 burada yaklaşık karşılığı). */
const DESKTOP_POT_TARGET_EXTENT_UNITS = 0.42;
/** Zemine yakın ayar (.env): yalnızca modifiye `pot_new` için `VITE_POT_*`; kil çömlek için `VITE_POT_SHOWCASE_*`. */
function parseLiftNumber(raw: string | undefined): number {
  if (typeof raw !== 'string' || !raw.trim()) return 0;
  const n = Number(raw.trim());
  return Number.isFinite(n) ? n : 0;
}

const POT_DESKTOP_FLOOR_LIFT_UNITS_MODIFY = parseLiftNumber(
  import.meta.env.VITE_POT_DESKTOP_FLOOR_LIFT as string | undefined
);
/** Avanos vitrin / clay_pot masaüstü zemine göre (+ yukarı). */
const POT_DESKTOP_FLOOR_LIFT_UNITS_SHOWCASE = parseLiftNumber(
  import.meta.env.VITE_POT_SHOWCASE_DESKTOP_FLOOR_LIFT as string | undefined
);
const POT_AR_FLOOR_LIFT_UNITS_MODIFY = parseLiftNumber(
  import.meta.env.VITE_POT_AR_FLOOR_LIFT as string | undefined
);
const POT_AR_FLOOR_LIFT_UNITS_SHOWCASE = parseLiftNumber(
  import.meta.env.VITE_POT_SHOWCASE_AR_FLOOR_LIFT as string | undefined
);

const _meshBboxScratch = new THREE.Box3();

/**
 * Yardımcı node’ların şişirdiği bbox’ları azaltmak için yalnızca Mesh geometrilerinden sığdırma kutusu (masaya oturtma daha tutarlı).
 */
function boundingBoxMeshesWorld(root: THREE.Object3D): THREE.Box3 | null {
  const merged = new THREE.Box3();
  let hasMesh = false;
  root.updateMatrixWorld(true);
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const g = child.geometry;
    const pos = g.getAttribute?.('position');
    if (!pos || pos.count === 0) return;
    if (!g.boundingBox) g.computeBoundingBox();
    const bb = g.boundingBox;
    if (!bb) return;
    _meshBboxScratch.copy(bb).applyMatrix4(child.matrixWorld);
    if (!hasMesh) {
      merged.copy(_meshBboxScratch);
      hasMesh = true;
    } else {
      merged.union(_meshBboxScratch);
    }
  });
  return hasMesh ? merged : null;
}

function bboxForPotGrounding(obj: THREE.Object3D): THREE.Box3 {
  return boundingBoxMeshesWorld(obj) ?? new THREE.Box3().setFromObject(obj);
}

/** `pot_new`: modifiye QR; kil çömlek (`clay_pot`, vitrin `/ar/id`) ayrı masa mesafesi. */
function potLayoutVariant(potUrl: string): 'modify' | 'showcase' {
  return potUrl.toLowerCase().includes('pot_new') ? 'modify' : 'showcase';
}

/** `PotteryWorkshopDesktop` içindeki silindir: merkez y, yükseklik 1 → üst yüzey y = merkez + yarı yükseklik. */
const WORKSHOP_TABLE_CENTER_Y = 0.5;
const WORKSHOP_TABLE_HEIGHT_UNITS = 1;
const WORKSHOP_TABLE_TOP_Y = WORKSHOP_TABLE_CENTER_Y + WORKSHOP_TABLE_HEIGHT_UNITS / 2;
/** Modifiye `pot_new` — masa yüzeyi ile çömlek tabanı arası (sahne birimi). */
const DESKTOP_CLEAR_ABOVE_MODIFY = 0.22;
/** Kil çömlek / Avanos vitrin (`Hikaye dinle`) için; modifiye değerlere dokunmaz. */
const DESKTOP_CLEAR_ABOVE_SHOWCASE = 0.068;
/** Ölçek hatasında devasa model: gerçek dünyada en uzun kenar bu değeri geçmesin (~m) */
const AR_POT_HARD_MAX_EXTENT_M = 0.12;

function useXrLiveSession(store: XrViewerStore): XRSession | undefined {
  return useSyncExternalStore(
    (onStoreChange) => store.subscribe((_s, _p) => onStoreChange()),
    () => store.getState().session ?? undefined,
    () => undefined,
  );
}

class GlTFErrorBoundary extends Component<{ fallback: ReactNode; children?: ReactNode }, { bad: boolean }> {
  state = { bad: false };

  static getDerivedStateFromError() {
    return { bad: true };
  }

  render() {
    return this.state.bad ? this.props.fallback : this.props.children;
  }
}

/** Modeller süspansiyonda bile Canvas asla düz siyah kalmasın */
function SuspenseBackdrop() {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, d) => {
    if (ref.current) ref.current.rotation.y += d * 0.35;
  });
  return (
    <>
      <ambientLight intensity={0.85} />
      <pointLight position={[2, 3, 2]} intensity={5} color="#d4a574" />
      <mesh ref={ref} position={[0, 1, 0]} castShadow={false}>
        <torusKnotGeometry args={[0.32, 0.1, 64, 16]} />
        <meshStandardMaterial color="#705a43" roughness={0.6} metalness={0.1} />
      </mesh>
      <Html center position={[0, 2.05, 0]} style={{ width: Math.min(300, typeof window !== 'undefined' ? window.innerWidth - 48 : 300) }}>
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 8,
            background: 'rgba(0,0,0,0.75)',
            color: '#e2c494',
            fontSize: 13,
            fontFamily: 'system-ui,sans-serif',
            lineHeight: 1.35,
          }}
        >
          3D modeller yükleniyor… <br />
          <span style={{ color: '#bbb', fontSize: 12 }}>
            Bekleme uzuyorsa: <code style={{ color: '#E2B064' }}>public/models/</code> altında{' '}
            <code>cave2.glb</code> ve <code>clay_pot.glb</code> olduğundan emin olun.
          </span>
        </div>
      </Html>
    </>
  );
}

function GlTfFailureHint() {
  return (
    <Html center position={[0, 1.55, 0]}>
      <div
        style={{
          padding: '12px 14px',
          borderRadius: 8,
          maxWidth: 300,
          background: 'rgba(60,28,28,0.92)',
          color: '#fbc4c4',
          fontFamily: 'system-ui,sans-serif',
          fontSize: 13,
        }}
      >
        Modeller yüklenemedi. Geliştirici Araçları → Ağ’da <code>cave2.glb</code> ve <code>clay_pot.glb</code> için
        404 var mı kontrol edin; dosyaları{' '}
        <code style={{ wordBreak: 'break-all' }}>public/models/</code> içine koyup sayfayı yenileyin.
      </div>
    </Html>
  );
}

/** Masaüstü sahne (GLB) — sabit scale yalnızca clay_pot’a uygunken pot_new vb. görünmez kalıyor; bbox ile normalize. */
function PotteryWorkshopDesktop({ potUrl }: { potUrl: string }) {
  const potRef = useRef<THREE.Group>(null);

  const pot = useGLTF(potUrl);

  const displayScene = useMemo(() => {
    const profile = potLayoutVariant(potUrl);
    const lift = profile === 'modify' ? POT_DESKTOP_FLOOR_LIFT_UNITS_MODIFY : POT_DESKTOP_FLOOR_LIFT_UNITS_SHOWCASE;
    const clone = pot.scene.clone(true);
    clone.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
    });
    clone.updateMatrixWorld(true);
    const box0 = bboxForPotGrounding(clone);
    const size = box0.getSize(new THREE.Vector3());
    const extent = Math.max(size.x, size.y, size.z, AR_POT_MIN_BBOX_EXTENT);
    clone.scale.multiplyScalar(DESKTOP_POT_TARGET_EXTENT_UNITS / extent);
    clone.updateMatrixWorld(true);
    const groundedBox = bboxForPotGrounding(clone);
    clone.position.y -= groundedBox.min.y;
    clone.position.y += lift;
    return clone;
  }, [pot.scene, potUrl]);

  useFrame(() => {
    if (potRef.current) potRef.current.rotation.y += 0.012;
  });

  const profile = potLayoutVariant(potUrl);
  const clearance = profile === 'modify' ? DESKTOP_CLEAR_ABOVE_MODIFY : DESKTOP_CLEAR_ABOVE_SHOWCASE;
  const potBaseY = WORKSHOP_TABLE_TOP_Y + clearance;

  return (
    <group position={[-0.5, 0, 2]}>
      <mesh position={[0, WORKSHOP_TABLE_CENTER_Y, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[0.7, 0.8, WORKSHOP_TABLE_HEIGHT_UNITS, 24]} />
        <meshStandardMaterial color="#3d2b1f" roughness={0.8} />
      </mesh>

      <primitive ref={potRef} object={displayScene} position={[0, potBaseY, 0]} />
    </group>
  );
}

function CaveDesktop() {
  const { scene } = useGLTF('/models/cave2.glb');

  useEffect(() => {
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const mats = Array.isArray(object.material) ? object.material : [object.material];
      for (const mat of mats) {
        mat.side = THREE.DoubleSide;
        if ('color' in mat && mat.color) mat.color.set('#D2B48C');
      }
      object.castShadow = true;
      object.receiveShadow = true;
    });
  }, [scene]);

  return (
    <Center top>
      <primitive object={scene} scale={0.5} />
    </Center>
  );
}

function DesktopSceneGlTFBundle({ potUrl }: { potUrl: string }) {
  return (
    <>
      <ambientLight intensity={0.52} />
      <pointLight position={[-0.5, 4, 2]} intensity={10} color="#ffaa00" />
      <spotLight position={[0, 5, 4]} intensity={25} angle={0.4} penumbra={1} castShadow />

      <Sparkles count={40} scale={5.5} size={1.55} color="#e2b064" speed={0.3} />

      <GlTFErrorBoundary
        fallback={
          <>
            <SuspenseBackdrop />
            <GlTfFailureHint />
          </>
        }
      >
        <PotteryWorkshopDesktop potUrl={potUrl} />
        <CaveDesktop />
        <Environment preset="night" resolution={96} environmentIntensity={0.78} />
      </GlTFErrorBoundary>
    </>
  );
}

function ARPotOnTable({ potUrl }: { potUrl: string }) {
  const { scene } = useGLTF(potUrl);
  const anchorRef = useRef<THREE.Group>(null);
  const hitM = useRef(new THREE.Matrix4());
  const tmpScale = useRef(new THREE.Vector3());

  const cloneScene = useMemo(() => {
    const profile = potLayoutVariant(potUrl);
    const lift = profile === 'modify' ? POT_AR_FLOOR_LIFT_UNITS_MODIFY : POT_AR_FLOOR_LIFT_UNITS_SHOWCASE;
    const clone = scene.clone(true);
    clone.updateMatrixWorld(true);
    const box0 = bboxForPotGrounding(clone);
    const size = box0.getSize(new THREE.Vector3());
    const extent = Math.max(size.x, size.y, size.z, AR_POT_MIN_BBOX_EXTENT);
    clone.scale.multiplyScalar(AR_POT_TARGET_MAX_EXTENT_M / extent);
    clone.updateMatrixWorld(true);
    const boxAfterScale = bboxForPotGrounding(clone);
    const size1 = boxAfterScale.getSize(new THREE.Vector3());
    const maxDim = Math.max(size1.x, size1.y, size1.z, 1e-6);
    if (maxDim > AR_POT_HARD_MAX_EXTENT_M) {
      clone.scale.multiplyScalar(AR_POT_HARD_MAX_EXTENT_M / maxDim);
      clone.updateMatrixWorld(true);
    }
    const groundedBox = bboxForPotGrounding(clone);
    clone.position.y -= groundedBox.min.y;
    clone.position.y += lift;
    return clone;
  }, [scene, potUrl]);

  useXRHitTest(
    (results, getWorldMatrix) => {
      const g = anchorRef.current;
      if (!g || results.length === 0) return;

      let picked: XRHitTestResult | undefined;
      for (const r of results) {
        picked = r;
        break;
      }
      if (!picked || !getWorldMatrix(hitM.current, picked)) return;

      hitM.current.decompose(g.position, g.quaternion, tmpScale.current);
      g.scale.set(1, 1, 1);
      g.visible = true;
    },
    'viewer',
    ['plane', 'mesh'],
  );

  return (
    <group ref={anchorRef} visible={false}>
      <primitive object={cloneScene} />
    </group>
  );
}

/** Android / Chrome vb. tarayıcılar – Safari (iPhone) bu yolu atlamaalı */
function ArWebXrLauncher({ xrStore }: { xrStore: XrViewerStore }) {
  const supported = useXRSessionModeSupported('immersive-ar', (e) => console.warn('[xr]', e));
  const activeSession = useXrLiveSession(xrStore);
  const [err, setErr] = useState<string | null>(null);

  const busy = typeof supported === 'undefined';

  return (
    <>
      <button
        type="button"
        disabled={supported === false}
        aria-busy={busy}
        onClick={() => {
          setErr(null);
          void (async () => {
            try {
              if (activeSession) activeSession.end();
              else await xrStore.enterAR();
            } catch (e: unknown) {
              const msg = e instanceof Error ? e.message : String(e);
              setErr(msg || 'AR oturumu açılamadı');
              console.warn(e);
            }
          })();
        }}
        style={{
          position: 'absolute',
          right: 24,
          bottom: 24,
          zIndex: 10,
          padding: '12px 20px',
          borderRadius: 10,
          border: 'none',
          opacity: supported === false ? 0.55 : 1,
          background: supported === false ? '#555' : 'linear-gradient(165deg, #c9a45c, #9a7328)',
          color: supported === false ? '#ccc' : '#141008',
          fontWeight: 700,
          cursor: supported === false ? 'not-allowed' : 'pointer',
          boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
          fontFamily: 'system-ui, sans-serif',
          letterSpacing: 0.02,
          pointerEvents: 'auto',
        }}
      >
        {busy
          ? 'AR kontrol…'
          : supported === false
            ? 'AR bu tarayıcıda yok'
            : activeSession
              ? "AR'i kapat"
              : "AR'da dene · çömlek"}
      </button>
      {(supported === false || err) && (
        <div
          style={{
            position: 'absolute',
            right: 24,
            bottom: 86,
            zIndex: 10,
            maxWidth: minScreenW(),
            padding: '8px 10px',
            borderRadius: 8,
            fontSize: 12,
            lineHeight: 1.35,
            color: '#e8dfd0',
            background: err ? 'rgba(80,32,32,0.95)' : 'rgba(35,35,42,0.92)',
            fontFamily: 'system-ui,sans-serif',
          }}
        >
          {err ? (
            <strong>{err}</strong>
          ) : (
            <>
              <strong>WebXR AR</strong> için uyumlu Android + genelde Chrome; bağlantının{' '}
              <strong>https://</strong> olması gerekir. Tam deney için bilgisayar üzerinden tünel (cloudflared) kullanın.
            </>
          )}
        </div>
      )}
    </>
  );
}

/** iPhone / iPad: Apple Quick Look (model-viewer). WebXR yoktur. */
function IosQuickLookArLauncher({
  potUrl,
  potIosUsdz,
}: {
  potUrl: string;
  potIosUsdz: string;
}) {
  const [panel, setPanel] = useState(false);
  const mvReady = useLazyModelViewer();

  useEffect(() => {
    if (!panel) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [panel]);

  const buttonStyle = {
    position: 'absolute' as const,
    right: 24,
    bottom: 24,
    zIndex: 120,
    padding: '12px 20px',
    borderRadius: 10,
    border: 'none',
    background: 'linear-gradient(165deg, #c9a45c, #9a7328)',
    color: '#141008',
    fontWeight: 700 as const,
    cursor: 'pointer' as const,
    boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
    fontFamily: 'system-ui, sans-serif',
    letterSpacing: 0.02,
    pointerEvents: 'auto' as const,
  };

  return (
    <>
      <button type="button" onClick={() => setPanel(true)} style={buttonStyle}>
        Masanda gör · iPhone AR
      </button>

      {panel ? (
        <div
          role="dialog"
          aria-modal
          aria-label="Çömlek AR ön izleme"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 200,
            background: 'rgba(6, 5, 4, 0.97)',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div
            style={{
              flex: 'none',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '10px 12px',
              borderBottom: '1px solid rgba(226,176,100,0.25)',
              color: '#e2c494',
              fontFamily: 'system-ui, sans-serif',
            }}
          >
            <strong>Quick Look · çömlek</strong>
            <button
              type="button"
              onClick={() => setPanel(false)}
              style={{
                padding: '8px 14px',
                borderRadius: 8,
                border: 'none',
                background: 'rgba(226,176,100,0.2)',
                color: '#e2c494',
                fontWeight: 600,
              }}
            >
              Kapat
            </button>
          </div>

          {!mvReady ? (
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#e2c494',
                fontFamily: 'system-ui, sans-serif',
                fontSize: 14,
              }}
            >
              AR ön izleme yükleniyor…
            </div>
          ) : (
            <model-viewer
              style={{ flex: 1, width: '100%', minHeight: 260, background: '#1a1510' }}
              src={absolutePublicAssetUrl(potUrl)}
              ios-src={absolutePublicAssetUrl(potIosUsdz)}
              scale={iosModelViewerScaleAttr()}
              alt="Ürün ön izleme"
              camera-controls
              touch-action="none"
              ar
              ar-modes="quick-look webxr scene-viewer"
              ar-scale="auto"
              ar-placement="floor"
              interaction-prompt="auto"
              shadow-intensity={1}
              exposure={1}
              tone-mapping="neutral"
              environment-image="neutral"
            />
          )}

          <p
            style={{
              margin: 0,
              padding: '10px 12px',
              fontSize: 12,
              lineHeight: 1.45,
              color: 'rgba(255,245,228,0.85)',
              fontFamily: 'system-ui, sans-serif',
            }}
          >
            Model yüklendiyse üç boyutlu görüntünün üzerindeki <strong>küçük AR kutusu</strong>na dokun. Çok büyük
            gelirse <code style={{ color: '#E2B064' }}>clay_pot_small.usdz</code> veya{' '}
            <code style={{ color: '#E2B064' }}>VITE_IOS_MV_SCALE</code> (örn. <code>0.05</code>) kullanın; USDZ yolu:{' '}
            <code style={{ color: '#E2B064' }}>VITE_IOS_POT_USDZ</code>.
          </p>
        </div>
      ) : null}
    </>
  );
}

function UnifiedArLauncher({
  potUrl,
  potIosUsdz,
  xrStore,
}: {
  potUrl: string
  potIosUsdz: string
  xrStore: XrViewerStore
}) {
  return isIosLikeTouchDevice() ? (
    <IosQuickLookArLauncher potUrl={potUrl} potIosUsdz={potIosUsdz} />
  ) : (
    <ArWebXrLauncher xrStore={xrStore} />
  );
}

function minScreenW() {
  if (typeof window === 'undefined') return 280;
  return Math.min(320, window.innerWidth - 40);
}

const canvasGlOpts = {
  xrCompatible: true,
  antialias: true,
  preserveDrawingBuffer: false,
  powerPreference: 'high-performance',
} as THREE.WebGLRendererParameters;

/** 3D “Hikayeyi dinle” modunda — `public/ses/` (`import.meta.env.BASE_URL` ile kök uyumu). */
const AR_STORY_LANGUAGES = [
  { code: 'tr' as const, label: 'Türkçe', filename: 'orijinal.wav' },
  { code: 'en' as const, label: 'English', filename: 'english.wav' },
  { code: 'de' as const, label: 'Deutsch', filename: 'german.wav' },
  { code: 'ja' as const, label: '日本語', filename: 'japanese.wav' },
  { code: 'ko' as const, label: '한국어', filename: 'korean.wav' },
] as const;

type StoredSellerProduct = {
  glbUrl?: string | null;
  usdzUrl?: string | null;
} | null;

function readStoredSellerProduct(id: string | undefined): StoredSellerProduct {
  try {
    const params = new URLSearchParams(window.location.search)
    const dataParam = params.get('data')
    if (dataParam) {
      const parsed = JSON.parse(decodeURIComponent(dataParam)) as StoredSellerProduct & { id?: string }
      const keyId = parsed?.id ?? id ?? ''
      try {
        localStorage.setItem(`product_${keyId}`, JSON.stringify(parsed))
      } catch {
        /* storage full or private mode — URL data still drives this session */
      }
      return parsed as StoredSellerProduct
    }

    return JSON.parse(localStorage.getItem(`product_${id ?? ''}`) || 'null') as StoredSellerProduct
  } catch {
    return null;
  }
}

export default function ARViewer() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  /** Yalnızca ürün detayından “Hikayesini dinle (3D)” ile açılış (?hikaye=1). */
  const storyListenMode = searchParams.get('hikaye') === '1';
  const [storyLang, setStoryLang] = useState<string>('');
  const storyAudioRef = useRef<HTMLAudioElement | null>(null);

  const xrStoreRef = useRef<XrViewerStore | null>(null)
  if (xrStoreRef.current === null) {
    xrStoreRef.current = createXRStore({
      bounded: false,
      handTracking: false,
      /** Tarayıcı “Enter XR / offer session” üst bildirimi — yalnızca bu sayfadaki düğmemiz kullanılacak */
      offerSession: false,
      emulate: false,
      enterGrantedSession: false,
    })
  }
  const xrStore = xrStoreRef.current

  useEffect(() => {
    const store = xrStoreRef.current!
    return () => {
      void store.getState().session?.end()
      store.destroy()
      xrStoreRef.current = null
    }
  }, [])

  /** 3D’den çıkınca ürün sayfasının tam yeniden oluşması için işaret (geri / Link aynı sekmede). */
  useEffect(() => {
    return () => {
      try {
        sessionStorage.setItem('perinova:afterAr', '1')
      } catch {
        /* depolama yoksa atla */
      }
    }
  }, [])

  const product = readStoredSellerProduct(id);
  const envIosUsdzRaw = import.meta.env.VITE_IOS_POT_USDZ;
  const envIosUsdzFallback =
    typeof envIosUsdzRaw === 'string' && envIosUsdzRaw.trim() !== ''
      ? envIosUsdzRaw.trim()
      : '/models/clay_pot_small.usdz';

  const potUrl = product?.glbUrl?.trim() || '/models/clay_pot.glb';
  const potIosUsdz =
    typeof product?.usdzUrl === 'string' && product.usdzUrl.trim() !== ''
      ? product.usdzUrl.trim()
      : envIosUsdzFallback;

  useEffect(() => {
    void useGLTF.preload(potUrl);
  }, [potUrl]);

  useEffect(() => {
    if (!storyListenMode) return;
    const audio = storyAudioRef.current;
    if (!audio) return;
    const lang = AR_STORY_LANGUAGES.find((l) => l.code === storyLang);
    if (!lang) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      return;
    }
    const prefix = String(import.meta.env.BASE_URL ?? '/').replace(/\/?$/, '/');
    audio.src = `${prefix}ses/${lang.filename}`;
    void audio.play().catch(() => {});
  }, [storyLang, storyListenMode]);

  useEffect(() => {
    return () => {
      const a = storyAudioRef.current;
      if (!a) return;
      a.pause();
      a.removeAttribute('src');
      a.load();
    };
  }, []);

  const onStoryLangChange = (ev: ChangeEvent<HTMLSelectElement>) => {
    setStoryLang(ev.target.value);
  };

  return (
    <div
      style={{
        width: '100%',
        height: '100vh',
        minHeight: '100vh',
        overflow: 'hidden',
        background: '#050505',
        position: 'relative',
      }}
    >
      {storyListenMode ? (
        <>
          <audio ref={storyAudioRef} preload="auto" />

          <div className="ar-lang-panel">
            <label htmlFor="ar-story-lang-select" className="ar-lang-label">
              Dil
            </label>
            <select
              id="ar-story-lang-select"
              className="ar-lang-select"
              value={storyLang}
              aria-label="Hikaye dili seçin"
              onChange={onStoryLangChange}
            >
              <option value="">Dil seçin…</option>
              {AR_STORY_LANGUAGES.map((o) => (
                <option key={o.code} value={o.code}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        </>
      ) : null}

      <Canvas
        shadows
        gl={canvasGlOpts}
        dpr={[1, 1.3]}
        performance={{ min: 0.5, max: 1, debounce: 280 }}
        style={{ touchAction: 'none', width: '100%', height: '100%', display: 'block' }}
      >
        <XR store={xrStore}>
          <PerspectiveCamera makeDefault fov={60} position={[0, 1.8, 4.5]} />
          <color attach="background" args={['#100d0b']} />

          {/* Kamera burada hep var; yüklemede bile siyah blok kalmaması için temel aydınlatma */}
          <ambientLight intensity={0.42} />

          <OrbitControls enableDamping enablePan enableZoom target={[-0.5, 1.05, 2]} makeDefault />
          <Suspense fallback={<SuspenseBackdrop />}>
            <DesktopSceneGlTFBundle potUrl={potUrl} />
          </Suspense>

          <Suspense fallback={null}>
            <IfInSessionMode allow="immersive-ar">
              <ambientLight intensity={0.75} />
              <directionalLight position={[1, 6, 2]} intensity={1.85} />
              <GlTFErrorBoundary fallback={null}>
                <ARPotOnTable potUrl={potUrl} />
              </GlTFErrorBoundary>
              <XRDomOverlay
                style={{
                  position: 'absolute',
                  inset: 'auto 0 0 0',
                  padding: '12px 14px',
                  background: 'linear-gradient(transparent, rgba(0,0,0,.45))',
                  color: '#f5ebd7',
                  fontFamily: 'system-ui, sans-serif',
                  fontSize: 13,
                  textAlign: 'center',
                  pointerEvents: 'none',
                }}
              >
                Telefonu düz yüzeye tutun — çömlek algılanan masaya göre konumlansın.
              </XRDomOverlay>
            </IfInSessionMode>
          </Suspense>
        </XR>
      </Canvas>

      <UnifiedArLauncher potUrl={potUrl} potIosUsdz={potIosUsdz} xrStore={xrStore} />

      <div style={{ position: 'absolute', top: 40, left: 40, color: '#E2B064', pointerEvents: 'none', maxWidth: 320 }}>
        <h1 style={{ margin: 0, textShadow: '2px 2px 10px #000' }}>PERINOVA</h1>
        <p style={{ color: 'white', opacity: 0.8 }}>Virtual Atelier</p>
        <p style={{ marginTop: 12, pointerEvents: 'auto' }}>
          <a
            href="/ar.html"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              color: '#e8c878',
              fontWeight: 600,
              fontSize: 13,
              textDecoration: 'underline',
              textUnderlineOffset: 4,
            }}
          >
            Ortamda dene · Quick Look (ayrı sayfa)
          </a>
        </p>
        <p style={{ marginTop: 6, fontSize: 11, lineHeight: 1.45, color: '#9a9a9a' }}>
          iPhone: <code style={{ color: '#c9a45c' }}>/ar.html</code> + Safari; <code>clay_pot_small.usdz</code> klasöründe olmalı.
        </p>
      </div>
    </div>
  );
}
