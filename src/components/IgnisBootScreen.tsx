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
  kind: 'ember' | 'streak' | 'bokeh' | 'crackle';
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
  jagSeed: number;
  trail: TrailPoint[];
}

interface CracklePop {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  radius: number;
  palette: 'fire' | 'blue';
  rays: Array<{ ang: number; len: number; bend: number }>;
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
    u = 0.24 + Math.random() * 0.13;
    v = 0.31 + Math.random() * 0.27;
    sideBias = -0.7;
  } else if (r < 0.72) {
    u = 0.63 + Math.random() * 0.14;
    v = 0.31 + Math.random() * 0.27;
    sideBias = 0.7;
  } else {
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

// Physically inspired blackbody color ramp (white-hot -> molten gold -> fiery orange -> deep cherry ember)
function fireRgb(temp: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, temp));
  if (t > 0.82) {
    const k = (t - 0.82) / 0.18;
    return [255, Math.round(224 + k * 28), Math.round(138 + k * 90)];
  }
  if (t > 0.54) {
    const k = (t - 0.54) / 0.28;
    return [255, Math.round(128 + k * 96), Math.round(24 + k * 114)];
  }
  if (t > 0.24) {
    const k = (t - 0.24) / 0.3;
    return [Math.round(196 + k * 59), Math.round(42 + k * 86), Math.round(4 + k * 20)];
  }
  const k = t / 0.24;
  return [Math.round(72 + k * 124), Math.round(8 + k * 34), Math.round(k * 4)];
}

