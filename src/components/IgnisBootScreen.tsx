import React, { useEffect, useRef, useState } from 'react';

export const BOOT_IMAGE_SRC = './assets/aistudio/1798618970872_b09cfb84.jpg';
const IMAGE_ASPECT = 16 / 9;

interface IgnisBootScreenProps {
  onComplete: () => void;
  onUserInteract?: () => void;
  subtitle?: string | null;
  durationMs?: number;
  reducedFx?: boolean;
}

interface TrailPoint {
  x: number;
  y: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  depth: number; // 0 = sharp far/mid focus, 1 = soft large foreground bokeh
  kind: 'ember' | 'streak' | 'bokeh' | 'haze';
  palette: 'fire' | 'blue';
  flickerFreq: number;
  flickerFreq2: number;
  flickerPhase: number;
  swayAmp: number;
  swayFreq: number;
  turbulencePhase: number;
  spinAngle: number;
  spinSpeed: number;
  stretch: number;
  trail: TrailPoint[];
  popDone: boolean;
}

interface ImageRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function getContainedRect(viewW: number, viewH: number, aspect: number): ImageRect {
  const viewAspect = viewW / Math.max(1, viewH);
  if (viewAspect > aspect) {
    const h = viewH;
    const w = h * aspect;
    return { x: (viewW - w) * 0.5, y: 0, w, h };
  }
  const w = viewW;
  const h = w / aspect;
  return { x: 0, y: (viewH - h) * 0.5, w, h };
}

function pickFireSpawn(rect: ImageRect): { x: number; y: number; sideBias: number } {
  // Exact flame tongues mapped to 1798618970872_b09cfb84.jpg
  const r = Math.random();
  let u: number;
  let v: number;
  let sideBias = 0;
  if (r < 0.36) {
    // Left roaring flame pillar wrapping 'I' and 'G'
    u = 0.24 + Math.random() * 0.13;
    v = 0.31 + Math.random() * 0.27;
    sideBias = -0.7;
  } else if (r < 0.72) {
    // Right roaring flame pillar wrapping 'I' and 'S'
    u = 0.63 + Math.random() * 0.14;
    v = 0.31 + Math.random() * 0.27;
    sideBias = 0.7;
  } else {
    // Flames licking along center 'G N I' letterforms
    u = 0.34 + Math.random() * 0.32;
    v = 0.37 + Math.random() * 0.2;
    sideBias = (u - 0.5) * 1.4;
  }
  return {
    x: rect.x + u * rect.w,
    y: rect.y + v * rect.h,
    sideBias,
  };
}

function pickBlueArcSpawn(rect: ImageRect): { x: number; y: number; nx: number; ny: number } {
  // Upper cyan plasma tachometer arc crowning IGNIS
  const cx = rect.x + 0.5 * rect.w;
  const cy = rect.y + 0.425 * rect.h;
  const rx = 0.1 * rect.w;
  const ry = 0.175 * rect.h;
  const angle = (-158 + Math.random() * 136) * (Math.PI / 180);
  const jitter = (Math.random() - 0.5) * 0.022 * rect.w;
  const nx = Math.cos(angle);
  const ny = Math.sin(angle);
  return {
    x: cx + nx * rx + jitter * 0.45,
    y: cy + ny * ry + jitter * 0.35,
    nx,
    ny,
  };
}

// Physically inspired blackbody color ramp (white-hot -> molten gold -> copper -> deep cherry ember)
function fireRgb(temp: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, temp));
  if (t > 0.82) {
    const k = (t - 0.82) / 0.18;
    return [255, Math.round(228 + k * 25), Math.round(150 + k * 82)];
  }
  if (t > 0.55) {
    const k = (t - 0.55) / 0.27;
    return [255, Math.round(145 + k * 83), Math.round(38 + k * 112)];
  }
  if (t > 0.25) {
    const k = (t - 0.25) / 0.3;
    return [Math.round(198 + k * 57), Math.round(52 + k * 93), Math.round(6 + k * 32)];
  }
  const k = t / 0.25;
  return [Math.round(78 + k * 120), Math.round(10 + k * 42), Math.round(k * 6)];
}

