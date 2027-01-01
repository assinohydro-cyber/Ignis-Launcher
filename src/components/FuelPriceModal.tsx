import React, { useState } from 'react';
import { Fuel, X } from 'lucide-react';
import { CURRENCY_OPTIONS, FuelSettings } from '../utils/fuelStore';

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
    initialSettings.pricePerLiter.toFixed(2)
  );
  const [currency, setCurrency] = useState(initialSettings.currency || 'QAR');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFloat(priceDraft.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 1000) {
      setError('Enter a valid price per liter');
      return;
    }
    onSave({
      pricePerLiter: Math.round(parsed * 1000) / 1000,
      currency: currency.trim().toUpperCase() || 'QAR',
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Petrol price and currency"
      onClick={onClose}
      className="fixed inset-0 z-[9500] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[330px] rounded-[24px] bg-[#14171d] border border-white/[0.12] shadow-[0_24px_60px_rgba(0,0,0,0.75)] p-5 flex flex-col gap-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#ffad5e]/15 text-[#ffad5e] flex items-center justify-center shrink-0">
              <Fuel className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[14px] font-semibold text-[#f0f2f5] leading-tight">
                Fuel Price
              </div>
              <div className="text-[11px] text-white/45 mt-0.5">
                Saved until you change it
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
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium tracking-[0.06em] uppercase text-white/50">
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
              placeholder="2.10"
              className="h-[44px] px-3.5 rounded-xl bg-white/[0.06] border border-white/[0.12] text-[16px] font-mono text-[#f0f2f5] tabular-nums focus:outline-none focus:border-[#7ec5e2]/70"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium tracking-[0.06em] uppercase text-white/50">
              Currency
            </span>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="h-[44px] px-3.5 rounded-xl bg-[#1d2129] border border-white/[0.12] text-[14px] font-medium text-[#f0f2f5] focus:outline-none focus:border-[#7ec5e2]/70 cursor-pointer"
            >
              {CURRENCY_OPTIONS.map((code) => (
                <option key={code} value={code} className="bg-[#14171d] text-[#f0f2f5]">
                  {code}
                </option>
              ))}
            </select>
          </label>

          {error && (
            <div className="text-[12px] text-[#ff9375]">{error}</div>
          )}
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[40px] rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-white/80 text-[12px] font-medium transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="flex-1 min-h-[40px] rounded-full bg-[#dfe3e8] hover:bg-white text-[#15171b] text-[12px] font-semibold transition-colors cursor-pointer"
          >
            Save
          </button>
        </div>
      </form>
    </div>
  );
};