function blueRgb(temp: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, temp));
  if (t > 0.8) {
    const k = (t - 0.8) / 0.2;
    return [Math.round(188 + k * 67), Math.round(236 + k * 19), 255];
  }
  if (t > 0.45) {
    const k = (t - 0.45) / 0.35;
    return [Math.round(42 + k * 146), Math.round(166 + k * 70), 255];
  }
  const k = t / 0.45;
  return [Math.round(8 + k * 34), Math.round(58 + k * 108), Math.round(142 + k * 113)];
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

    const maxSparks = reducedFx ? 72 : 165;
    const sparks: Spark[] = [];
    const pops: CracklePop[] = [];

    const spawnSpark = (override?: {
      x: number;
      y: number;
      palette: 'fire' | 'blue';
      kind: Spark['kind'];
      angle: number;
      speed: number;
    }) => {
      if (sparks.length >= maxSparks) return;
      const palette: 'fire' | 'blue' =
        override?.palette ?? (Math.random() < 0.2 ? 'blue' : 'fire');
      const roll = Math.random();
      const kind: Spark['kind'] =
        override?.kind ??
        (roll < 0.28
          ? 'streak'
          : roll < 0.88
          ? 'ember'
          : 'bokeh');

      const scale = Math.max(0.75, rect.w / 1150);

      let x = 0;
      let y = 0;
      let vx = 0;
      let vy = 0;

      if (override) {
        x = override.x;
        y = override.y;
        const spd = override.speed * scale;
        vx = Math.cos(override.angle) * spd;
        vy = Math.sin(override.angle) * spd;
      } else if (palette === 'blue') {
        const pt = pickBlueArcSpawn(rect);
        x = pt.x;
        y = pt.y;
        const speed = (kind === 'streak' ? 36 + Math.random() * 44 : 14 + Math.random() * 20) * scale;
        vx = (pt.nx * 0.72 + (Math.random() - 0.5) * 0.65) * speed;
        vy = (pt.ny * 0.72 - 0.4) * speed;
      } else {
        const pt = pickFireSpawn(rect);
        x = pt.x;
        y = pt.y;
        const speedY =
          kind === 'streak'
            ? (42 + Math.random() * 58) * scale
            : kind === 'bokeh'
            ? (14 + Math.random() * 18) * scale
            : (18 + Math.random() * 34) * scale;
        vx = (pt.sideBias * 18 + (Math.random() - 0.5) * 38) * scale;
        vy = -speedY;
      }

      const maxLife =
        kind === 'crackle'
          ? 0.32 + Math.random() * 0.46
          : kind === 'streak'
          ? 0.75 + Math.random() * 1.15
          : kind === 'bokeh'
          ? 4.2 + Math.random() * 2.8
          : 2.6 + Math.random() * 2.8;

      const size =
        kind === 'crackle'
          ? (0.9 + Math.random() * 1.1) * scale
          : kind === 'bokeh'
          ? (2.6 + Math.random() * 2.8) * scale
          : kind === 'streak'
          ? (0.85 + Math.random() * 0.85) * scale
          : (0.9 + Math.random() * 1.35) * scale;

      sparks.push({
        x,
        y,
        vx,
        vy,
        life: 0,
        maxLife,
        size,
        kind,
        palette,
        flickerFreq: kind === 'crackle' ? 18 + Math.random() * 18 : 3.2 + Math.random() * 5.8,
        flickerFreq2: kind === 'crackle' ? 28 + Math.random() * 22 : 6.4 + Math.random() * 9.0,
        flickerPhase: Math.random() * Math.PI * 2,
        swayAmp: (kind === 'crackle' ? 26 + Math.random() * 34 : 9 + Math.random() * 16) * scale,
        swayFreq: kind === 'crackle' ? 3.5 + Math.random() * 4.5 : 0.42 + Math.random() * 0.75,
        turbulencePhase: Math.random() * Math.PI * 2,
        spinAngle: Math.random() * Math.PI * 2,
        spinSpeed: (Math.random() - 0.5) * 1.8,
        stretch: 1.25 + Math.random() * 1.0,
        jagSeed: Math.random() * 100,
        trail: [{ x, y }],
      });
    };

    // Spawns an authentic snapping fire-crackle pop (tiny heat flash + jagged hairlines + flying hot shards)
    const triggerCrackleBurst = () => {
      const scale = Math.max(0.75, rect.w / 1150);
      const isBlue = Math.random() < 0.24;
      const shardCount = reducedFx ? 3 : 4 + Math.floor(Math.random() * 5);
      let ox: number;
      let oy: number;
      let baseAngle: number;
      if (isBlue) {
        const arc = pickBlueArcSpawn(rect);
        ox = arc.x;
        oy = arc.y;
        baseAngle = Math.atan2(arc.ny, arc.nx);
      } else {
        const fire = pickFireSpawn(rect);
        ox = fire.x;
        oy = fire.y;
        baseAngle = -Math.PI * 0.5 + (Math.random() - 0.5) * 0.85;
      }

      // Short, irregular snapping flame/arc filament rays at the pop point
      const rayCount = 3 + Math.floor(Math.random() * 3);
      const rays: CracklePop['rays'] = [];
      for (let r = 0; r < rayCount; r++) {
        rays.push({
          ang: Math.random() * Math.PI * 2,
          len: (8 + Math.random() * 18) * scale,
          bend: (Math.random() - 0.5) * 9 * scale,
        });
      }
      pops.push({
        x: ox,
        y: oy,
        life: 0,
        maxLife: 0.09 + Math.random() * 0.09,
        radius: (10 + Math.random() * 12) * scale,
        palette: isBlue ? 'blue' : 'fire',
        rays,
      });

      for (let i = 0; i < shardCount; i++) {
        const spread = (Math.random() - 0.5) * (isBlue ? 1.8 : 2.3);
        const speed = 75 + Math.random() * 115;
        spawnSpark({
          x: ox,
          y: oy,
          palette: isBlue ? 'blue' : 'fire',
          kind: Math.random() < 0.72 ? 'crackle' : 'streak',
          angle: baseAngle + spread,
          speed,
        });
      }
    };

    let elapsed = 0;
    let spawnAccumulator = 0;
    let crackleTimer = 0.08;

    const stepPhysics = (dt: number) => {
      elapsed += dt;

      const emitRate = reducedFx ? 12 : 24;
      spawnAccumulator += dt * emitRate;
      while (spawnAccumulator >= 1) {
        spawnSpark();
        spawnAccumulator -= 1;
      }

      // Irregular rapid wood-fire crackle bursts (real fires snap in uneven clusters)
      crackleTimer -= dt;
      if (crackleTimer <= 0) {
        triggerCrackleBurst();
        if (Math.random() < 0.42 && !reducedFx) {
          // Occasional rapid double-pop crackle
          crackleTimer = 0.04 + Math.random() * 0.07;
        } else {
          crackleTimer = reducedFx
            ? 0.28 + Math.random() * 0.38
            : 0.14 + Math.random() * 0.26;
        }
      }

      for (let i = pops.length - 1; i >= 0; i--) {
        pops[i].life += dt;
        if (pops[i].life >= pops[i].maxLife) {
          pops.splice(i, 1);
        }
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const p = sparks[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          sparks.splice(i, 1);
          continue;
        }

        if (p.kind === 'crackle') {
          // Fast erratic whip-snap with high air drag + upward curl like real snapping fire shards
          const jitterX = Math.sin(elapsed * 42 + p.jagSeed + p.y * 0.12) * p.swayAmp;
          const jitterY = Math.cos(elapsed * 36 + p.jagSeed + p.x * 0.1) * (p.swayAmp * 0.55);
          p.vx += jitterX * dt * 2.1;
          p.vy += (jitterY - 38) * dt;
          const drag = Math.pow(0.16, dt);
          p.vx *= drag;
          p.vy *= drag;
        } else {
          // Chaotic buoyant roaring flame draft
          const swirlX =
            Math.sin(elapsed * p.swayFreq + p.turbulencePhase + p.y * 0.009) * p.swayAmp +
            Math.cos(elapsed * 1.1 + p.x * 0.008) * 14;
          const swirlY = Math.sin(elapsed * 0.9 + p.x * 0.007 + p.flickerPhase) * 6;
          p.vx += swirlX * dt * 0.68;
          p.vy += (swirlY - 12) * dt;
          const drag = Math.pow(0.62, dt);
          p.vx *= drag;
          p.vy *= drag;
        }

        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.spinAngle += p.spinSpeed * dt;

        if (p.kind === 'streak' || p.kind === 'crackle') {
          p.trail.push({ x: p.x, y: p.y });
          const maxLen = p.kind === 'crackle' ? 10 : 12;
          if (p.trail.length > maxLen) {
            p.trail.shift();
          }
        }
      }
    };

    // Pre-warm physics so embers & crackles are already alive on frame 0
    for (let s = 0; s < 160; s++) {
      stepPhysics(1 / 30);
    }

    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      stepPhysics(dt);

      ctx.clearRect(0, 0, viewW, viewH);
      ctx.globalCompositeOperation = 'lighter';

      // Rapid irregular fire flicker illuminating both flame pillars and cyan tachometer arc
      const glowLeft =
        0.095 +
        Math.sin(elapsed * 9.2) * 0.018 +
        Math.sin(elapsed * 21.7) * 0.012 +
        Math.sin(elapsed * 2.1) * 0.015;
      const glowRight =
        0.09 +
        Math.sin(elapsed * 8.4 + 1.3) * 0.018 +
        Math.sin(elapsed * 19.3 + 0.7) * 0.012 +
        Math.sin(elapsed * 1.9 + 1.8) * 0.015;
      const glowArc =
        0.08 +
        Math.sin(elapsed * 11.4 + 0.5) * 0.016 +
        Math.sin(elapsed * 24.1) * 0.01;

      const drawHeatGlow = (
        u: number,
        v: number,
        radiusU: number,
        rgb: [number, number, number],
        alpha: number
      ) => {
        const gx = rect.x + u * rect.w;
        const gy = rect.y + v * rect.h;
        const gr = radiusU * rect.w;
        const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
        g.addColorStop(0, rgba(rgb, alpha));
        g.addColorStop(0.5, rgba(rgb, alpha * 0.28));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(gx, gy, gr, 0, Math.PI * 2);
        ctx.fill();
      };

      drawHeatGlow(0.305, 0.47, 0.16, [255, 118, 22], glowLeft);
      drawHeatGlow(0.695, 0.47, 0.16, [255, 118, 22], glowRight);
      drawHeatGlow(0.5, 0.31, 0.135, [48, 188, 255], glowArc);

      // 1. Short-lived fiery crackle snap pops (jagged micro-filaments + hot flash)
      for (let i = 0; i < pops.length; i++) {
        const pop = pops[i];
        const t = pop.life / pop.maxLife;
        const a = Math.pow(Math.max(0, 1 - t), 1.6);
        const coreCol = pop.palette === 'blue' ? blueRgb(1) : fireRgb(0.98);
        const outerCol = pop.palette === 'blue' ? blueRgb(0.55) : fireRgb(0.6);

        const pg = ctx.createRadialGradient(pop.x, pop.y, 0, pop.x, pop.y, pop.radius * (0.7 + t * 0.7));
        pg.addColorStop(0, rgba([255, 255, 255], a * 0.85));
        pg.addColorStop(0.35, rgba(coreCol, a * 0.55));
        pg.addColorStop(0.75, rgba(outerCol, a * 0.18));
        pg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(pop.x, pop.y, pop.radius * (0.7 + t * 0.7), 0, Math.PI * 2);
        ctx.fill();

        // Irregular snapping crackle hairlines shooting outward from pop
        ctx.lineCap = 'round';
        for (let r = 0; r < pop.rays.length; r++) {
          const ray = pop.rays[r];
          const reach = ray.len * (0.45 + t * 0.85);
          const midX = pop.x + Math.cos(ray.ang) * reach * 0.5 - Math.sin(ray.ang) * ray.bend;
          const midY = pop.y + Math.sin(ray.ang) * reach * 0.5 + Math.cos(ray.ang) * ray.bend;
          const endX = pop.x + Math.cos(ray.ang) * reach;
          const endY = pop.y + Math.sin(ray.ang) * reach;
          ctx.strokeStyle = rgba(coreCol, a * 0.88);
          ctx.lineWidth = Math.max(0.7, 1.4 * (1 - t));
          ctx.beginPath();
          ctx.moveTo(pop.x, pop.y);
          ctx.lineTo(midX, midY);
          ctx.lineTo(endX, endY);
          ctx.stroke();
        }
      }

      // 2. Render snapping crackle shards, hot spark streaks, tumbling embers & foreground bokeh
      for (let i = 0; i < sparks.length; i++) {
        const p = sparks[i];
        const t = p.life / p.maxLife;
        const fadeIn = p.kind === 'crackle' ? 1 : Math.min(1, t / 0.1);
        const fadeOut = Math.pow(Math.max(0, 1 - t), p.kind === 'crackle' ? 1.5 : 1.35);
        const env = fadeIn * fadeOut;

        const flick =
          0.62 +
          0.26 * Math.sin(elapsed * p.flickerFreq + p.flickerPhase) +
          0.18 * Math.sin(elapsed * p.flickerFreq2 + p.flickerPhase * 1.7);

        const temp = Math.max(
          0,
          (p.kind === 'crackle' ? 1.0 - t * 0.92 : 0.96 - t * 0.86) + (flick - 0.72) * 0.24
        );
        const color = p.palette === 'blue' ? blueRgb(temp) : fireRgb(temp);
        const hotCore =
          p.palette === 'blue'
            ? blueRgb(Math.min(1, temp + 0.26))
            : fireRgb(Math.min(1, temp + 0.26));
        const alpha = Math.min(1, Math.max(0, env * flick));

        if (p.kind === 'bokeh') {
          const r = p.size * (1.06 - t * 0.12);
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
          g.addColorStop(0, rgba(hotCore, alpha * 0.28));
          g.addColorStop(0.55, rgba(color, alpha * 0.13));
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }

        if ((p.kind === 'streak' || p.kind === 'crackle') && p.trail.length > 1) {
          const n = p.trail.length;
          ctx.lineCap = 'round';
          for (let j = 1; j < n; j++) {
            const frac = j / (n - 1);
            const a = p.trail[j - 1];
            const b = p.trail[j];
            ctx.strokeStyle = rgba(
              j === n - 1 ? hotCore : color,
              alpha * Math.pow(frac, 1.45) * (p.kind === 'crackle' ? 0.92 : 0.68)
            );
            ctx.lineWidth = Math.max(
              0.55,
              p.size * frac * (p.kind === 'crackle' ? 1.25 : 1.1)
            );
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }

          // Tight incandescent head right at the front of the flying crackle shard
          const headR = p.size * (p.kind === 'crackle' ? 2.8 : 2.3);
          const hg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, headR);
          hg.addColorStop(0, rgba([255, 255, 240], alpha * 0.95));
          hg.addColorStop(0.35, rgba(hotCore, alpha * 0.62));
          hg.addColorStop(0.7, rgba(color, alpha * 0.2));
          hg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = hg;
          ctx.beginPath();
          ctx.arc(p.x, p.y, headR, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }

        // Authentic tumbling hot ember flake with molten orange-red halo
        const bloomR = p.size * 2.9;
        const eg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, bloomR);
        eg.addColorStop(0, rgba(hotCore, alpha * 0.44));
        eg.addColorStop(0.45, rgba(color, alpha * 0.14));
        eg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = eg;
        ctx.beginPath();
        ctx.arc(p.x, p.y, bloomR, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.spinAngle);
        ctx.fillStyle = rgba(hotCore, alpha * 0.95);
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size * 0.66 * p.stretch, p.size * 0.38, 0, 0, Math.PI * 2);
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
      className={`fixed inset-0 z-[99999] bg-[#000000] flex items-center justify-center overflow-hidden cursor-pointer select-none transition-opacity duration-600 ${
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

      {/* Realistic snapping fire crackles, flying ember shards & heat flicker */}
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
