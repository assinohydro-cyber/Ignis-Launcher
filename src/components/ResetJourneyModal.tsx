import React from 'react';
import { RotateCcw, X } from 'lucide-react';
import { formatHalfUp, formatSplitTimer } from '../utils/fuelStore';

interface ResetJourneyModalProps {
  driveSec: number;
  stopSec: number;
  fuelUsedL: number;
  fuelCost: number;
  currency: string;
  onSaveAndReset: () => void;
  onResetOnly: () => void;
  onClose: () => void;
}

export const ResetJourneyModal: React.FC<ResetJourneyModalProps> = ({
  driveSec,
  stopSec,
  fuelUsedL,
  fuelCost,
  currency,
  onSaveAndReset,
  onResetOnly,
  onClose,
}) => {
  const hasData = driveSec + stopSec >= 5 || fuelUsedL >= 0.01;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Reset current journey"
      onClick={onClose}
      className="fixed inset-0 z-[9500] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[340px] rounded-[24px] bg-[#14171d] border border-white/[0.12] shadow-[0_24px_60px_rgba(0,0,0,0.75)] p-5 flex flex-col gap-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#7ec5e2]/15 text-[#7ec5e2] flex items-center justify-center shrink-0">
              <RotateCcw className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[14px] font-semibold text-[#f0f2f5] leading-tight">
                Reset Journey
              </div>
              <div className="text-[11px] text-white/45 mt-0.5">
                Resets drive time, stop time &amp; petrol to zero
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close reset dialog"
            className="w-8 h-8 rounded-full hover:bg-white/[0.08] text-white/50 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-white/[0.04] border border-white/[0.07] p-3 text-center">
          <div>
            <div className="text-[13px] font-mono tabular-nums text-[#f0f2f5] font-medium">
              {formatSplitTimer(driveSec)}
            </div>
            <div className="text-[9px] uppercase tracking-[0.06em] text-white/40 mt-0.5">
              Drive Time
            </div>
          </div>
          <div>
            <div className="text-[13px] font-mono tabular-nums text-[#ffbe76] font-medium">
              {formatSplitTimer(stopSec)}
            </div>
            <div className="text-[9px] uppercase tracking-[0.06em] text-white/40 mt-0.5">
              Stop Time
            </div>
          </div>
          <div className="pt-1 border-t border-white/[0.06]">
            <div className="text-[13px] font-mono tabular-nums text-[#f0f2f5] font-medium">
              {formatHalfUp(fuelUsedL, 2)} L
            </div>
            <div className="text-[9px] uppercase tracking-[0.06em] text-white/40 mt-0.5">
              Petrol Used
            </div>
          </div>
          <div className="pt-1 border-t border-white/[0.06]">
            <div className="text-[13px] font-mono tabular-nums text-[#ffbe76] font-medium">
              {formatHalfUp(fuelCost, 2)} {currency}
            </div>
            <div className="text-[9px] uppercase tracking-[0.06em] text-white/40 mt-0.5">
              Amount
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2 pt-0.5">
          {hasData ? (
            <>
              <button
                type="button"
                onClick={() => {
                  onSaveAndReset();
                  onClose();
                }}
                className="w-full min-h-[42px] rounded-full bg-[#dfe3e8] hover:bg-white text-[#15171b] text-[12px] font-semibold transition-colors cursor-pointer"
              >
                Save to History &amp; Reset
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 min-h-[40px] rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-white/80 text-[12px] font-medium transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onResetOnly();
                    onClose();
                  }}
                  className="flex-1 min-h-[40px] rounded-full bg-[#e05b4d]/20 hover:bg-[#e05b4d]/30 text-[#ff9385] text-[12px] font-semibold transition-colors cursor-pointer"
                >
                  Reset Only
                </button>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 min-h-[40px] rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-white/80 text-[12px] font-medium transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetOnly();
                  onClose();
                }}
                className="flex-1 min-h-[40px] rounded-full bg-[#dfe3e8] hover:bg-white text-[#15171b] text-[12px] font-semibold transition-colors cursor-pointer"
              >
                Reset to Zero
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
