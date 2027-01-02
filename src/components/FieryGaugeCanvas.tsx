import React, { useEffect, useRef } from 'react';

interface Ember {
  angle: number;
  radiusOffset: number;
  speedR: number;
  speedA: number;
  life: number;
  maxLife: number;
  size: number;
  palette: 'fire' | 'gold';
  flickerPhase: number;
}

function fireRgb(temp: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, temp));
  if (t > 0.78) {
    const k = (t - 0.78) / 0.22;
    return [255, Math.round(220 + k * 34), Math.round(130 + k * 110)];
  }
  if (t > 0.48) {
    const k = (t - 0.48) / 0.3;
    return [255, Math.round(118 + k * 102), Math.round(22 + k * 108)];
  }
  if (t > 0.2) {
    const k = (t - 0.2) / 0.28;
    return [Math.round(196 + k * 59), Math.round(44 + k * 74), Math.round(6 + k * 16)];
  }
  const k = t / 0.2;
  return [Math.round(92 + k * 104), Math.round(14 + k * 30), Math.round(k * 6)];
}

function goldRgb(temp: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, temp));
  return [
    255,
    Math.round(168 + t * 80),
    Math.round(62 + t * 140),
  ];
}

interface FieryGaugeCanvasProps {
  speedKmh: number;
  unit: 'kmh' | 'mph';
  reducedFx?: boolean;
  compact?: boolean;
  className?: string;
}

