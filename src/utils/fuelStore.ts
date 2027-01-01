export type FuelCalcMode = 'pid_01_5e' | 'maf_trim';
export type FuelDataSource = 'obd_pid' | 'maf_trim' | 'idle_floor' | 'estimated';
export type SpeedDataSource = 'obd' | 'gps' | 'none';

export interface FuelSettings {
  pricePerLiter: number; // Editable Double, default 2.00 QAR/L (stored as fuelPricePerLiterQar too)
  currency: string;
  fuelCalcMode: FuelCalcMode;
  fuelCalibrationFactor: number; // 0.50 .. 1.50, default 1.00
  movingThresholdKmh: number; // default 3 km/h
  debugTelemetryEnabled: boolean;
}

export interface DriveHistoryEntry {
  id: string;
  startedAt: number;
  endedAt: number;
  driveSec: number;
  stopSec: number;
  driveTimeMs?: number;
  stopTimeMs?: number;
  litersUsed: number; // High-precision Double (tripFuelLitersExact)
  cost: number; // High-precision Double (tripFuelLitersExact * pricePerLiter)
  currency: string;
  pricePerLiter: number;
  fuelCalibrationFactor?: number;
  fuelSource?: FuelDataSource;
  driveMode: 'SPORT' | 'NORMAL' | 'ECO';
}

export interface ActiveDriveSnapshot {
  tripId: string;
  startedAt: number;
  driveTimeMs: number;
  stopTimeMs: number;
  tripFuelLitersExact: number;
  driveSec: number; // Legacy mirrored integer seconds for backwards compat
  stopSec: number;
  litersUsed: number; // Mirrors tripFuelLitersExact
  fuelSource?: FuelDataSource;
  savedAt: number;
}

export interface TelemetryDebugSnapshot {
  dtSeconds: number;
  speedKmh: number;
  speedSource: SpeedDataSource;
  rpm: number | null;
  mafGps: number | null;
  stftPct: number | null;
  ltftPct: number | null;
  obdFuelRateLph: number | null;
  pid015eSupported: boolean;
  effectiveRateLph: number;
  fuelSource: FuelDataSource;
  calibrationFactor: number;
  tripFuelLitersExact: number;
  tripCostQarExact: number;
  driveTimeMs: number;
  stopTimeMs: number;
  isMoving: boolean;
  ignitionOn: boolean;
}

export type ReportPeriod = 'daily' | 'weekly' | 'yearly';

export interface ReportBucket {
  key: string;
  label: string;
  sublabel: string;
  liters: number;
  cost: number;
  driveSec: number;
  stopSec: number;
  drives: number;
}

export const FUEL_SETTINGS_KEY = 'ignis-fuel-settings-v1';
export const FUEL_HISTORY_KEY = 'ignis-fuel-history-v1';
export const ACTIVE_DRIVE_KEY = 'ignis-active-drive-v1';

// Physical constants for petrol MAF + Fuel Trim calculation
export const PETROL_STOICH_AFR = 14.7;
export const PETROL_DENSITY_KG_PER_L = 0.745; // 0.74–0.75 kg/L
export const PETROL_DENSITY_G_PER_L = PETROL_DENSITY_KG_PER_L * 1000; // 745 g/L
export const IDLE_FLOOR_FUEL_LPH = 0.8;
export const MAX_TELEMETRY_DT_SEC = 5.0; // Guard against sleep/reconnect spikes

export const CURRENCY_OPTIONS = [
  'QAR',
  'USD',
  'EUR',
  'GBP',
  'SAR',
  'AED',
  'KWD',
  'BHD',
  'OMR',
  'INR',
  'PKR',
  'PHP',
];

export const DEFAULT_FUEL_SETTINGS: FuelSettings = {
  pricePerLiter: 2.0, // Default 2.00 QAR/L (exact Double)
  currency: 'QAR',
  fuelCalcMode: 'pid_01_5e',
  fuelCalibrationFactor: 1.0,
  movingThresholdKmh: 3.0,
  debugTelemetryEnabled: false,
};

/**
 * Decimal HALF_UP rounding for UI display ONLY.
 * Avoids IEEE-754 half-to-even or 1.005 -> "1.00" errors.
 */
export function roundHalfUp(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, Math.max(0, Math.floor(decimals)));
  const sign = value < 0 ? -1 : 1;
  return (sign * Math.floor(Math.abs(value) * factor + 0.5 + 1e-12)) / factor;
}

