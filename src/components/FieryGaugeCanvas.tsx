import React, { useEffect, useRef } from 'react';

interface Ember {
  angle: number;
  radiusOffset: number;
  speedR: number;
  speedA: number;
  life: number;
  maxLife: number;
  size: number;
  palette: 'fire' | 'blue';
  flickerPhase: number;
}

function fireRgb(temp: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, temp));
  if (t > 0.8) {
    const k = (t - 0.8) / 0.2;
    return [255, Math.round(224 + k * 30), Math.round(135 + k * 105)];
  }
  if (t > 0.5) {
    const k = (t - 0.5) / 0.3;
    return [255, Math.round(120 + k * 104), Math.round(24 + k * 111)];
  }
  if (t > 0.22) {
    const k = (t - 0.22) / 0.28;
    return [Math.round(200 + k * 55), Math.round(42 + k * 78), Math.round(6 + k * 18)];
  }
  const k = t / 0.22;
  return [Math.round(90 + k * 110), Math.round(12 + k * 30), Math.round(k * 6)];
}

function blueRgb(temp: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, temp));
  if (t > 0.78) {
    const k = (t - 0.78) / 0.22;
    return [Math.round(180 + k * 75), Math.round(234 + k * 21), 255];
  }
  const k = t / 0.78;
  return [Math.round(28 + k * 152), Math.round(130 + k * 104), 255];
}

interface FieryGaugeCanvasProps {
  speedKmh: number;
  unit: 'kmh' | 'mph';
  reducedFx?: boolean;
  compact?: boolean;
  className?: string;
}

/**
 * Hardware-safe fiery speedometer canvas.
 * Avoids shadowBlur and globalCompositeOperation='lighter' on arc/line strokes
 * to prevent vertical GPU smear artifacts on Mali/TS7 Android WebViews.
 */
