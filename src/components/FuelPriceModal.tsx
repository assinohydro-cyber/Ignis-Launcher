import React, { useState } from 'react';
import { Fuel, SlidersHorizontal, X } from 'lucide-react';
import {
  CURRENCY_OPTIONS,
  FuelCalcMode,
  FuelSettings,
  clampCalibrationFactor,
  roundHalfUp,
} from '../utils/fuelStore';

interface FuelPriceModalProps {
  initialSettings: FuelSettings;
  onSave: (next: FuelSettings) => void;
  onClose: () => void;
}

export const FuelPriceModal: React.FC<FuelPriceModalProps> = ({
  initialSettings,
  onSave,
  onClose,
}) => {
  const [priceDraft, setPriceDraft] = useState(
    roundHalfUp(initialSettings.pricePerLiter, 2).toFixed(2)
  );
  const [currency, setCurrency] = useState(initialSettings.currency || 'QAR');
  const [calcMode, setCalcMode] = useState<FuelCalcMode>(
    initialSettings.fuelCalcMode || 'pid_01_5e'
  );
  const [calibration, setCalibration] = useState(
    clampCalibrationFactor(initialSettings.fuelCalibrationFactor ?? 1.0)
  );
  const [thresholdDraft, setThresholdDraft] = useState(
    String(initialSettings.movingThresholdKmh ?? 3)
  );
  const [debugTelemetry, setDebugTelemetry] = useState(
    Boolean(initialSettings.debugTelemetryEnabled)
  );
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice = parseFloat(priceDraft.replace(',', '.'));
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0 || parsedPrice > 1000) {
      setError('Enter a valid price per liter');
      return;
    }
    const parsedThreshold = parseFloat(thresholdDraft.replace(',', '.'));
    const safeThreshold =
      Number.isFinite(parsedThreshold) && parsedThreshold >= 0.5 && parsedThreshold <= 20
        ? roundHalfUp(parsedThreshold, 1)
        : 3.0;

    onSave({
      pricePerLiter: roundHalfUp(parsedPrice, 2),
      currency: currency.trim().toUpperCase() || 'QAR',
      fuelCalcMode: calcMode,
      fuelCalibrationFactor: roundHalfUp(clampCalibrationFactor(calibration), 2),
      movingThresholdKmh: safeThreshold,
      debugTelemetryEnabled: debugTelemetry,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Fuel price and calibration"
      onClick={onClose}
      className="fixed inset-0 z-[9500] bg-black/68 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[380px] max-h-[90vh] overflow-y-auto cockpit-scroll rounded-[24px] bg-[#14171d] border border-white/[0.12] shadow-[0_24px_60px_rgba(0,0,0,0.75)] p-5 flex flex-col gap-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#ffad5e]/15 text-[#ffad5e] flex items-center justify-center shrink-0">
              <Fuel className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[14px] font-semibold text-[#f0f2f5] leading-tight">
                Fuel Price & Calibration
              </div>
              <div className="text-[11px] text-white/45 mt-0.5">
                Exact Double math · HALF_UP display rounding
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close fuel price dialog"
            className="w-8 h-8 rounded-full hover:bg-white/[0.08] text-white/50 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-2.5">
            <label className="col-span-2 flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-white/55">
                Price per liter
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                autoFocus
                value={priceDraft}
                onChange={(e) => {
                  setPriceDraft(e.target.value);
                  setError(null);
                }}
                placeholder="2.00"
                className="h-[44px] px-3.5 rounded-xl bg-white/[0.06] border border-white/[0.12] text-[16px] font-mono text-[#f0f2f5] tabular-nums focus:outline-none focus:border-[#7ec5e2]/70"
              />
            </label>

            <label className="col-span-1 flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-white/55">
                Currency
              </span>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="h-[44px] px-2.5 rounded-xl bg-[#1d2129] border border-white/[0.12] text-[13px] font-medium text-[#f0f2f5] focus:outline-none focus:border-[#7ec5e2]/70 cursor-pointer"
              >
                {CURRENCY_OPTIONS.map((code) => (
                  <option key={code} value={code} className="bg-[#14171d] text-[#f0f2f5]">
                    {code}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-white/55">
              Fuel calculation mode
            </span>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white/[0.05]">
              <button
                type="button"
                onClick={() => setCalcMode('pid_01_5e')}
                className={`min-h-[38px] px-2.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  calcMode === 'pid_01_5e'
                    ? 'bg-[#dfe3e8] text-[#111418]'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                OBD PID 01 5E
              </button>
              <button
                type="button"
                onClick={() => setCalcMode('maf_trim')}
                className={`min-h-[38px] px-2.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  calcMode === 'maf_trim'
                    ? 'bg-[#dfe3e8] text-[#111418]'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                MAF + Trim
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-white/55 flex items-center gap-1.5">
                <SlidersHorizontal className="w-3 h-3" />
                Calibration factor
              </span>
              <span className="font-mono font-semibold text-[#7ec5e2] tabular-nums">
                {calibration.toFixed(2)}×
              </span>
            </div>
            <input
              type="range"
              min="0.50"
              max="1.50"
              step="0.01"
              value={calibration}
              onChange={(e) => setCalibration(parseFloat(e.target.value))}
              className="w-full accent-[#7ec5e2] cursor-pointer h-2"
            />
            <div className="flex items-center justify-between text-[10px] font-mono text-white/40 tabular-nums">
              <span>0.50×</span>
              <button
                type="button"
                onClick={() => setCalibration(1.0)}
                className="text-white/55 hover:text-white cursor-pointer"
              >
                Reset 1.00×
              </button>
              <span>1.50×</span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1 border-t border-white/[0.08]">
            <label className="flex items-center justify-between gap-3 flex-1">
              <span className="text-[11px] font-medium text-white/60">
                Moving threshold (km/h)
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="0.5"
                min="0.5"
                max="20"
                value={thresholdDraft}
                onChange={(e) => setThresholdDraft(e.target.value)}
                className="w-[72px] h-[36px] px-2.5 rounded-lg bg-white/[0.06] border border-white/[0.12] text-xs font-mono text-[#f0f2f5] text-right tabular-nums focus:outline-none focus:border-[#7ec5e2]/70"
              />
            </label>
          </div>

          <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
            <span className="text-[11px] font-medium text-white/65">
              Show Debug Telemetry overlay
            </span>
            <input
              type="checkbox"
              checked={debugTelemetry}
              onChange={(e) => setDebugTelemetry(e.target.checked)}
              className="w-4 h-4 accent-[#7ec5e2] cursor-pointer"
            />
          </label>

          {error && (
            <div className="text-[12px] text-[#ff9375]">{error}</div>
          )}
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[42px] rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-white/80 text-[12px] font-medium transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="flex-1 min-h-[42px] rounded-full bg-[#dfe3e8] hover:bg-white text-[#15171b] text-[12px] font-semibold transition-colors cursor-pointer"
          >
            Save
          </button>
        </div>
      </form>
    </div>
  );
};
