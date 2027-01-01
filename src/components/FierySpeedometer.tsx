import React, { useEffect } from 'react';
import { Clock, Flame, Fuel, Thermometer, X } from 'lucide-react';
import { FieryGaugeCanvas } from './FieryGaugeCanvas';

interface FierySpeedometerProps {
  speedKmh: number;
  unit: 'kmh' | 'mph';
  driveMinutes: number;
  fuelUsedL: number;
  outsideTempC: number | null;
  driveMode: 'SPORT' | 'NORMAL' | 'ECO';
  reducedFx?: boolean;
  onCycleDriveMode?: () => void;
  onClose: () => void;
}

export const FierySpeedometer: React.FC<FierySpeedometerProps> = ({
  speedKmh,
  unit,
  driveMinutes,
  fuelUsedL,
  outsideTempC,
  driveMode,
  reducedFx = false,
  onCycleDriveMode,
  onClose,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-label="Full-screen live speedometer"
      className="fixed inset-0 z-[9000] bg-[#000000] flex flex-col justify-between overflow-hidden select-none animate-cockpit-in"
    >
      {/* Shared animated fiery speedometer canvas */}
      <div className="absolute inset-0 w-full h-full pointer-events-none">
        <FieryGaugeCanvas speedKmh={speedKmh} unit={unit} reducedFx={reducedFx} />
      </div>

      {/* Top minimal bar */}
      <div className="relative z-10 flex items-center justify-between px-5 sm:px-7 pt-5">
        <div className="flex items-center gap-2.5 text-white/80">
          <Flame className="w-5 h-5 text-[#ff8e2b]" />
          <span className="font-display text-sm sm:text-base font-semibold tracking-[0.22em] uppercase text-[#fff2de]">
            IGNIS
          </span>
          <span className="text-white/30" aria-hidden="true">·</span>
          <button
            type="button"
            onClick={onCycleDriveMode}
            title="Switch drive mode"
            className={`font-mono text-xs tracking-[0.14em] uppercase text-[#7ad9ff] hover:text-white transition-colors ${
              onCycleDriveMode ? 'cursor-pointer' : 'cursor-default'
            }`}
          >
            {driveMode}
          </button>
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
