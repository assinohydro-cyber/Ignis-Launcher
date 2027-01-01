import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Monitor, RotateCw, Smartphone } from 'lucide-react';

const PREVIEW_MODE_KEY = 'ignis-preview-mode-v1';
const CAR_WIDTH = 1280;
const CAR_HEIGHT = 720;

type PreviewMode = 'car' | 'responsive';

function isAndroidHeadUnit(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    Boolean((window as { IgnisNativeBridge?: unknown }).IgnisNativeBridge) ||
    window.location.hostname === 'appassets.androidplatform.net' ||
    window.location.protocol === 'file:'
  );
}

function isInsideCarViewFrame(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('carview') === '1';
  } catch {
    return false;
  }
}

function getInitialMode(): PreviewMode {
  if (typeof window === 'undefined') return 'responsive';
  try {
    const saved = window.localStorage.getItem(PREVIEW_MODE_KEY);
    if (saved === 'car' || saved === 'responsive') {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return window.innerWidth < 1180 ? 'car' : 'responsive';
}

function buildCarViewUrl(): string {
  if (typeof window === 'undefined') return '/?carview=1';
  const url = new URL(window.location.href);
  url.searchParams.set('carview', '1');
  return url.toString();
}

interface CarScreenPreviewProps {
  children: React.ReactNode;
}

export const CarScreenPreview: React.FC<CarScreenPreviewProps> = ({ children }) => {
  const bypass = useMemo(() => isAndroidHeadUnit() || isInsideCarViewFrame(), []);
  const [mode, setMode] = useState<PreviewMode>(() => (bypass ? 'responsive' : getInitialMode()));
  const [frameKey, setFrameKey] = useState(0);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.5);

  const carViewUrl = useMemo(() => buildCarViewUrl(), []);

  useEffect(() => {
    if (bypass) return;
    try {
      window.localStorage.setItem(PREVIEW_MODE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
  }, [bypass, mode]);

  useEffect(() => {
    if (bypass || mode !== 'car') return;
    const el = stageRef.current;
    if (!el) return;

    const updateScale = () => {
      const availW = Math.max(120, el.clientWidth - 20);
      const availH = Math.max(120, el.clientHeight - 20);
      const next = Math.min(availW / CAR_WIDTH, availH / CAR_HEIGHT, 1);
      setScale(Number.isFinite(next) && next > 0 ? next : 0.35);
    };

    updateScale();
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);
    window.addEventListener('resize', updateScale);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateScale);
    };
  }, [bypass, mode]);

  if (bypass) {
    return <>{children}</>;
  }

  const zoomPercent = Math.round(scale * 100);
  const scaledW = Math.round(CAR_WIDTH * scale);
  const scaledH = Math.round(CAR_HEIGHT * scale);

  return (
    <div className="w-full h-full flex flex-col bg-[#08090c] text-white overflow-hidden">
      {/* Compact browser-only preview switcher (never shown on the car head unit) */}
      <div className="h-[36px] shrink-0 px-2.5 bg-[#0e1015] border-b border-white/[0.08] flex items-center justify-between gap-2 select-none">
        <div className="flex items-center gap-1.5 min-w-0">
          <div className="inline-flex items-center rounded-md bg-white/[0.05] p-0.5 border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setMode('car')}
              className={`flex items-center gap-1.5 px-2 py-1 rounded-[4px] text-[11px] font-medium transition-colors cursor-pointer ${
                mode === 'car'
                  ? 'bg-[#ff7a1f] text-white shadow-sm'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              <Monitor className="w-3 h-3" />
              <span>Car Screen</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('responsive')}
              className={`flex items-center gap-1.5 px-2 py-1 rounded-[4px] text-[11px] font-medium transition-colors cursor-pointer ${
                mode === 'responsive'
                  ? 'bg-white/[0.16] text-white'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              <Smartphone className="w-3 h-3" />
              <span>Responsive</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {mode === 'car' && (
            <>
              <span className="text-[11px] font-mono tabular-nums text-white/55">
                {CAR_WIDTH}×{CAR_HEIGHT} · {zoomPercent}%
              </span>
              <button
                type="button"
                onClick={() => setFrameKey((k) => k + 1)}
                title="Reload car screen preview"
                aria-label="Reload car screen preview"
                className="w-6 h-6 rounded flex items-center justify-center text-white/60 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <RotateCw className="w-3 h-3" />
              </button>
            </>
          )}
        </div>
      </div>

      {mode === 'car' ? (
        <div
          ref={stageRef}
          className="flex-1 min-h-0 w-full flex flex-col items-center justify-center p-2.5 overflow-hidden bg-[radial-gradient(circle_at_center,rgba(255,122,31,0.06)_0%,rgba(8,9,12,1)_68%)]"
        >
          <div
            className="relative rounded-[10px] ring-1 ring-white/[0.16] shadow-[0_20px_50px_rgba(0,0,0,0.75)] overflow-hidden bg-black shrink-0"
            style={{ width: scaledW, height: scaledH }}
          >
            <iframe
              key={frameKey}
              src={carViewUrl}
              title="Ignis Car Screen 1280x720 Preview"
              width={CAR_WIDTH}
              height={CAR_HEIGHT}
              allow="geolocation; autoplay; fullscreen"
              className="block border-0 bg-black"
              style={{
                width: CAR_WIDTH,
                height: CAR_HEIGHT,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
              }}
            />
          </div>
          <div className="mt-2 text-[10px] tracking-[0.08em] uppercase text-white/35 select-none">
            Actual Head-Unit Viewport · Hidden on Android Car Screen
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 w-full relative overflow-hidden">{children}</div>
      )}
    </div>
  );
};