export function formatHalfUp(value: number, decimals = 2): string {
  return roundHalfUp(value, decimals).toFixed(decimals);
}

export function clampCalibrationFactor(raw: number): number {
  if (!Number.isFinite(raw)) return 1.0;
  return Math.min(1.5, Math.max(0.5, raw));
}

export function sanitizeFuelRateSample(
  mode: FuelCalcMode,
  obdFuelRateLph: number | null,
  pid015eSupported: boolean,
  mafGps: number | null,
  stftPct: number | null,
  ltftPct: number | null,
  rpm: number | null,
  speedKmh: number,
  driveMode: 'SPORT' | 'NORMAL' | 'ECO'
): { baseRateLph: number; source: FuelDataSource } {
  const modeFactor = driveMode === 'SPORT' ? 1.14 : driveMode === 'ECO' ? 0.9 : 1.0;

  // Mode A: OBD Fuel Flow PID 01 5E (direct ECU reading, L/h)
  if (
    mode === 'pid_01_5e' &&
    pid015eSupported &&
    typeof obdFuelRateLph === 'number' &&
    Number.isFinite(obdFuelRateLph) &&
    obdFuelRateLph >= 0 &&
    obdFuelRateLph <= 180
  ) {
    return { baseRateLph: obdFuelRateLph, source: 'obd_pid' };
  }

  // Also accept direct valid OBD fuel rate if PID reported without explicit flag
  if (
    mode === 'pid_01_5e' &&
    typeof obdFuelRateLph === 'number' &&
    Number.isFinite(obdFuelRateLph) &&
    obdFuelRateLph > 0 &&
    obdFuelRateLph <= 180
  ) {
    return { baseRateLph: obdFuelRateLph, source: 'obd_pid' };
  }

  // Mode B: MAF (g/s) + Fuel Trims (STFT/LTFT) formula
  if (typeof mafGps === 'number' && Number.isFinite(mafGps) && mafGps > 0 && mafGps <= 400) {
    const safeStft =
      typeof stftPct === 'number' && Number.isFinite(stftPct)
        ? Math.min(35, Math.max(-35, stftPct))
        : 0;
    const safeLtft =
      typeof ltftPct === 'number' && Number.isFinite(ltftPct)
        ? Math.min(35, Math.max(-35, ltftPct))
        : 0;
    const trimMultiplier = Math.min(1.5, Math.max(0.5, 1 + (safeStft + safeLtft) / 100));
    const fuelGramsPerSec = (mafGps / PETROL_STOICH_AFR) * trimMultiplier;
    const rateLph = (fuelGramsPerSec / PETROL_DENSITY_G_PER_L) * 3600;
    if (Number.isFinite(rateLph) && rateLph >= 0) {
      return { baseRateLph: rateLph, source: 'maf_trim' };
    }
  }

  // Idle-floor fallback when engine RPM > 0 and MAF/PID missing
  if (typeof rpm === 'number' && Number.isFinite(rpm) && rpm > 0) {
    const rpmScale = Math.max(0.75, Math.min(4.5, rpm / 750));
    return { baseRateLph: IDLE_FLOOR_FUEL_LPH * rpmScale * (speedKmh >= 3 ? 1.3 : 1.0), source: 'idle_floor' };
  }

  // Safe speed-based fallback estimate for Camry 2.5L when no ECU PIDs are connected yet
  const v = Number.isFinite(speedKmh) ? Math.max(0, speedKmh) : 0;
  if (v < 3) {
    return { baseRateLph: IDLE_FLOOR_FUEL_LPH * modeFactor, source: 'estimated' };
  }
  const baseLPer100 =
    v < 35
      ? 11.4 - (v / 35) * 2.8
      : v < 95
      ? 8.6 - ((v - 35) / 60) * 2.1
      : 6.5 + Math.pow((v - 95) / 45, 1.45) * 2.4;
  return {
    baseRateLph: Math.max(IDLE_FLOOR_FUEL_LPH, (baseLPer100 * v) / 100) * modeFactor,
    source: 'estimated',
  };
}

