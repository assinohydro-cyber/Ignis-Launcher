import React, { useEffect, useRef } from 'react';
import { Clock, Flame, Fuel, Thermometer, X } from 'lucide-react';

interface FierySpeedometerProps {
  speedKmh: number;
  unit: 'kmh' | 'mph';
  driveMinutes: number;
  fuelUsedL: number;
  outsideTempC: number | null;
  driveMode: 'SPORT' | 'NORMAL' | 'ECO';
  reducedFx?: boolean;
  onClose: () => void;
}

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
    return [255, Math.round(115 + k * 109), Math.round(18 + k * 117)];
  }
  if (t > 0.22) {
    const k = (t - 0.22) / 0.28;
    return [Math.round(190 + k * 65), Math.round(32 + k * 83), Math.round(4 + k * 14)];
  }
  const k = t / 0.22;
  return [Math.round(70 + k * 120), Math.round(6 + k * 26), Math.round(k * 4)];
}

function blueRgb(temp: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, temp));
  if (t > 0.78) {
    const k = (t - 0.78) / 0.22;
    return [Math.round(180 + k * 75), Math.round(234 + k * 21), 255];
  }
  const k = t / 0.78;
  return [Math.round(18 + k * 162), Math.round(120 + k * 114), 255];
}

export const FierySpeedometer: React.FC<FierySpeedometerProps> = ({
  speedKmh,
  unit,
  driveMinutes,
  fuelUsedL,
  outsideTempC,
  driveMode,
  reducedFx = false,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetSpeedRef = useRef(speedKmh);
  const displaySpeedRef = useRef(speedKmh);
  const unitRef = useRef(unit);

  targetSpeedRef.current = Math.max(0, speedKmh);
  unitRef.current = unit;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = window.innerWidth;
    let h = window.innerHeight;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const embers: Ember[] = [];
    const maxEmbers = reducedFx ? 36 : 92;

    // 240° sweep: 150° (bottom-left) clockwise to 390° (bottom-right)
    const startAngle = (150 * Math.PI) / 180;
    const sweepAngle = (240 * Math.PI) / 180;

    let lastTime = performance.now();
    let rafId = 0;

    const spawnEmber = (activeEndAngle: number, ratio: number) => {
      const fromNeedle = Math.random() < 0.58;
      const angle = fromNeedle
        ? activeEndAngle + (Math.random() - 0.5) * 0.24
        : startAngle + Math.random() * Math.max(0.18, sweepAngle * ratio);
      const isBlue = Math.random() < 0.24;
      embers.push({
        angle,
        radiusOffset: (Math.random() - 0.5) * 14,
        speedR: 16 + Math.random() * (44 + ratio * 56),
        speedA: (Math.random() - 0.5) * (0.28 + ratio * 0.35),
        life: 0,
        maxLife: 0.32 + Math.random() * 0.68,
        size: 1.4 + Math.random() * 3.1,
        palette: isBlue ? 'blue' : 'fire',
        flickerPhase: Math.random() * Math.PI * 2,
      });
    };

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const t = now * 0.001;

      // Smooth spring-damped speedometer needle
      const target = targetSpeedRef.current;
      displaySpeedRef.current += (target - displaySpeedRef.current) * Math.min(1, dt * 7.5);
      const shownKmh = displaySpeedRef.current;
      const maxScale = unitRef.current === 'mph' ? 150 : 240;
      const shownVal = unitRef.current === 'mph' ? shownKmh * 0.621371 : shownKmh;
      const ratio = Math.max(0, Math.min(1, shownVal / maxScale));
      const activeEnd = startAngle + sweepAngle * ratio;

      ctx.clearRect(0, 0, w, h);

      // Center meter cleanly with generous breathing room for header & bottom stats
      const cx = w * 0.5;
      const cy = h * 0.49;
      const radius = Math.min(w * 0.39, h * 0.39, 255);

      // Subtle fiery ambient aura matching Ignis boot screen
      const aura = ctx.createRadialGradient(cx, cy, radius * 0.25, cx, cy, radius * 1.48);
      aura.addColorStop(0, `rgba(255, 110, 20, ${(0.06 + ratio * 0.14).toFixed(3)})`);
      aura.addColorStop(0.45, `rgba(38, 155, 255, ${(0.05 + ratio * 0.06).toFixed(3)})`);
      aura.addColorStop(0.76, `rgba(220, 62, 10, ${(0.04 + ratio * 0.09).toFixed(3)})`);
      aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, w, h);

      // Subtle recessed metallic outer ring
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 24, startAngle - 0.06, startAngle + sweepAngle + 0.06);
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Track background arc
      ctx.beginPath();
      ctx.arc(cx, cy, radius, startAngle, startAngle + sweepAngle);
      ctx.strokeStyle = 'rgba(255,255,255,0.09)';
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Inner electric blue-cyan flaming Ignis rim arc (mirrors the boot screen logo meter!)
      const bluePulse = 0.52 + 0.16 * Math.sin(t * 9.5) + 0.1 * Math.sin(t * 17.3);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius - 22, startAngle, startAngle + sweepAngle);
      ctx.strokeStyle = `rgba(62, 186, 255, ${(bluePulse * 0.36).toFixed(3)})`;
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.shadowColor = '#38b6ff';
      ctx.shadowBlur = 18;
      ctx.stroke();
      ctx.restore();

      // Tick marks & numerals
      const majorStep = unitRef.current === 'mph' ? 20 : 30;
      const minorCount = Math.floor(maxScale / (majorStep / 2));
      ctx.font = '600 13px "JetBrains Mono", monospace';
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

        const rIn = isMajor ? radius - 34 : radius - 28;
        const rOut = radius - 14;

        ctx.beginPath();
        ctx.moveTo(cx + cos * rIn, cy + sin * rIn);
        ctx.lineTo(cx + cos * rOut, cy + sin * rOut);
        ctx.strokeStyle = isLit
          ? val >= maxScale * 0.78
            ? 'rgba(255, 110, 48, 0.98)'
            : 'rgba(255, 224, 130, 0.95)'
          : isMajor
          ? 'rgba(255, 255, 255, 0.36)'
          : 'rgba(255, 255, 255, 0.16)';
        ctx.lineWidth = isMajor ? 2.6 : 1.4;
        ctx.stroke();

        if (isMajor) {
          const rLbl = radius - 54;
          ctx.fillStyle = isLit ? '#fff1d0' : 'rgba(240, 242, 245, 0.42)';
          ctx.fillText(String(val), cx + cos * rLbl, cy + sin * rLbl);
        }
      }

      // Fiery live plasma progress arc (glowing amber/orange/white-hot flame line)
      const visualArcRatio = Math.max(0.035, ratio);
      const flameEnd = startAngle + sweepAngle * visualArcRatio;

      // Flickering flame tongues dancing along the active arc
      const tongueSegments = reducedFx ? 28 : 56;
      const steps = Math.max(8, Math.floor(tongueSegments * visualArcRatio));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i <= steps; i++) {
        const u = i / Math.max(1, steps);
        const ang = startAngle + (flameEnd - startAngle) * u;
        const flicker =
          0.5 +
          0.28 * Math.sin(t * 16 + i * 1.9) +
          0.22 * Math.sin(t * 27.3 + i * 3.1);
        const height = (8 + ratio * 22) * (0.45 + u * 0.65) * flicker;
        const rBase = radius + (Math.sin(t * 19 + i) * 1.5);
        const x0 = cx + Math.cos(ang) * rBase;
        const y0 = cy + Math.sin(ang) * rBase;
        const x1 = cx + Math.cos(ang + 0.035 * (flicker - 0.5)) * (rBase + height);
        const y1 = cy + Math.sin(ang + 0.035 * (flicker - 0.5)) * (rBase + height);

        const grad = ctx.createLinearGradient(x0, y0, x1, y1);
        if (u > 0.72) {
          grad.addColorStop(0, 'rgba(255, 244, 195, 0.92)');
          grad.addColorStop(0.42, 'rgba(255, 130, 26, 0.72)');
          grad.addColorStop(1, 'rgba(180, 24, 0, 0)');
        } else {
          grad.addColorStop(0, 'rgba(255, 200, 90, 0.7)');
          grad.addColorStop(0.5, 'rgba(255, 92, 18, 0.45)');
          grad.addColorStop(1, 'rgba(140, 18, 0, 0)');
        }
        ctx.strokeStyle = grad;
        ctx.lineWidth = 7 + u * 7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
      ctx.restore();

      // Solid multi-layer glowing fiery main arc line
      ctx.save();
      const arcGrad = ctx.createLinearGradient(
        cx - radius,
        cy + radius * 0.5,
        cx + radius,
        cy - radius * 0.3
      );
      arcGrad.addColorStop(0, '#ff5210');
      arcGrad.addColorStop(0.45, '#ffaa2b');
      arcGrad.addColorStop(0.8, '#ffe07d');
      arcGrad.addColorStop(1, '#ffffff');

      ctx.beginPath();
      ctx.arc(cx, cy, radius, startAngle, flameEnd);
      ctx.strokeStyle = 'rgba(255, 90, 15, 0.35)';
      ctx.lineWidth = 26;
      ctx.lineCap = 'round';
      ctx.shadowColor = '#ff5a14';
      ctx.shadowBlur = 32;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, radius, startAngle, flameEnd);
      ctx.strokeStyle = arcGrad;
      ctx.lineWidth = 13;
      ctx.lineCap = 'round';
      ctx.shadowColor = '#ffb347';
      ctx.shadowBlur = 20;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, radius, startAngle, flameEnd);
      ctx.strokeStyle = 'rgba(255, 250, 224, 0.85)';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();

      // Spawning & animating fiery ember sparks around the active arc & needle tip
      const spawnRate = Math.floor(2 + ratio * 4);
      for (let s = 0; s < spawnRate; s++) {
        if (embers.length < maxEmbers && Math.random() < 0.72) {
          spawnEmber(flameEnd, visualArcRatio);
        }
      }

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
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
        const flick = 0.7 + 0.3 * Math.sin(t * 28 + e.flickerPhase);
        const rr = radius + e.radiusOffset;
        const ex = cx + Math.cos(e.angle) * rr;
        const ey = cy + Math.sin(e.angle) * rr;

        const rgb = e.palette === 'blue' ? blueRgb(lifeRatio) : fireRgb(lifeRatio);
        const alpha = lifeRatio * flick * 0.92;
        const rad = e.size * (0.45 + 0.55 * lifeRatio);

        ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(ex, ey, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Diagonal fiery glowing needle (matches Ignis boot screen blue/orange meter needle)
      const needleAng = startAngle + sweepAngle * ratio;
      const nCos = Math.cos(needleAng);
      const nSin = Math.sin(needleAng);
      const nLen = radius + 8;
      const nTail = radius * 0.24;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx - nCos * nTail, cy - nSin * nTail);
      ctx.lineTo(cx + nCos * nLen, cy + nSin * nLen);
      ctx.strokeStyle = 'rgba(72, 198, 255, 0.42)';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.shadowColor = '#38b6ff';
      ctx.shadowBlur = 24;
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
      ctx.lineWidth = 3.6;
      ctx.lineCap = 'round';
      ctx.shadowColor = '#ffaa38';
      ctx.shadowBlur = 14;
      ctx.stroke();

      // Center needle glowing pivot
      const hubGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, 18);
      hubGrad.addColorStop(0, 'rgba(255, 255, 255, 0.25)');
      hubGrad.addColorStop(0.55, 'rgba(255, 130, 32, 0.16)');
      hubGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = hubGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Live digital speed text inside the center of the gauge (razor crisp tabular numerals)
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const numSize = Math.round(Math.max(58, Math.min(112, radius * 0.44)));
      ctx.font = `700 ${numSize}px "Outfit", system-ui, sans-serif`;
      const textGrad = ctx.createLinearGradient(cx, cy - numSize * 0.45, cx, cy + numSize * 0.45);
      textGrad.addColorStop(0, '#ffffff');
      textGrad.addColorStop(0.62, '#ffe4b3');
      textGrad.addColorStop(1, '#ff8f32');
      ctx.fillStyle = textGrad;
      ctx.shadowColor = 'rgba(255, 118, 22, 0.55)';
      ctx.shadowBlur = 24;
      ctx.fillText(String(Math.round(shownVal)), cx, cy + 4);

      ctx.shadowBlur = 0;
      ctx.font = `600 ${Math.round(Math.max(13, radius * 0.072))}px "JetBrains Mono", monospace`;
      ctx.fillStyle = 'rgba(255, 232, 198, 0.72)';
      ctx.fillText(unitRef.current === 'mph' ? 'MPH' : 'KM/H', cx, cy + numSize * 0.56);
      ctx.restore();

      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => {
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(rafId);
    };
  }, [reducedFx]);

  return (
    <div
      role="dialog"
      aria-label="Full-screen live speedometer"
      className="fixed inset-0 z-[9000] bg-[#000000] flex flex-col justify-between overflow-hidden select-none animate-cockpit-in"
    >
      {/* Animated fiery speedometer canvas */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none"
      />

      {/* Top minimal bar */}
      <div className="relative z-10 flex items-center justify-between px-5 sm:px-7 pt-5">
        <div className="flex items-center gap-2.5 text-white/80">
          <Flame className="w-5 h-5 text-[#ff8e2b]" />
          <span className="font-display text-sm sm:text-base font-semibold tracking-[0.22em] uppercase text-[#fff2de]">
            IGNIS
          </span>
          <span className="text-white/30" aria-hidden="true">·</span>
          <span className="font-mono text-xs tracking-[0.14em] uppercase text-[#7ad9ff]">
            {driveMode}
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close speedometer"
          className="min-w-[44px] min-h-[44px] px-4 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white flex items-center justify-center gap-2 text-xs font-medium transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
          <span className="hidden sm:inline">Close</span>
        </button>
      </div>

      {/* Bottom unboxed live telemetry row */}
      <div className="relative z-10 flex items-center justify-center gap-6 sm:gap-12 px-5 pb-6 sm:pb-8 text-center">
        <div className="flex items-center gap-2 text-white/75">
          <Clock className="w-4 h-4 text-[#ffaa52] shrink-0" />
          <span className="font-mono text-sm sm:text-base tabular-nums text-[#f4f7fb]">
            {driveMinutes} min
          </span>
        </div>

        <span className="text-white/20" aria-hidden="true">·</span>

        <div className="flex items-center gap-2 text-white/75">
          <Fuel className="w-4 h-4 text-[#ffaa52] shrink-0" />
          <span className="font-mono text-sm sm:text-base tabular-nums text-[#f4f7fb]">
            {fuelUsedL.toFixed(2)} L
          </span>
        </div>

        <span className="text-white/20" aria-hidden="true">·</span>

        <div className="flex items-center gap-2 text-white/75">
          <Thermometer className="w-4 h-4 text-[#7ad9ff] shrink-0" />
          <span className="font-mono text-sm sm:text-base tabular-nums text-[#f4f7fb]">
            {outsideTempC !== null ? `${Math.round(outsideTempC)}°C` : '—'}
          </span>
        </div>
      </div>
    </div>
  );
};
