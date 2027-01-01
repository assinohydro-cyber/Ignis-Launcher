import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Clock,
  Download,
  Fuel,
  Save,
  Settings2,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  DriveHistoryEntry,
  FuelDataSource,
  FuelSettings,
  ReportPeriod,
  aggregateFuelReport,
  exportDriveHistoryCsv,
  formatHalfUp,
  formatMinutesReadable,
  formatMoney,
  formatSplitTimer,
} from '../utils/fuelStore';

interface MaintenanceViewProps {
  fuelSettings: FuelSettings;
  history: DriveHistoryEntry[];
  activeDriveSec: number;
  activeStopSec: number;
  activeLiters: number;
  fuelSource?: FuelDataSource;
  driveMode: 'SPORT' | 'NORMAL' | 'ECO';
  onOpenPriceModal: () => void;
  onSaveCurrentDrive: () => void;
  onDeleteHistoryEntry: (id: string) => void;
  onToast?: (msg: string) => void;
}

export const MaintenanceView: React.FC<MaintenanceViewProps> = ({
  fuelSettings,
  history,
  activeDriveSec,
  activeStopSec,
  activeLiters,
  fuelSource = 'estimated',
  driveMode,
  onOpenPriceModal,
  onSaveCurrentDrive,
  onDeleteHistoryEntry,
  onToast,
}) => {
  const [section, setSection] = useState<'hub' | 'fuel'>('hub');
  const [period, setPeriod] = useState<ReportPeriod>('daily');
  const [metric, setMetric] = useState<'cost' | 'liters'>('cost');
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const buckets = useMemo(
    () => aggregateFuelReport(history, period),
    [history, period]
  );

  const totals = useMemo(() => {
    let liters = 0;
    let cost = 0;
    let driveSec = 0;
    let stopSec = 0;
    let drives = 0;
    for (const b of buckets) {
      liters += b.liters;
      cost += b.cost;
      driveSec += b.driveSec;
      stopSec += b.stopSec;
      drives += b.drives;
    }
    const totalSec = driveSec + stopSec;
    const movingPct = totalSec > 0 ? Math.round((driveSec / totalSec) * 100) : 0;
    const avgCost = drives > 0 ? cost / drives : 0;
    return { liters, cost, driveSec, stopSec, drives, movingPct, avgCost };
  }, [buckets]);

  const maxVal = useMemo(() => {
    const peak = Math.max(
      ...buckets.map((b) => (metric === 'cost' ? b.cost : b.liters)),
      0
    );
    return peak > 0 ? peak * 1.18 : 1;
  }, [buckets, metric]);

  const activeCost = activeLiters * fuelSettings.pricePerLiter;
  const sourceLabel =
    fuelSource === 'obd_pid'
      ? 'ECU PID 01 5E'
      : fuelSource === 'maf_trim'
      ? 'MAF + Trim'
      : fuelSource === 'idle_floor'
      ? 'Idle floor (Est.)'
      : 'Estimated';
  const focusedBucket =
    (hoveredKey ? buckets.find((b) => b.key === hoveredKey) : null) ||
    [...buckets].reverse().find((b) => b.drives > 0) ||
    buckets[buckets.length - 1];

  const handleExport = () => {
    if (history.length === 0) {
      onToast?.('No saved drives yet to export');
      return;
    }
    exportDriveHistoryCsv(history);
    onToast?.(`Exported (${sourceLabel} · ${formatHalfUp(activeLiters, 2)} L active)`);
  };

  if (section === 'hub') {
    const allTimeLiters = history.reduce((acc, e) => acc + e.litersUsed, 0);
    const allTimeCost = history.reduce((acc, e) => acc + e.cost, 0);

    return (
      <div className="h-full w-full px-4 lg:px-8 py-5 overflow-y-auto cockpit-scroll animate-cockpit-in">
        <div className="max-w-[980px] mx-auto flex flex-col gap-6">
          <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-white/[0.07] text-[#f0f2f5] flex items-center justify-center shrink-0">
                <Wrench className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-[22px] lg:text-[26px] font-semibold tracking-[-0.01em] text-[#f0f2f5] leading-tight">
                  Maintenance
                </h1>
                <div className="text-[12px] text-white/45 mt-0.5">
                  Toyota Camry 2016 · Saved records stored on this unit
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenPriceModal}
              className="min-h-[38px] px-4 rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-[12px] font-medium text-[#f0f2f5] flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums"
            >
              <Settings2 className="w-3.5 h-3.5 text-[#ffad5e]" />
              <span>
                {formatHalfUp(fuelSettings.pricePerLiter, 2)} {fuelSettings.currency}/L
              </span>
            </button>
          </div>

          {/* Maintenance tool icons grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <button
              type="button"
              onClick={() => setSection('fuel')}
              className="dash-glass-panel hover:bg-white/[0.065] active:scale-[0.99] rounded-[24px] p-5 flex flex-col gap-4 text-left transition-all cursor-pointer group"
            >
              <div className="flex items-start justify-between gap-3 w-full">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#ff9f43]/25 to-[#ff6b1a]/15 border border-[#ffad5e]/30 text-[#ffad5e] flex items-center justify-center shrink-0">
                  <Fuel className="w-6 h-6" />
                </div>
                <ChevronRight className="w-5 h-5 text-white/30 group-hover:text-white/75 group-hover:translate-x-0.5 transition-all" />
              </div>

              <div className="flex flex-col gap-1">
                <div className="font-display text-[17px] font-semibold text-[#f0f2f5]">
                  Fuel Consumption
                </div>
                <div className="text-[12px] text-white/50 leading-relaxed">
                  Daily, weekly & yearly petrol usage, spending in {fuelSettings.currency}, drive/stop time splits, and saved trip history.
                </div>
              </div>

              <div className="pt-2 border-t border-white/[0.07] flex items-center gap-2 text-[11px] font-mono tabular-nums text-white/60">
                <span>{history.length} saved {history.length === 1 ? 'drive' : 'drives'}</span>
                <span aria-hidden="true">·</span>
                <span>{allTimeLiters.toFixed(2)} L</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#ffad5e]">
                  {formatMoney(allTimeCost, fuelSettings.currency)}
                </span>
              </div>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full w-full px-4 lg:px-7 py-4 overflow-y-auto cockpit-scroll animate-cockpit-in">
      <div className="max-w-[1040px] mx-auto flex flex-col gap-5 pb-6">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSection('hub')}
              aria-label="Back to Maintenance"
              className="w-10 h-10 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-white/80 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="text-[11px] text-white/45 leading-tight">
                Maintenance / Fuel Consumption
              </div>
              <h1 className="font-display text-[20px] lg:text-[24px] font-semibold tracking-[-0.01em] text-[#f0f2f5] leading-tight">
                Fuel Consumption Report
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenPriceModal}
              className="min-h-[38px] px-3.5 rounded-full bg-white/[0.07] hover:bg-white/[0.13] text-[12px] font-medium text-[#f0f2f5] flex items-center gap-1.5 transition-colors cursor-pointer tabular-nums whitespace-nowrap"
            >
              <Fuel className="w-3.5 h-3.5 text-[#ffad5e]" />
              <span>
                {formatHalfUp(fuelSettings.pricePerLiter, 2)} {fuelSettings.currency}/L
              </span>
            </button>

            <button
              type="button"
              onClick={handleExport}
              className="min-h-[38px] px-3.5 rounded-full bg-white/[0.07] hover:bg-white/[0.13] text-[12px] font-medium text-white/85 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        {/* Active live drive bar */}
        <div className="dash-glass-panel rounded-[20px] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] min-w-0">
            <span className="font-medium text-[#f0f2f5] whitespace-nowrap">
              Active Drive
            </span>
            <span className="text-white/25 hidden sm:inline" aria-hidden="true">|</span>
            <div className="flex items-center gap-1.5 text-white/70 font-mono tabular-nums">
              <Clock className="w-3.5 h-3.5 text-[#7ec5e2]" />
              <span>Drive {formatSplitTimer(activeDriveSec)}</span>
              <span className="text-white/25">/</span>
              <span className="text-[#ffad5e]">Stop {formatSplitTimer(activeStopSec)}</span>
            </div>
            <div className="flex items-center gap-1.5 text-white/70 font-mono tabular-nums">
              <Fuel className="w-3.5 h-3.5 text-[#ffad5e]" />
              <span>{formatHalfUp(activeLiters, 2)} L</span>
              <span className="text-white/25">·</span>
              <span className="text-[#f0f2f5]">
                {formatMoney(activeCost, fuelSettings.currency)}
              </span>
            </div>
            <span
              className={`font-mono text-[11px] ${
                fuelSource === 'obd_pid' ? 'text-emerald-300/90' : 'text-[#ffad5e]/85'
              }`}
            >
              {sourceLabel} · {fuelSettings.fuelCalibrationFactor.toFixed(2)}×
            </span>
            <span className="text-white/40 font-mono text-[11px]">{driveMode}</span>
          </div>

          <button
            type="button"
            onClick={onSaveCurrentDrive}
            className="min-h-[34px] px-3.5 rounded-full bg-[#dfe3e8] hover:bg-white text-[#15171b] text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Drive to History</span>
          </button>
        </div>

        {/* Period Switcher + Metric Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center p-1 rounded-full bg-white/[0.06] border border-white/[0.06]">
            {(['daily', 'weekly', 'yearly'] as ReportPeriod[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  setPeriod(p);
                  setHoveredKey(null);
                }}
                className={`min-h-[34px] px-4 rounded-full text-[12px] font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
                  period === p
                    ? 'bg-[#dfe3e8] text-[#15171b]'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center p-1 rounded-full bg-white/[0.06] border border-white/[0.06]">
            <button
              type="button"
              onClick={() => setMetric('cost')}
              className={`min-h-[34px] px-3.5 rounded-full text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                metric === 'cost'
                  ? 'bg-[#ffad5e]/20 text-[#ffbe76]'
                  : 'text-white/55 hover:text-white'
              }`}
            >
              Amount ({fuelSettings.currency})
            </button>
            <button
              type="button"
              onClick={() => setMetric('liters')}
              className={`min-h-[34px] px-3.5 rounded-full text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                metric === 'liters'
                  ? 'bg-[#7ec5e2]/20 text-[#99d8f2]'
                  : 'text-white/55 hover:text-white'
              }`}
            >
              Liters (L)
            </button>
          </div>
        </div>

        {/* 4 Clean Single-Level KPI Readouts */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-[20px] bg-white/[0.035] border border-white/[0.07] px-4 py-3.5 flex flex-col gap-1">
            <span className="text-[11px] text-white/45">Total Spent</span>
            <span className="font-display text-[22px] font-semibold text-[#ffbe76] tabular-nums leading-tight">
              {formatHalfUp(totals.cost, 2)}{' '}
              <span className="text-[12px] font-normal text-white/55">
                {fuelSettings.currency}
              </span>
            </span>
          </div>

          <div className="rounded-[20px] bg-white/[0.035] border border-white/[0.07] px-4 py-3.5 flex flex-col gap-1">
            <span className="text-[11px] text-white/45">Petrol Consumed</span>
            <span className="font-display text-[22px] font-semibold text-[#f0f2f5] tabular-nums leading-tight">
              {formatHalfUp(totals.liters, 2)}{' '}
              <span className="text-[12px] font-normal text-white/55">L</span>
            </span>
          </div>

          <div className="rounded-[20px] bg-white/[0.035] border border-white/[0.07] px-4 py-3.5 flex flex-col gap-1">
            <span className="text-[11px] text-white/45">Drive / Stop Split</span>
            <span className="font-display text-[19px] font-semibold text-[#f0f2f5] tabular-nums leading-tight">
              {formatMinutesReadable(totals.driveSec)}{' '}
              <span className="text-white/30 font-normal">/</span>{' '}
              <span className="text-[#ffad5e]">{formatMinutesReadable(totals.stopSec)}</span>
            </span>
            <span className="text-[11px] text-white/40 tabular-nums">
              {totals.driveSec + totals.stopSec > 0
                ? `${totals.movingPct}% moving`
                : 'No time logged yet'}
            </span>
          </div>

          <div className="rounded-[20px] bg-white/[0.035] border border-white/[0.07] px-4 py-3.5 flex flex-col gap-1">
            <span className="text-[11px] text-white/45">Avg per Drive</span>
            <span className="font-display text-[22px] font-semibold text-[#f0f2f5] tabular-nums leading-tight">
              {totals.avgCost.toFixed(2)}{' '}
              <span className="text-[12px] font-normal text-white/55">
                {fuelSettings.currency}
              </span>
            </span>
            <span className="text-[11px] text-white/40 tabular-nums">
              {totals.drives} {totals.drives === 1 ? 'drive' : 'drives'} in view
            </span>
          </div>
        </div>

        {/* Interactive SVG Consumption Chart */}
        <div className="dash-glass-panel rounded-[24px] p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[14px] font-semibold text-[#f0f2f5]">
                {period === 'daily'
                  ? 'Last 7 Days'
                  : period === 'weekly'
                  ? 'Last 8 Weeks'
                  : `Year ${new Date().getFullYear()}`}{' '}
                — {metric === 'cost' ? `Spending (${fuelSettings.currency})` : 'Consumption (Liters)'}
              </div>
              <div className="text-[11px] text-white/45 mt-0.5 tabular-nums">
                {focusedBucket
                  ? `${focusedBucket.sublabel} · ${focusedBucket.liters.toFixed(2)} L · ${formatMoney(
                      focusedBucket.cost,
                      fuelSettings.currency
                    )} · Drive ${formatMinutesReadable(
                      focusedBucket.driveSec
                    )} / Stop ${formatMinutesReadable(focusedBucket.stopSec)}`
                  : 'Tap any bar to inspect details'}
              </div>
            </div>
          </div>

          <div className="w-full h-[210px] flex items-end gap-2 sm:gap-3 pt-4 border-b border-white/[0.08] relative">
            {/* Subtle horizontal guide lines */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-4 bottom-0 flex flex-col justify-between">
              <div className="border-t border-dashed border-white/[0.07]" />
              <div className="border-t border-dashed border-white/[0.07]" />
              <div className="border-t border-dashed border-white/[0.07]" />
              <div />
            </div>

            {buckets.map((b) => {
              const value = metric === 'cost' ? b.cost : b.liters;
              const pct = value > 0 ? Math.max(6, (value / maxVal) * 100) : 0;
              const isSelected = focusedBucket?.key === b.key;

              return (
                <button
                  key={b.key}
                  type="button"
                  onMouseEnter={() => setHoveredKey(b.key)}
                  onFocus={() => setHoveredKey(b.key)}
                  onClick={() => setHoveredKey(b.key)}
                  className="relative z-10 flex-1 h-full flex flex-col items-center justify-end gap-2 group cursor-pointer focus:outline-none min-w-0"
                >
                  {value > 0 && (
                    <span
                      className={`text-[10px] font-mono tabular-nums transition-opacity whitespace-nowrap ${
                        isSelected
                          ? 'opacity-100 text-[#f0f2f5]'
                          : 'opacity-65 group-hover:opacity-100 text-white/60'
                      }`}
                    >
                      {value.toFixed(metric === 'cost' ? 1 : 2)}
                    </span>
                  )}

                  <div className="w-full max-w-[44px] h-[148px] flex items-end justify-center">
                    <div
                      className="w-full rounded-t-[10px] transition-all duration-300"
                      style={{
                        height: value > 0 ? `${pct}%` : '4px',
                        background:
                          value > 0
                            ? metric === 'cost'
                              ? isSelected
                                ? 'linear-gradient(180deg, #ffd089 0%, #ff8b2b 100%)'
                                : 'linear-gradient(180deg, rgba(255,186,98,0.72) 0%, rgba(255,118,32,0.42) 100%)'
                              : isSelected
                              ? 'linear-gradient(180deg, #a6e3ff 0%, #3aa3cf 100%)'
                              : 'linear-gradient(180deg, rgba(143,208,255,0.72) 0%, rgba(56,146,186,0.38) 100%)'
                            : 'rgba(255,255,255,0.06)',
                        boxShadow:
                          value > 0 && isSelected
                            ? metric === 'cost'
                              ? '0 0 18px rgba(255, 148, 52, 0.35)'
                              : '0 0 18px rgba(100, 200, 255, 0.32)'
                            : 'none',
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 sm:gap-3 -mt-2">
            {buckets.map((b) => {
              const isSelected = focusedBucket?.key === b.key;
              return (
                <div
                  key={`lbl-${b.key}`}
                  className={`flex-1 text-center text-[10px] sm:text-[11px] truncate ${
                    isSelected ? 'text-[#f0f2f5] font-medium' : 'text-white/45'
                  }`}
                >
                  {b.label}
                </div>
              );
            })}
          </div>
        </div>

        {/* Saved Drive History */}
        <div className="dash-glass-panel rounded-[24px] p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[14px] font-semibold text-[#f0f2f5]">
              Saved Drive History
            </h2>
            <span className="text-[11px] text-white/45 font-mono tabular-nums">
              {history.length} total
            </span>
          </div>

          {history.length === 0 ? (
            <div className="py-8 text-center flex flex-col items-center gap-2">
              <Fuel className="w-6 h-6 text-white/25" />
              <div className="text-[13px] font-medium text-white/65">
                No completed drives saved yet
              </div>
              <div className="text-[12px] text-white/40 max-w-[380px]">
                Tap the split Drive / Stop cell on the home screen (or press Save Drive to History above) to archive your current trip here.
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[12px]">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[11px] text-white/45 font-medium">
                    <th className="py-2 pr-3 font-medium">Date & Time</th>
                    <th className="py-2 px-3 font-medium text-right">Drive</th>
                    <th className="py-2 px-3 font-medium text-right">Stop</th>
                    <th className="py-2 px-3 font-medium text-right">Liters</th>
                    <th className="py-2 px-3 font-medium text-right">Amount</th>
                    <th className="py-2 pl-3 font-medium text-right">Mode</th>
                    <th className="py-2 pl-2 w-8" aria-label="Delete" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {history.slice(0, 60).map((entry) => {
                    const dt = new Date(entry.endedAt);
                    return (
                      <tr
                        key={entry.id}
                        className="hover:bg-white/[0.03] transition-colors"
                      >
                        <td className="py-2.5 pr-3 text-[#f0f2f5] whitespace-nowrap">
                          {dt.toLocaleDateString([], {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}{' '}
                          <span className="text-white/40 font-mono text-[11px]">
                            {dt.toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                              hour12: false,
                            })}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#7ec5e2] whitespace-nowrap">
                          {formatMinutesReadable(entry.driveSec)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#ffad5e] whitespace-nowrap">
                          {formatMinutesReadable(entry.stopSec)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#f0f2f5] whitespace-nowrap">
                          {entry.litersUsed.toFixed(2)} L
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#ffbe76] whitespace-nowrap">
                          {formatMoney(entry.cost, entry.currency)}
                        </td>
                        <td className="py-2.5 pl-3 text-right font-mono text-[11px] text-white/50 whitespace-nowrap">
                          {entry.driveMode}
                        </td>
                        <td className="py-2.5 pl-2 text-right">
                          <button
                            type="button"
                            onClick={() => onDeleteHistoryEntry(entry.id)}
                            aria-label="Delete drive entry"
                            className="w-7 h-7 rounded-full hover:bg-red-500/15 text-white/30 hover:text-red-300 flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