/**
 * Single-ring outer-border motorsport speedometer canvas.
 * Places the full 0–240 KM/H (or 0–150 MPH) tick scale and numerals cleanly on
 * the outer border ring with no inner secondary circle and no needle crossing
 * through the digital readout. Safe for Mali/TS7 Android WebViews (no shadowBlur).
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
    const maxEmbers = reducedFx ? 16 : compact ? 26 : 48;

    // 260° sweep: 140° (bottom-left) clockwise to 400° (bottom-right)
    const startAngle = (140 * Math.PI) / 180;
    const sweepAngle = (260 * Math.PI) / 180;

    let lastTime = performance.now();
    let rafId = 0;

    const spawnEmber = (activeEndAngle: number, ratio: number, sf: number) => {
      const angle = activeEndAngle + (Math.random() - 0.5) * 0.24;
      embers.push({
        angle,
        radiusOffset: (Math.random() - 0.5) * 8 * sf,
        speedR: (10 + Math.random() * (26 + ratio * 34)) * sf,
        speedA: (Math.random() - 0.5) * (0.18 + ratio * 0.22),
        life: 0,
        maxLife: 0.35 + Math.random() * 0.55,
        size: (1.0 + Math.random() * 2.0) * Math.max(0.7, sf),
        palette: Math.random() < 0.35 ? 'gold' : 'fire',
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
      const isMph = unitRef.current === 'mph';
      const maxScale = isMph ? 150 : 240;
      const shownVal = isMph ? shownKmh * 0.621371 : shownKmh;
      const ratio = Math.max(0, Math.min(1, shownVal / maxScale));

      ctx.globalCompositeOperation = 'source-over';
      ctx.shadowBlur = 0;
      ctx.clearRect(0, 0, w, h);

      // Pure obsidian radial backdrop so the outer glowing border pops cleanly
      const cx = w * 0.5;
      const cy = compact ? h * 0.505 : h * 0.5;
      // Single unified outer border radius filling the globe cleanly
      const radius = compact
        ? Math.min(w, h) * 0.442
        : Math.min(w * 0.42, h * 0.42, 268);
      const sf = radius / 220;

      const bg = ctx.createRadialGradient(cx, cy, radius * 0.08, cx, cy, radius * 1.18);
      bg.addColorStop(0, '#0a0d12');
      bg.addColorStop(0.55, '#050608');
      bg.addColorStop(0.86, `rgba(255, 118, 28, ${(0.05 + ratio * 0.09).toFixed(3)})`);
      bg.addColorStop(1, '#020203');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Subtle warm glow right around the outer border track
      ctx.beginPath();
      ctx.arc(cx, cy, radius, startAngle, startAngle + sweepAngle);
      ctx.strokeStyle = 'rgba(255, 142, 43, 0.14)';
      ctx.lineWidth = Math.max(8, 22 * sf);
      ctx.lineCap = 'round';
      ctx.stroke();

      // Main recessed outer track ring (single clean border — NO inner circle!)
      ctx.beginPath();
      ctx.arc(cx, cy, radius, startAngle, startAngle + sweepAngle);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = Math.max(4, 10 * sf);
      ctx.lineCap = 'round';
      ctx.stroke();

      // Subtle crisp rim highlight line along the very outer edge
      ctx.beginPath();
      ctx.arc(cx, cy, radius + Math.max(3, 5 * sf), 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 174, 92, 0.28)';
      ctx.lineWidth = Math.max(1, 1.5 * sf);
      ctx.stroke();

      // Redline arc accent on outer border (200–240 KM/H or 125–150 MPH)
      const redStartFrac = isMph ? 125 / 150 : 200 / 240;
      const redStart = startAngle + sweepAngle * redStartFrac;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, redStart, startAngle + sweepAngle);
      ctx.strokeStyle = 'rgba(255, 76, 38, 0.55)';
      ctx.lineWidth = Math.max(3.5, 9 * sf);
      ctx.lineCap = 'butt';
      ctx.stroke();

      // Precision outer-border tick marks & bold 0–240 numerals directly on the border
      const majorCount = 6; // 0, 40, 80, 120, 160, 200, 240 (or 0..150 by 25 mph)
      const subPerMajor = 4; // tick every 10 km/h
      const totalTicks = majorCount * subPerMajor;

      const tickFontSize = Math.round(
        compact
          ? Math.max(10.5, Math.min(14, radius * 0.115))
          : Math.max(13, Math.min(20, radius * 0.088))
      );
      ctx.font = `700 ${tickFontSize}px "Outfit", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let i = 0; i <= totalTicks; i++) {
        const frac = i / totalTicks;
        const val = Math.round(frac * maxScale);
        const isMajor = i % subPerMajor === 0;
        const isMid = i % (subPerMajor / 2) === 0;
        const ang = startAngle + frac * sweepAngle;
        const cos = Math.cos(ang);
        const sin = Math.sin(ang);
        const isLit = frac <= ratio + 0.004;
        const isRed = frac >= redStartFrac - 0.001;

        const rOut = radius - Math.max(4, 6.5 * sf);
        const tickLen = isMajor
          ? Math.max(9, 18 * sf)
          : isMid
          ? Math.max(6, 12 * sf)
          : Math.max(3.5, 7 * sf);
        const rIn = rOut - tickLen;

        ctx.beginPath();
        ctx.moveTo(cx + cos * rIn, cy + sin * rIn);
        ctx.lineTo(cx + cos * rOut, cy + sin * rOut);
        ctx.strokeStyle = isLit
          ? isRed
            ? '#ff5a36'
            : '#ffd98a'
          : isRed
          ? 'rgba(255, 92, 54, 0.72)'
          : isMajor
          ? 'rgba(255, 255, 255, 0.82)'
          : isMid
          ? 'rgba(255, 255, 255, 0.44)'
          : 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = Math.max(1, (isMajor ? 2.8 : isMid ? 1.8 : 1.1) * sf);
        ctx.lineCap = 'round';
        ctx.stroke();

        if (isMajor) {
          const rLbl = radius - Math.max(25, 42 * sf);
          ctx.fillStyle = isLit
            ? isRed
              ? '#ff9d7a'
              : '#fff3d6'
            : isRed
            ? 'rgba(255, 128, 92, 0.82)'
            : 'rgba(244, 247, 251, 0.78)';
          ctx.fillText(String(val), cx + cos * rLbl, cy + sin * rLbl);
        }
      }

      // Active fiery sweep along the outer border as speed increases
      const activeRatio = Math.max(0.008, ratio);
      const flameEnd = startAngle + sweepAngle * activeRatio;

      if (ratio > 0.006) {
        const arcGrad = ctx.createLinearGradient(
          cx - radius,
          cy + radius * 0.6,
          cx + radius,
          cy - radius * 0.4
        );
        arcGrad.addColorStop(0, '#ff4d0f');
        arcGrad.addColorStop(0.45, '#ff9824');
        arcGrad.addColorStop(0.8, '#ffdd73');
        arcGrad.addColorStop(1, '#fff6d6');

        // Soft outer ember halo
        ctx.beginPath();
        ctx.arc(cx, cy, radius, startAngle, flameEnd);
        ctx.strokeStyle = 'rgba(255, 92, 20, 0.2)';
        ctx.lineWidth = Math.max(12, 28 * sf);
        ctx.lineCap = 'round';
        ctx.stroke();

        // Crisp main fiery border arc
        ctx.beginPath();
        ctx.arc(cx, cy, radius, startAngle, flameEnd);
        ctx.strokeStyle = arcGrad;
        ctx.lineWidth = Math.max(4.5, 10.5 * sf);
        ctx.lineCap = 'round';
        ctx.stroke();

        // Bright white-gold core streak
        ctx.beginPath();
        ctx.arc(cx, cy, radius, startAngle, flameEnd);
        ctx.strokeStyle = 'rgba(255, 250, 224, 0.88)';
        ctx.lineWidth = Math.max(1.4, 2.8 * sf);
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      // Warm radial tip beacon at the current speed marker on the outer border
      const tipX = cx + Math.cos(flameEnd) * radius;
      const tipY = cy + Math.sin(flameEnd) * radius;
      const pulse = 0.85 + 0.15 * Math.sin(t * 4.2);
      const tipRadius = (13 + ratio * 15) * sf * pulse;
      const tipGlow = ctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, tipRadius);
      tipGlow.addColorStop(0, 'rgba(255, 244, 204, 0.92)');
      tipGlow.addColorStop(0.35, 'rgba(255, 134, 30, 0.45)');
      tipGlow.addColorStop(1, 'rgba(255, 72, 10, 0)');
      ctx.fillStyle = tipGlow;
      ctx.beginPath();
      ctx.arc(tipX, tipY, tipRadius, 0, Math.PI * 2);
      ctx.fill();

      // Subtle rising embers only along the active outer border point
      if (embers.length < maxEmbers && Math.random() < (ratio > 0.02 ? 0.42 : 0.08)) {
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
        const flick = 0.72 + 0.28 * Math.sin(t * 22 + e.flickerPhase);
        const rr = radius + e.radiusOffset;
        const ex = cx + Math.cos(e.angle) * rr;
        const ey = cy + Math.sin(e.angle) * rr;
        const rgb = e.palette === 'gold' ? goldRgb(lifeRatio) : fireRgb(lifeRatio);
        const alpha = lifeRatio * flick * 0.85;
        const rad = e.size * (0.45 + 0.55 * lifeRatio);
        ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(ex, ey, rad, 0, Math.PI * 2);
        ctx.fill();
      }

      // Sleek outer-sweep pointer needle (starts OUTSIDE the center digital readout so no line crosses the "0"!)
      const needleAng = startAngle + sweepAngle * ratio;
      const nCos = Math.cos(needleAng);
      const nSin = Math.sin(needleAng);
      const perpX = -nSin;
      const perpY = nCos;

      const innerClearR = radius * 0.44;
      const outerTipR = radius - Math.max(2, 3 * sf);
      const halfBaseW = Math.max(2.6, 5.2 * sf);

      // Soft needle glow triangle
      ctx.beginPath();
      ctx.moveTo(cx + nCos * innerClearR + perpX * (halfBaseW * 1.6), cy + nSin * innerClearR + perpY * (halfBaseW * 1.6));
      ctx.lineTo(cx + nCos * outerTipR, cy + nSin * outerTipR);
      ctx.lineTo(cx + nCos * innerClearR - perpX * (halfBaseW * 1.6), cy + nSin * innerClearR - perpY * (halfBaseW * 1.6));
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 134, 34, 0.22)';
      ctx.fill();

      // Razor-sharp tapered fiery needle
      const needleGrad = ctx.createLinearGradient(
        cx + nCos * innerClearR,
        cy + nSin * innerClearR,
        cx + nCos * outerTipR,
        cy + nSin * outerTipR
      );
      needleGrad.addColorStop(0, 'rgba(255, 112, 24, 0.15)');
      needleGrad.addColorStop(0.35, '#ff8e2b');
      needleGrad.addColorStop(0.78, '#ffe7ad');
      needleGrad.addColorStop(1, '#ffffff');

      ctx.beginPath();
      ctx.moveTo(cx + nCos * innerClearR + perpX * halfBaseW, cy + nSin * innerClearR + perpY * halfBaseW);
      ctx.lineTo(cx + nCos * outerTipR, cy + nSin * outerTipR);
      ctx.lineTo(cx + nCos * innerClearR - perpX * halfBaseW, cy + nSin * innerClearR - perpY * halfBaseW);
      ctx.closePath();
      ctx.fillStyle = needleGrad;
      ctx.fill();

      // Subtle glowing dot directly on the outer track where the needle points
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx + nCos * radius, cy + nSin * radius, Math.max(2.6, 4.4 * sf), 0, Math.PI * 2);
      ctx.fill();

      // Clean center obsidian disc backing (no line through the middle!)
      const centerGlow = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 0.44);
      centerGlow.addColorStop(0, 'rgba(255, 148, 52, 0.08)');
      centerGlow.addColorStop(0.65, 'rgba(8, 10, 14, 0.45)');
      centerGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = centerGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 0.44, 0, Math.PI * 2);
      ctx.fill();

      // Crisp centered digital speed readout
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const numSize = Math.round(
        compact
          ? Math.max(46, Math.min(72, radius * 0.56))
          : Math.max(66, Math.min(126, radius * 0.48))
      );
      ctx.font = `700 ${numSize}px "Outfit", system-ui, sans-serif`;
      const textGrad = ctx.createLinearGradient(cx, cy - numSize * 0.45, cx, cy + numSize * 0.45);
      textGrad.addColorStop(0, '#ffffff');
      textGrad.addColorStop(0.62, '#ffe8bd');
      textGrad.addColorStop(1, '#ff983c');
      ctx.fillStyle = textGrad;
      ctx.fillText(String(Math.round(shownVal)), cx, cy - numSize * 0.04);

      const unitSize = Math.round(Math.max(10, compact ? radius * 0.095 : radius * 0.078));
      ctx.font = `600 ${unitSize}px "JetBrains Mono", monospace`;
      ctx.fillStyle = 'rgba(255, 224, 178, 0.82)';
      ctx.fillText(isMph ? 'MPH' : 'KM/H', cx, cy + numSize * 0.5);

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
    <div ref={hostRef} className={`relative w-full h-full bg-[#030405] overflow-hidden ${className}`}>
      <canvas ref={canvasRef} aria-hidden="true" className="block w-full h-full pointer-events-none" />
    </div>
  );
};
