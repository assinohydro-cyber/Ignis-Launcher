export interface FuelSettings {
  pricePerLiter: number;
  currency: string;
}

export interface DriveHistoryEntry {
  id: string;
  startedAt: number;
  endedAt: number;
  driveSec: number;
  stopSec: number;
  litersUsed: number;
  cost: number;
  currency: string;
  pricePerLiter: number;
  driveMode: 'SPORT' | 'NORMAL' | 'ECO';
}

export interface ActiveDriveSnapshot {
  startedAt: number;
  driveSec: number;
  stopSec: number;
  litersUsed: number;
  savedAt: number;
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
  pricePerLiter: 2.1, // Typical Qatar Super 95 price (QAR/L)
  currency: 'QAR',
};

export function loadFuelSettings(): FuelSettings {
  try {
    const raw = localStorage.getItem(FUEL_SETTINGS_KEY);
    if (!raw) return DEFAULT_FUEL_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<FuelSettings>;
    const price =
      typeof parsed.pricePerLiter === 'number' &&
      Number.isFinite(parsed.pricePerLiter) &&
      parsed.pricePerLiter >= 0
        ? parsed.pricePerLiter
        : DEFAULT_FUEL_SETTINGS.pricePerLiter;
    const currency =
      typeof parsed.currency === 'string' && parsed.currency.trim().length > 0
        ? parsed.currency.trim().toUpperCase().slice(0, 6)
        : DEFAULT_FUEL_SETTINGS.currency;
    return { pricePerLiter: price, currency };
  } catch {
    return DEFAULT_FUEL_SETTINGS;
  }
}

export function saveFuelSettings(settings: FuelSettings): void {
  try {
    localStorage.setItem(FUEL_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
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
          typeof item.litersUsed === 'number'
      )
      .sort((a, b) => b.endedAt - a.endedAt);
  } catch {
    return [];
  }
}

export function saveDriveHistory(entries: DriveHistoryEntry[]): void {
  try {
    // Keep up to 500 drives safely inside localStorage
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
    if (
      typeof parsed.startedAt !== 'number' ||
      typeof parsed.driveSec !== 'number' ||
      typeof parsed.stopSec !== 'number' ||
      typeof parsed.litersUsed !== 'number'
    ) {
      return null;
    }
    return {
      startedAt: parsed.startedAt,
      driveSec: Math.max(0, parsed.driveSec),
      stopSec: Math.max(0, parsed.stopSec),
      litersUsed: Math.max(0, parsed.litersUsed),
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveActiveDrive(snapshot: ActiveDriveSnapshot): void {
  try {
    localStorage.setItem(ACTIVE_DRIVE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage errors
  }
}

export function clearActiveDrive(): void {
  try {
    localStorage.removeItem(ACTIVE_DRIVE_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Formats seconds cleanly for compact dashboard cells:
 * - Under 1 hour: MM:SS (e.g. "04:12")
 * - 1 hour or more: H:MMh (e.g. "1:18h")
 */
export function formatSplitTimer(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  if (s >= 3600) {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return `${h}:${String(m).padStart(2, '0')}h`;
  }
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function formatMinutesReadable(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  if (s < 60) return `${s}s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

export function formatMoney(amount: number, currency: string): string {
  return `${amount.toFixed(2)} ${currency}`;
}

function dayStart(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function startOfWeekMonday(d: Date): Date {
  const base = dayStart(d);
  const dow = base.getDay(); // 0 = Sun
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

  // Yearly: all 12 months of the current year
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
    'Drive Seconds',
    'Stop Seconds',
    'Liters Used',
    'Price Per Liter',
    'Currency',
    'Cost',
    'Drive Mode',
  ];
  const rows = entries.map((e) => [
    new Date(e.endedAt).toISOString().slice(0, 10),
    new Date(e.startedAt).toLocaleTimeString([], { hour12: false }),
    new Date(e.endedAt).toLocaleTimeString([], { hour12: false }),
    String(Math.round(e.driveSec)),
    String(Math.round(e.stopSec)),
    e.litersUsed.toFixed(3),
    e.pricePerLiter.toFixed(2),
    e.currency,
    e.cost.toFixed(2),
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