export function loadFuelSettings(): FuelSettings {
  try {
    const raw = localStorage.getItem(FUEL_SETTINGS_KEY);
    if (!raw) return DEFAULT_FUEL_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<FuelSettings> & {
      fuelPricePerLiterQar?: number;
    };
    const rawPrice =
      typeof parsed.fuelPricePerLiterQar === 'number'
        ? parsed.fuelPricePerLiterQar
        : parsed.pricePerLiter;
    const price =
      typeof rawPrice === 'number' && Number.isFinite(rawPrice) && rawPrice >= 0
        ? rawPrice
        : DEFAULT_FUEL_SETTINGS.pricePerLiter;
    const currency =
      typeof parsed.currency === 'string' && parsed.currency.trim().length > 0
        ? parsed.currency.trim().toUpperCase().slice(0, 6)
        : DEFAULT_FUEL_SETTINGS.currency;
    const fuelCalcMode: FuelCalcMode =
      parsed.fuelCalcMode === 'maf_trim' ? 'maf_trim' : 'pid_01_5e';
    const fuelCalibrationFactor =
      typeof parsed.fuelCalibrationFactor === 'number'
        ? clampCalibrationFactor(parsed.fuelCalibrationFactor)
        : 1.0;
    const movingThresholdKmh =
      typeof parsed.movingThresholdKmh === 'number' &&
      Number.isFinite(parsed.movingThresholdKmh) &&
      parsed.movingThresholdKmh >= 0.5 &&
      parsed.movingThresholdKmh <= 20
        ? parsed.movingThresholdKmh
        : 3.0;
    return {
      pricePerLiter: price,
      currency,
      fuelCalcMode,
      fuelCalibrationFactor,
      movingThresholdKmh,
      debugTelemetryEnabled: Boolean(parsed.debugTelemetryEnabled),
    };
  } catch {
    return DEFAULT_FUEL_SETTINGS;
  }
}

export function saveFuelSettings(settings: FuelSettings): void {
  const payload = {
    ...settings,
    fuelPricePerLiterQar: settings.pricePerLiter,
  };
  const json = JSON.stringify(payload);
  try {
    localStorage.setItem(FUEL_SETTINGS_KEY, json);
  } catch {
    // Ignore storage quota errors
  }
  try {
    const bridge = (window as { IgnisNativeBridge?: { saveFuelSettingsJson?: (s: string) => void } })
      .IgnisNativeBridge;
    bridge?.saveFuelSettingsJson?.(json);
  } catch {
    // Non-Android host
  }
}

export function loadDriveHistory(): DriveHistoryEntry[] {
  try {
    const raw = localStorage.getItem(FUEL_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is DriveHistoryEntry =>
          item &&
          typeof item.id === 'string' &&
          typeof item.endedAt === 'number' &&
          typeof item.litersUsed === 'number' &&
          Number.isFinite(item.litersUsed)
      )
      .sort((a, b) => b.endedAt - a.endedAt);
  } catch {
    return [];
  }
}