export const FieryGaugeCanvas: React.FC<FieryGaugeCanvasProps> = ({
  speedKmh,
  unit,
  reducedFx = false,
  compact = false,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const targetSpeedRef = useRef(speedKmh);
  const displaySpeedRef = useRef(speedKmh);
  const unitRef = useRef(unit);

  targetSpeedRef.current = Math.max(0, speedKmh);
  unitRef.current = unit;

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!canvas || !host) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = Math.max(100, host.clientWidth || 300);
    let h = Math.max(100, host.clientHeight || 300);

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = Math.max(100, host.clientWidth || 300);
      h = Math.max(100, host.clientHeight || 300);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(host);
    window.addEventListener('resize', resize);

    const embers: Ember[] = [];
    const maxEmbers = reducedFx ? 22 : compact ? 36 : 64;

    // 240° sweep: 150° (bottom-left) clockwise to 390° (bottom-right)
    const startAngle = (150 * Math.PI) / 180;
    const sweepAngle = (240 * Math.PI) / 180;

    let lastTime = performance.now();
    let rafId = 0;

    const spawnEmber = (activeEndAngle: number, ratio: number, scaleFactor: number) => {
      const fromNeedle = Math.random() < 0.62;
      const angle = fromNeedle
        ? activeEndAngle + (Math.random() - 0.5) * 0.22
        : startAngle + Math.random() * Math.max(0.1, sweepAngle * ratio);
      const isBlue = Math.random() < 0.28;
      embers.push({
        angle,
        radiusOffset: (Math.random() - 0.5) * 12 * scaleFactor,
        speedR: (14 + Math.random() * (34 + ratio * 42)) * scaleFactor,
        speedA: (Math.random() - 0.5) * (0.22 + ratio * 0.28),
        life: 0,
        maxLife: 0.35 + Math.random() * 0.65,
        size: (1.2 + Math.random() * 2.4) * Math.max(0.65, scaleFactor),
        palette: isBlue ? 'blue' : 'fire',
        flickerPhase: Math.random() * Math.PI * 2,
      });
    };

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const t = now * 0.001;

      const target = targetSpeedRef.current;
      displaySpeedRef.current += (target - displaySpeedRef.current) * Math.min(1, dt * 7.5);
      const shownKmh = displaySpeedRef.current;
      const maxScale = unitRef.current === 'mph' ? 150 : 240;
      const shownVal = unitRef.current === 'mph' ? shownKmh * 0.621371 : shownKmh;
      const ratio = Math.max(0, Math.min(1, shownVal / maxScale));

      // Strict clean opaque black fill (avoids alpha accumulation artifacts)
      ctx.globalCompositeOperation = 'source-over';
      ctx.shadowBlur = 0;
      ctx.clearRect(0, 0, w, h);

      const cx = w * 0.5;
      const cy = compact ? h * 0.52 : h * 0.49;
      const radius = compact
        ? Math.min(w, h) * 0.38
        : Math.min(w * 0.39, h * 0.39, 255);
      const sf = radius / 230;

      // Soft radial ambient glow behind dial
      const aura = ctx.createRadialGradient(cx, cy, radius * 0.18, cx, cy, radius * 1.38);
      aura.addColorStop(0, `rgba(255, 118, 28, ${(0.07 + ratio * 0.12).toFixed(3)})`);
      aura.addColorStop(0.45, `rgba(42, 152, 255, ${(0.06 + ratio * 0.08).toFixed(3)})`);
      aura.addColorStop(0.78, `rgba(180, 52, 12, ${(0.03 + ratio * 0.06).toFixed(3)})`);
      aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, w, h);

      // Subtle outer metallic housing ring
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 22 * sf, startAngle - 0.05, startAngle + sweepAngle + 0.05);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
      ctx.lineWidth = Math.max(1, 2 * sf);
      ctx.lineCap = 'round';
      ctx.stroke();

      // Base track arc
      ctx.beginPath();
      ctx.arc(cx, cy, radius, startAngle, startAngle + sweepAngle);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.lineWidth = Math.max(5, 14 * sf);
      ctx.lineCap = 'round';
      ctx.stroke();

      // Inner electric blue-cyan accent ring (layered glow, zero shadowBlur)
      const bluePulse = 0.72 + 0.18 * Math.sin(t * 4.2);
      ctx.beginPath();
      ctx.arc(cx, cy, radius - 22 * sf, startAngle, startAngle + sweepAngle);
      ctx.strokeStyle = `rgba(56, 182, 255, ${(0.12 * bluePulse).toFixed(3)})`;
      ctx.lineWidth = Math.max(6, 14 * sf);
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, radius - 22 * sf, startAngle, startAngle + sweepAngle);
      ctx.strokeStyle = `rgba(92, 204, 255, ${(0.42 * bluePulse).toFixed(3)})`;
      ctx.lineWidth = Math.max(2, 4.2 * sf);
      ctx.lineCap = 'round';
      ctx.stroke();

      // Tick marks & crisp speed numerals
      const majorStep = unitRef.current === 'mph' ? 20 : 30;
      const minorCount = Math.floor(maxScale / (majorStep / 2));
      const tickFontSize = Math.max(8, Math.round(13 * sf));
      ctx.font = `600 ${tickFontSize}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let i = 0; i <= minorCount; i++) {
        const frac = i / minorCount;
        const val = Math.round(frac * maxScale);
        const isMajor = i % 2 === 0;
        const ang = startAngle + frac * sweepAngle;
        const cos = Math.cos(ang);
        const sin = Math.sin(ang);
        const isLit = frac <= ratio + 0.005;

        const rIn = isMajor ? radius - 34 * sf : radius - 28 * sf;
        const rOut = radius - 14 * sf;

        ctx.beginPath();
        ctx.moveTo(cx + cos * rIn, cy + sin * rIn);
        ctx.lineTo(cx + cos * rOut, cy + sin * rOut);
        ctx.strokeStyle = isLit
          ? val >= maxScale * 0.78
            ? 'rgba(255, 110, 48, 0.98)'
            : 'rgba(255, 224, 130, 0.95)'
          : isMajor
          ? 'rgba(255, 255, 255, 0.42)'
          : 'rgba(255, 255, 255, 0.18)';
        ctx.lineWidth = Math.max(1, (isMajor ? 2.6 : 1.4) * sf);
        ctx.stroke();

        if (isMajor && (!compact || i % 4 === 0)) {
          const rLbl = radius - 54 * sf;
          ctx.fillStyle = isLit ? '#fff1d0' : 'rgba(240, 242, 245, 0.48)';
          ctx.fillText(String(val), cx + cos * rLbl, cy + sin * rLbl);
        }
      }

      // Clean multi-layer glowing progress arc (only draws when moving or gentle idle dot at 0)
      const activeRatio = Math.max(0.012, ratio);
      const flameEnd = startAngle + sweepAngle * activeRatio;

      if (ratio > 0.008) {
        const arcGrad = ctx.createLinearGradient(
          cx - radius,
          cy + radius * 0.5,
          cx + radius,
          cy - radius * 0.3
        );
        arcGrad.addColorStop(0, '#ff5210');
        arcGrad.addColorStop(0.42, '#ff9c24');
        arcGrad.addColorStop(0.78, '#ffde73');
        arcGrad.addColorStop(1, '#fff8dc');

        // Soft outer halo layer
        ctx.beginPath();
        ctx.arc(cx, cy, radius, startAngle, flameEnd);
        ctx.strokeStyle = 'rgba(255, 86, 18, 0.16)';
        ctx.lineWidth = Math.max(12, 34 * sf);
        ctx.lineCap = 'round';
        ctx.stroke();

        // Mid glow layer
        ctx.beginPath();
        ctx.arc(cx, cy, radius, startAngle, flameEnd);
        ctx.strokeStyle = 'rgba(255, 128, 30, 0.32)';
        ctx.lineWidth = Math.max(8, 22 * sf);
        ctx.lineCap = 'round';
        ctx.stroke();

        // Main sharp fiery gradient arc
        ctx.beginPath();
        ctx.arc(cx, cy, radius, startAngle, flameEnd);
        ctx.strokeStyle = arcGrad;
        ctx.lineWidth = Math.max(4, 13 * sf);
        ctx.lineCap = 'round';
        ctx.stroke();

        // Crisp bright inner core
        ctx.beginPath();
        ctx.arc(cx, cy, radius, startAngle, flameEnd);
        ctx.strokeStyle = 'rgba(255, 250, 226, 0.85)';
        ctx.lineWidth = Math.max(1.5, 3.2 * sf);
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      // Warm radial tip glow right at the active arc endpoint
      const tipX = cx + Math.cos(flameEnd) * radius;
      const tipY = cy + Math.sin(flameEnd) * radius;
      const tipRadius = (18 + ratio * 16) * sf;
      const tipGlow = ctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, tipRadius);
      tipGlow.addColorStop(0, 'rgba(255, 240, 190, 0.82)');
      tipGlow.addColorStop(0.35, 'rgba(255, 128, 28, 0.38)');
      tipGlow.addColorStop(1, 'rgba(255, 80, 10, 0)');
      ctx.fillStyle = tipGlow;
      ctx.beginPath();
      ctx.arc(tipX, tipY, tipRadius, 0, Math.PI * 2);
      ctx.fill();

      // Subtle floating ember sparks (only spawn significantly when moving)
      const spawnChance = ratio > 0.02 ? 0.52 + ratio * 0.35 : 0.14;
      if (embers.length < maxEmbers && Math.random() < spawnChance) {
        spawnEmber(flameEnd, activeRatio, sf);
      }

      for (let i = embers.length - 1; i >= 0; i--) {
        const e = embers[i];
        e.life += dt;
        if (e.life >= e.maxLife) {
          embers.splice(i, 1);
          continue;
        }
        e.radiusOffset += e.speedR * dt;
        e.angle += e.speedA * dt;

        const lifeRatio = 1 - e.life / e.maxLife;
        const flick = 0.72 + 0.28 * Math.sin(t * 24 + e.flickerPhase);
        const rr = radius + e.radiusOffset;
        const ex = cx + Math.cos(e.angle) * rr;
        const ey = cy + Math.sin(e.angle) * rr;

        const rgb = e.palette === 'blue' ? blueRgb(lifeRatio) : fireRgb(lifeRatio);
        const alpha = lifeRatio * flick * 0.88;
        const rad = e.size * (0.45 + 0.55 * lifeRatio);

        ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${(alpha * 0.3).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(ex, ey, rad * 2.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(ex, ey, rad, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crisp layered glowing needle (no shadowBlur)
      const needleAng = startAngle + sweepAngle * ratio;
      const nCos = Math.cos(needleAng);
      const nSin = Math.sin(needleAng);
      const nLen = radius + 6 * sf;
      const nTail = radius * 0.22;

      ctx.beginPath();
      ctx.moveTo(cx - nCos * nTail, cy - nSin * nTail);
      ctx.lineTo(cx + nCos * nLen, cy + nSin * nLen);
      ctx.strokeStyle = 'rgba(72, 198, 255, 0.24)';
      ctx.lineWidth = Math.max(4, 12 * sf);
      ctx.lineCap = 'round';
      ctx.stroke();

      const needleGrad = ctx.createLinearGradient(
        cx - nCos * nTail,
        cy - nSin * nTail,
        cx + nCos * nLen,
        cy + nSin * nLen
      );
      needleGrad.addColorStop(0, '#ff6818');
      needleGrad.addColorStop(0.55, '#ffffff');
      needleGrad.addColorStop(1, '#70dcff');

      ctx.beginPath();
      ctx.moveTo(cx - nCos * nTail, cy - nSin * nTail);
      ctx.lineTo(cx + nCos * nLen, cy + nSin * nLen);
      ctx.strokeStyle = needleGrad;
      ctx.lineWidth = Math.max(1.8, 3.6 * sf);
      ctx.lineCap = 'round';
      ctx.stroke();

      // Subtle center hub glow
      const hubGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, 18 * sf);
      hubGrad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
      hubGrad.addColorStop(0.55, 'rgba(255, 130, 32, 0.14)');
      hubGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = hubGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, 18 * sf, 0, Math.PI * 2);
      ctx.fill();

      // Crisp digital speed readout
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const numSize = Math.round(Math.max(compact ? 42 : 58, Math.min(112, radius * 0.44)));
      ctx.font = `700 ${numSize}px "Outfit", system-ui, sans-serif`;
      const textGrad = ctx.createLinearGradient(cx, cy - numSize * 0.45, cx, cy + numSize * 0.45);
      textGrad.addColorStop(0, '#ffffff');
      textGrad.addColorStop(0.62, '#ffe4b3');
      textGrad.addColorStop(1, '#ff8f32');
      ctx.fillStyle = textGrad;
      ctx.fillText(String(Math.round(shownVal)), cx, cy + 4 * sf);

      ctx.font = `600 ${Math.round(Math.max(10, radius * 0.078))}px "JetBrains Mono", monospace`;
      ctx.fillStyle = 'rgba(255, 232, 198, 0.8)';
      ctx.fillText(unitRef.current === 'mph' ? 'MPH' : 'KM/H', cx, cy + numSize * 0.58);

      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(rafId);
    };
  }, [reducedFx, compact]);

  return (
    <div ref={hostRef} className={`relative w-full h-full bg-black overflow-hidden ${className}`}>
      <canvas ref={canvasRef} aria-hidden="true" className="block w-full h-full pointer-events-none" />
    </div>
  );
};