function blueRgb(temp: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, temp));
  if (t > 0.8) {
    const k = (t - 0.8) / 0.2;
    return [Math.round(190 + k * 65), Math.round(238 + k * 17), 255];
  }
  if (t > 0.45) {
    const k = (t - 0.45) / 0.35;
    return [Math.round(48 + k * 142), Math.round(170 + k * 68), 255];
  }
  const k = t / 0.45;
  return [Math.round(8 + k * 40), Math.round(62 + k * 108), Math.round(145 + k * 110)];
}

function rgba(rgb: [number, number, number], a: number): string {
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}

export const IgnisBootScreen: React.FC<IgnisBootScreenProps> = ({
  onComplete,
  onUserInteract,
  subtitle = null,
  durationMs = 5200,
  reducedFx = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const completedRef = useRef(false);
  const [fading, setFading] = useState(false);
  const [progress, setProgress] = useState(0);

  const finishBoot = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    setFading(true);
    window.setTimeout(() => {
      onComplete();
    }, 620);
  };

  useEffect(() => {
    const start = performance.now();
    const fadeStart = Math.max(1200, durationMs - 650);

    const progressTimer = window.setInterval(() => {
      const elapsed = performance.now() - start;
      setProgress(Math.min(1, elapsed / durationMs));
      if (elapsed >= fadeStart && !completedRef.current) {
        completedRef.current = true;
        setFading(true);
      }
      if (elapsed >= durationMs) {
        window.clearInterval(progressTimer);
        onComplete();
      }
    }, 50);

    return () => {
      window.clearInterval(progressTimer);
    };
  }, [durationMs, onComplete]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let dpr = Math.min(window.devicePixelRatio || 1, reducedFx ? 1 : 2);
    let viewW = window.innerWidth;
    let viewH = window.innerHeight;
    let rect = getContainedRect(viewW, viewH, IMAGE_ASPECT);

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, reducedFx ? 1 : 2);
      viewW = Math.max(1, window.innerWidth);
      viewH = Math.max(1, window.innerHeight);
      canvas.width = Math.floor(viewW * dpr);
      canvas.height = Math.floor(viewH * dpr);
      canvas.style.width = `${viewW}px`;
      canvas.style.height = `${viewH}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      rect = getContainedRect(viewW, viewH, IMAGE_ASPECT);
    };
    resize();
    window.addEventListener('resize', resize);

    const maxSparks = reducedFx ? 28 : 48;
    const sparks: Spark[] = [];

    const spawnSpark = () => {
      if (sparks.length >= maxSparks) return;
      const palette: 'fire' | 'blue' = Math.random() < 0.16 ? 'blue' : 'fire';
      const roll = Math.random();
      const kind: Spark['kind'] =
        roll < 0.16
          ? 'streak'
          : roll < 0.86
          ? 'ember'
          : 'bokeh';

      const scale = Math.max(0.7, rect.w / 1200);
      const depth = kind === 'bokeh' ? 0.72 + Math.random() * 0.28 : Math.random() * 0.5;

      // Ultra slow-motion buoyant drift speeds (px/sec)
      let x = 0;
      let y = 0;
      let vx = 0;
      let vy = 0;

      if (palette === 'blue') {
        const pt = pickBlueArcSpawn(rect);
        x = pt.x;
        y = pt.y;
        const speed = (kind === 'streak' ? 14 + Math.random() * 14 : 7 + Math.random() * 11) * scale;
        vx = (pt.nx * 0.55 + (Math.random() - 0.5) * 0.45) * speed;
        vy = (pt.ny * 0.65 - 0.35) * speed;
      } else {
        const pt = pickFireSpawn(rect);
        x = pt.x;
        y = pt.y;
        const speedY =
          kind === 'streak'
            ? (16 + Math.random() * 16) * scale
            : kind === 'bokeh'
            ? (9 + Math.random() * 12) * scale
            : (8 + Math.random() * 14) * scale;
        vx = (pt.sideBias * 7 + (Math.random() - 0.5) * 14) * scale;
        vy = -speedY;
      }

      const maxLife =
        kind === 'bokeh'
          ? 6.0 + Math.random() * 3.5
          : kind === 'streak'
          ? 3.8 + Math.random() * 2.4
          : 4.8 + Math.random() * 4.2;

      const size =
        kind === 'bokeh'
          ? (2.2 + Math.random() * 2.2) * scale
          : kind === 'streak'
          ? (0.75 + Math.random() * 0.65) * scale
          : (0.8 + Math.random() * 1.1) * scale;

      sparks.push({
        x,
        y,
        vx,
        vy,
        life: 0,
        maxLife,
        size,
        depth,
        kind,
        palette,
        flickerFreq: 1.4 + Math.random() * 2.8, // calm slow breathing glow
        flickerFreq2: 3.1 + Math.random() * 4.2,
        flickerPhase: Math.random() * Math.PI * 2,
        swayAmp: (5 + Math.random() * 9) * scale,
        swayFreq: 0.22 + Math.random() * 0.34, // very slow curling air draft
        turbulencePhase: Math.random() * Math.PI * 2,
        spinAngle: Math.random() * Math.PI * 2,
        spinSpeed: (Math.random() - 0.5) * 0.65,
        stretch: 1.15 + Math.random() * 0.85,
        trail: [{ x, y }],
        popDone: true,
      });
    };

    let elapsed = 0;
    let spawnAccumulator = 0;

    const stepPhysics = (dt: number) => {
      elapsed += dt;

      // Sparse, calm emission so only a handful of authentic embers float at once
      const emitRate = reducedFx ? 3.8 : 6.5;
      spawnAccumulator += dt * emitRate;
      while (spawnAccumulator >= 1) {
        spawnSpark();
        spawnAccumulator -= 1;
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const p = sparks[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          sparks.splice(i, 1);
          continue;
        }

        // Smooth ultra-slow curling thermal drift
        const swirlX =
          Math.sin(elapsed * p.swayFreq + p.turbulencePhase + p.y * 0.006) * p.swayAmp +
          Math.cos(elapsed * 0.18 + p.x * 0.004) * 5;
        const swirlY = Math.sin(elapsed * 0.24 + p.x * 0.005 + p.flickerPhase) * 2.2;

        p.vx += swirlX * dt * 0.32;
        p.vy += (swirlY - 3.6) * dt;

        // Gentle damping keeping velocity serene and weightless
        const drag = Math.pow(0.92, dt);
        p.vx *= drag;
        p.vy *= drag;

        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.spinAngle += p.spinSpeed * dt;

        if (p.kind === 'streak') {
          p.trail.push({ x: p.x, y: p.y });
          if (p.trail.length > 9) {
            p.trail.shift();
          }
        }
      }
    };

    // Pre-warm physics silently so a few quiet slow embers are already rising on frame 0
    for (let s = 0; s < 220; s++) {
      stepPhysics(1 / 30);
    }

    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      stepPhysics(dt);

      // Clear transparent over the real photograph
      ctx.clearRect(0, 0, viewW, viewH);
      ctx.globalCompositeOperation = 'lighter';

      // Very delicate slow heat breath preserving the original fire photography
      const glowLeft = 0.048 + Math.sin(elapsed * 1.1) * 0.012 + Math.sin(elapsed * 2.3) * 0.006;
      const glowRight = 0.044 + Math.sin(elapsed * 0.95 + 1.4) * 0.012 + Math.sin(elapsed * 2.1) * 0.006;
      const glowArc = 0.04 + Math.sin(elapsed * 1.3 + 0.6) * 0.012;

      const drawHeatGlow = (u: number, v: number, radiusU: number, rgb: [number, number, number], alpha: number) => {
        const gx = rect.x + u * rect.w;
        const gy = rect.y + v * rect.h;
        const gr = radiusU * rect.w;
        const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
        g.addColorStop(0, rgba(rgb, alpha));
        g.addColorStop(0.5, rgba(rgb, alpha * 0.25));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(gx, gy, gr, 0, Math.PI * 2);
        ctx.fill();
      };

      drawHeatGlow(0.305, 0.47, 0.14, [255, 118, 22], glowLeft);
      drawHeatGlow(0.695, 0.47, 0.14, [255, 118, 22], glowRight);
      drawHeatGlow(0.5, 0.31, 0.11, [42, 178, 255], glowArc);

      // Render sparse slow-motion real embers
      for (let i = 0; i < sparks.length; i++) {
        const p = sparks[i];
        const t = p.life / p.maxLife;
        const fadeIn = Math.min(1, t / 0.16);
        const fadeOut = Math.pow(Math.max(0, 1 - t), 1.45);
        const env = fadeIn * fadeOut;

        // Subtle organic tumbling carbon flicker
        const flick =
          0.66 +
          0.22 * Math.sin(elapsed * p.flickerFreq + p.flickerPhase) +
          0.12 * Math.sin(elapsed * p.flickerFreq2 + p.flickerPhase * 1.7);

        const temp = Math.max(0, 0.94 - t * 0.88 + (flick - 0.78) * 0.2);
        const color = p.palette === 'blue' ? blueRgb(temp) : fireRgb(temp);
        const hotCore = p.palette === 'blue' ? blueRgb(Math.min(1, temp + 0.22)) : fireRgb(Math.min(1, temp + 0.22));
        const alpha = Math.min(0.92, env * flick);

        if (p.kind === 'bokeh') {
          // Restrained soft out-of-focus foreground ember
          const r = p.size * (1.05 - t * 0.12);
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
          g.addColorStop(0, rgba(hotCore, alpha * 0.24));
          g.addColorStop(0.55, rgba(color, alpha * 0.11));
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }

        if (p.kind === 'streak' && p.trail.length > 2) {
          // Hair-thin delicate ember motion trail
          const n = p.trail.length;
          ctx.lineCap = 'round';
          for (let j = 1; j < n; j++) {
            const frac = j / (n - 1);
            const a = p.trail[j - 1];
            const b = p.trail[j];
            ctx.strokeStyle = rgba(color, alpha * frac * frac * 0.42);
            ctx.lineWidth = Math.max(0.5, p.size * frac * 0.95);
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }

          const headR = p.size * 2.2;
          const hg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, headR);
          hg.addColorStop(0, rgba(hotCore, alpha * 0.92));
          hg.addColorStop(0.42, rgba(color, alpha * 0.3));
          hg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = hg;
          ctx.beginPath();
          ctx.arc(p.x, p.y, headR, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }

        // Tiny authentic tumbling wood-ember flake with restrained warm bloom
        const bloomR = p.size * 2.6;
        const eg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, bloomR);
        eg.addColorStop(0, rgba(color, alpha * 0.34));
        eg.addColorStop(0.5, rgba(color, alpha * 0.1));
        eg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = eg;
        ctx.beginPath();
        ctx.arc(p.x, p.y, bloomR, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.spinAngle);
        ctx.fillStyle = rgba(hotCore, alpha * 0.9);
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size * 0.62 * p.stretch, p.size * 0.36, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.globalCompositeOperation = 'source-over';
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(rafId);
    };
  }, [reducedFx]);

  return (
    <div
      role="status"
      aria-live="polite"
      onClick={() => {
        onUserInteract?.();
        finishBoot();
      }}
      className={`fixed inset-0 z-50 bg-[#000000] flex items-center justify-center overflow-hidden cursor-pointer select-none transition-opacity duration-600 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Official Ignis Boot Photograph with slow cinematic push-in */}
      <img
        src={BOOT_IMAGE_SRC}
        alt="Ignis Engine Start"
        referrerPolicy="no-referrer"
        className="ignis-boot-photo w-full h-full object-contain pointer-events-none"
      />

      {/* Slow-motion cinema fire sparks, bokeh embers & curved plasma trails */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="fixed inset-0 w-full h-full pointer-events-none"
      />

      {/* Subtle bottom loading bar + quiet optional audio/skip note */}
      <div className="fixed bottom-6 inset-x-0 flex flex-col items-center gap-2.5 px-6 pointer-events-none">
        {subtitle && (
          <div className="text-[11px] font-medium tracking-[0.14em] uppercase text-white/55 truncate max-w-[85vw]">
            {subtitle}
          </div>
        )}
        <div className="relative w-full max-w-[280px] h-[2px] rounded-full bg-white/[0.1] overflow-hidden">
          <div
            className="h-full rounded-full transition-[width] duration-75"
            style={{
              width: `${Math.round(progress * 100)}%`,
              background:
                'linear-gradient(90deg, #ff7a18 0%, #ffd56b 48%, #5fd3ff 100%)',
              boxShadow: '0 0 10px rgba(255, 165, 65, 0.7)',
            }}
          />
        </div>
        <div className="text-[10px] tracking-[0.18em] uppercase text-white/30">
          Tap to skip
        </div>
      </div>
    </div>
  );
};