export function saveDriveHistory(entries: DriveHistoryEntry[]): void {
  try {
    localStorage.setItem(FUEL_HISTORY_KEY, JSON.stringify(entries.slice(0, 500)));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadActiveDrive(): ActiveDriveSnapshot | null {
  try {
    const raw = localStorage.getItem(ACTIVE_DRIVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveDriveSnapshot>;
    const hasExactMs =
      typeof parsed.driveTimeMs === 'number' &&
      Number.isFinite(parsed.driveTimeMs) &&
      typeof parsed.stopTimeMs === 'number' &&
      Number.isFinite(parsed.stopTimeMs);
    const hasLegacySec =
      typeof parsed.driveSec === 'number' &&
      Number.isFinite(parsed.driveSec) &&
      typeof parsed.stopSec === 'number' &&
      Number.isFinite(parsed.stopSec);
    if (!hasExactMs && !hasLegacySec) return null;

    const driveTimeMs = hasExactMs
      ? Math.max(0, parsed.driveTimeMs!)
      : Math.max(0, parsed.driveSec! * 1000);
    const stopTimeMs = hasExactMs
      ? Math.max(0, parsed.stopTimeMs!)
      : Math.max(0, parsed.stopSec! * 1000);
    const rawLiters =
      typeof parsed.tripFuelLitersExact === 'number' && Number.isFinite(parsed.tripFuelLitersExact)
        ? parsed.tripFuelLitersExact
        : typeof parsed.litersUsed === 'number' && Number.isFinite(parsed.litersUsed)
        ? parsed.litersUsed
        : 0;
    const tripFuelLitersExact = Math.max(0, rawLiters);

    return {
      tripId: typeof parsed.tripId === 'string' && parsed.tripId ? parsed.tripId : `trip-${Date.now()}`,
      startedAt:
        typeof parsed.startedAt === 'number' && Number.isFinite(parsed.startedAt)
          ? parsed.startedAt
          : Date.now(),
      driveTimeMs,
      stopTimeMs,
      tripFuelLitersExact,
      driveSec: Math.floor(driveTimeMs / 1000),
      stopSec: Math.floor(stopTimeMs / 1000),
      litersUsed: tripFuelLitersExact,
      fuelSource: parsed.fuelSource,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveActiveDrive(snapshot: ActiveDriveSnapshot): void {
  const safe: ActiveDriveSnapshot = {
    ...snapshot,
    driveTimeMs: Number.isFinite(snapshot.driveTimeMs) ? Math.max(0, snapshot.driveTimeMs) : 0,
    stopTimeMs: Number.isFinite(snapshot.stopTimeMs) ? Math.max(0, snapshot.stopTimeMs) : 0,
    tripFuelLitersExact: Number.isFinite(snapshot.tripFuelLitersExact)
      ? Math.max(0, snapshot.tripFuelLitersExact)
      : 0,
    driveSec: Math.floor(Math.max(0, snapshot.driveTimeMs) / 1000),
    stopSec: Math.floor(Math.max(0, snapshot.stopTimeMs) / 1000),
    litersUsed: Number.isFinite(snapshot.tripFuelLitersExact)
      ? Math.max(0, snapshot.tripFuelLitersExact)
      : 0,
  };
  const json = JSON.stringify(safe);
  try {
    localStorage.setItem(ACTIVE_DRIVE_KEY, json);
  } catch {
    // Ignore storage errors
  }
  try {
    const bridge = (window as { IgnisNativeBridge?: { saveActiveTripJson?: (s: string) => void } })
      .IgnisNativeBridge;
    bridge?.saveActiveTripJson?.(json);
  } catch {
    // Non-Android host
  }
}

export function clearActiveDrive(): void {
  try {
    localStorage.removeItem(ACTIVE_DRIVE_KEY);
  } catch {
    // Ignore storage errors
  }
  try {
    const bridge = (window as { IgnisNativeBridge?: { saveActiveTripJson?: (s: string) => void } })
      .IgnisNativeBridge;
    bridge?.saveActiveTripJson?.('');
  } catch {
    // Non-Android host
  }
}

/**
 * Formats milliseconds or seconds cleanly and consistently:
 * - Under 1 hour: MM:SS (e.g. "04:12")
 * - 1 hour or more: HH:MM:SS (e.g. "01:18:45")
 */
export function formatElapsedMs(totalMs: number): string {
  const totalSec = Number.isFinite(totalMs) ? Math.max(0, Math.floor(totalMs / 1000)) : 0;
  return formatSplitTimer(totalSec);
}

export function formatSplitTimer(totalSeconds: number): string {
  const s = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(rem).padStart(
      2,
      '0'
    )}`;
  }
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function formatMinutesReadable(totalSeconds: number): string {
  const s = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  if (s < 60) return `${s}s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

export function formatMoney(amount: number, currency: string): string {
  return `${formatHalfUp(amount, 2)} ${currency}`;
}

function dayStart(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function startOfWeekMonday(d: Date): Date {
  const base = dayStart(d);
  const dow = base.getDay();
  const diff = dow === 0 ? -6 : 1 - dow;
  base.setDate(base.getDate() + diff);
  return base;
}

export function aggregateFuelReport(
  entries: DriveHistoryEntry[],
  period: ReportPeriod,
  now = new Date()
): ReportBucket[] {
  if (period === 'daily') {
    const today = dayStart(now);
    const buckets: ReportBucket[] = [];
    for (let i = 6; i >= 0; i--) {
      const dt = new Date(today);
      dt.setDate(today.getDate() - i);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
        dt.getDate()
      ).padStart(2, '0')}`;
      buckets.push({
        key,
        label: dt.toLocaleDateString([], { weekday: 'short' }),
        sublabel: dt.toLocaleDateString([], { day: 'numeric', month: 'short' }),
        liters: 0,
        cost: 0,
        driveSec: 0,
        stopSec: 0,
        drives: 0,
      });
    }
    const map = new Map(buckets.map((b) => [b.key, b]));
    for (const e of entries) {
      const dt = new Date(e.endedAt);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
        dt.getDate()
      ).padStart(2, '0')}`;
      const bucket = map.get(key);
      if (bucket) {
        bucket.liters += e.litersUsed;
        bucket.cost += e.cost;
        bucket.driveSec += e.driveSec;
        bucket.stopSec += e.stopSec;
        bucket.drives += 1;
      }
    }
    return buckets;
  }

  if (period === 'weekly') {
    const thisMonday = startOfWeekMonday(now);
    const buckets: ReportBucket[] = [];
    for (let i = 7; i >= 0; i--) {
      const ws = new Date(thisMonday);
      ws.setDate(thisMonday.getDate() - i * 7);
      const key = `${ws.getFullYear()}-${String(ws.getMonth() + 1).padStart(2, '0')}-${String(
        ws.getDate()
      ).padStart(2, '0')}`;
      const we = new Date(ws);
      we.setDate(ws.getDate() + 6);
      buckets.push({
        key,
        label: i === 0 ? 'This wk' : ws.toLocaleDateString([], { day: 'numeric', month: 'short' }),
        sublabel: `${ws.toLocaleDateString([], { day: 'numeric', month: 'short' })} – ${we.toLocaleDateString(
          [],
          { day: 'numeric', month: 'short' }
        )}`,
        liters: 0,
        cost: 0,
        driveSec: 0,
        stopSec: 0,
        drives: 0,
      });
    }
    const map = new Map(buckets.map((b) => [b.key, b]));
    for (const e of entries) {
      const ws = startOfWeekMonday(new Date(e.endedAt));
      const key = `${ws.getFullYear()}-${String(ws.getMonth() + 1).padStart(2, '0')}-${String(
        ws.getDate()
      ).padStart(2, '0')}`;
      const bucket = map.get(key);
      if (bucket) {
        bucket.liters += e.litersUsed;
        bucket.cost += e.cost;
        bucket.driveSec += e.driveSec;
        bucket.stopSec += e.stopSec;
        bucket.drives += 1;
      }
    }
    return buckets;
  }

  const year = now.getFullYear();
  const buckets: ReportBucket[] = [];
  for (let m = 0; m < 12; m++) {
    const dt = new Date(year, m, 1);
    buckets.push({
      key: `${year}-${String(m + 1).padStart(2, '0')}`,
      label: dt.toLocaleDateString([], { month: 'short' }),
      sublabel: dt.toLocaleDateString([], { month: 'long', year: 'numeric' }),
      liters: 0,
      cost: 0,
      driveSec: 0,
      stopSec: 0,
      drives: 0,
    });
  }
  const map = new Map(buckets.map((b) => [b.key, b]));
  for (const e of entries) {
    const dt = new Date(e.endedAt);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    const bucket = map.get(key);
    if (bucket) {
      bucket.liters += e.litersUsed;
      bucket.cost += e.cost;
      bucket.driveSec += e.driveSec;
      bucket.stopSec += e.stopSec;
      bucket.drives += 1;
    }
  }
  return buckets;
}

export function exportDriveHistoryCsv(entries: DriveHistoryEntry[]): void {
  const header = [
    'Date',
    'Start Time',
    'End Time',
    'Drive Time',
    'Stop Time',
    'Liters Used (Exact)',
    'Price Per Liter',
    'Currency',
    'Cost (Exact)',
    'Calibration Factor',
    'Fuel Source',
    'Drive Mode',
  ];
  const rows = entries.map((e) => [
    new Date(e.endedAt).toISOString().slice(0, 10),
    new Date(e.startedAt).toLocaleTimeString([], { hour12: false }),
    new Date(e.endedAt).toLocaleTimeString([], { hour12: false }),
    formatSplitTimer(e.driveSec),
    formatSplitTimer(e.stopSec),
    e.litersUsed.toFixed(6),
    formatHalfUp(e.pricePerLiter, 2),
    e.currency,
    e.cost.toFixed(6),
    (e.fuelCalibrationFactor ?? 1).toFixed(2),
    e.fuelSource ?? 'estimated',
    e.driveMode,
  ]);
  const csv = [header, ...rows]
    .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
    .join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ignis-fuel-history-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
