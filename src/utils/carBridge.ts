export interface CarTelemetry {
  outsideTempC: number | null;
  fuelRateLph: number | null;
  speedKmh: number | null;
  source: 'car' | 'none';
  updatedAt: number | null;
}

export interface ConnectivityStatus {
  wifiConnected: boolean;
  bluetoothConnected: boolean;
}

export interface InstalledSystemApp {
  packageName: string;
  label: string;
  iconBase64?: string;
  isSystem?: boolean;
}

export interface DeviceAudioFile {
  id: string;
  name: string;
  pathOrUri: string;
  size: number;
  durationSec: number;
  mimeType: string;
  folder?: string;
}

export interface IgnisNativeBridgeApi {
  onRouteChanged?: (label: string, distanceKm: number, etaMin: number) => void;
  onNavigationStopped?: () => void;
  onGlobeTapped?: () => void;
  onBootComplete?: (playNativeFallback: boolean) => void;
  getDeviceInfo?: () => string;
  getInstalledApps?: () => string;
  listDeviceAudioFiles?: () => string;
  readDeviceAudioBase64?: (pathOrUri: string) => string;
  pickAudioFileNative?: (target: 'music' | 'startup') => boolean;
  launchApp?: (packageName: string) => boolean;
  launchAppInBounds?: (
    packageName: string,
    leftRatio: number,
    topRatio: number,
    rightRatio: number,
    bottomRatio: number
  ) => boolean;
  openWifiSettings?: () => void;
  openBluetoothSettings?: () => void;
  getConnectivityStatus?: () => string;
  getCarTelemetry?: () => string;
  getMonotonicElapsedMs?: () => number;
  saveFuelSettingsJson?: (json: string) => void;
  saveActiveTripJson?: (json: string) => void;
  openExternalNav?: (url: string) => void;
  checkForUpdatesNow?: () => void;
}

export interface MiniScreenBounds {
  leftRatio: number;
  topRatio: number;
  rightRatio: number;
  bottomRatio: number;
}

export interface VehicleTelemetryPayload {
  tempC?: number | null;
  fuelRateLph?: number | null;
  pid015eSupported?: boolean;
  speedKmh?: number | null;
  obdSpeedKmh?: number | null;
  rpm?: number | null;
  mafGps?: number | null;
  stftPct?: number | null;
  ltftPct?: number | null;
  ignitionOn?: boolean;
  monotonicMs?: number | null;
}

interface IgnisCarBridgeGlobal {
  updateVehicle: (payload: VehicleTelemetryPayload) => void;
  updateConnectivity: (payload: Partial<ConnectivityStatus>) => void;
  onCarShutdown?: () => void;
  onNativeAudioPicked?: (target: string, name: string, mimeType: string, base64Data: string) => void;
}

declare global {
  interface Window {
    IgnisNativeBridge?: IgnisNativeBridgeApi;
    IgnisCarBridge?: IgnisCarBridgeGlobal;
  }
}

export const YOUTUBE_KIDS_PACKAGE = 'com.google.android.apps.youtube.kids';
export const YOUTUBE_KIDS_WEB_URL = 'https://www.youtubekids.com/';
export const MAGIC_EARTH_PACKAGE = 'com.generalmagic.magicearth';
export const OSMAND_PACKAGES = ['net.osmand.plus', 'net.osmand'];

export function getNativeBridge(): IgnisNativeBridgeApi | null {
  if (typeof window === 'undefined') return null;
  return window.IgnisNativeBridge ?? null;
}

export function fetchDeviceAudioFiles(): {
  files: DeviceAudioFile[];
  nativeAvailable: boolean;
} {
  const bridge = getNativeBridge();
  if (!bridge?.listDeviceAudioFiles) {
    return { files: [], nativeAvailable: false };
  }
  try {
    const raw = bridge.listDeviceAudioFiles();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { files: [], nativeAvailable: true };
    const clean: DeviceAudioFile[] = parsed
      .filter((item) => item && typeof item.name === 'string' && typeof item.pathOrUri === 'string')
      .map((item, idx) => ({
        id: String(item.id || item.pathOrUri || idx),
        name: String(item.name),
        pathOrUri: String(item.pathOrUri),
        size: Number(item.size) || 0,
        durationSec: Number(item.durationSec) || 0,
        mimeType: String(item.mimeType || 'audio/mpeg'),
        folder: typeof item.folder === 'string' ? item.folder : undefined,
      }));
    return { files: clean, nativeAvailable: true };
  } catch {
    return { files: [], nativeAvailable: true };
  }
}

export function base64ToFile(base64Data: string, name: string, mimeType: string): File {
  const cleanB64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
  const binStr = window.atob(cleanB64);
  const len = binStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return new File([bytes], name, { type: mimeType || 'audio/mpeg' });
}

export function readDeviceAudioAsFile(item: DeviceAudioFile): File | null {
  const bridge = getNativeBridge();
  if (!bridge?.readDeviceAudioBase64) return null;
  try {
    const b64 = bridge.readDeviceAudioBase64(item.pathOrUri);
    if (!b64 || b64.length < 16) return null;
    return base64ToFile(b64, item.name, item.mimeType || 'audio/mpeg');
  } catch {
    return null;
  }
}

export function triggerNativeAudioPicker(target: 'music' | 'startup'): boolean {
  const bridge = getNativeBridge();
  if (!bridge?.pickAudioFileNative) return false;
  try {
    return Boolean(bridge.pickAudioFileNative(target));
  } catch {
    return false;
  }
}

export function fetchInstalledSystemApps(): {
  apps: InstalledSystemApp[];
  nativeAvailable: boolean;
} {
  const bridge = getNativeBridge();
  if (!bridge?.getInstalledApps) {
    return { apps: [], nativeAvailable: false };
  }
  try {
    const raw = bridge.getInstalledApps();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { apps: [], nativeAvailable: true };
    const clean: InstalledSystemApp[] = parsed
      .filter((item) => item && typeof item.packageName === 'string' && typeof item.label === 'string')
      .map((item) => ({
        packageName: item.packageName as string,
        label: item.label as string,
        iconBase64: typeof item.iconBase64 === 'string' ? item.iconBase64 : undefined,
        isSystem: Boolean(item.isSystem),
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
    return { apps: clean, nativeAvailable: true };
  } catch {
    return { apps: [], nativeAvailable: true };
  }
}

export function launchInstalledApp(packageName: string): boolean {
  const bridge = getNativeBridge();
  if (bridge?.launchApp) {
    try {
      return Boolean(bridge.launchApp(packageName));
    } catch {
      return false;
    }
  }
  return false;
}

export function readConnectivityStatus(): ConnectivityStatus {
  const bridge = getNativeBridge();
  if (bridge?.getConnectivityStatus) {
    try {
      const parsed = JSON.parse(bridge.getConnectivityStatus()) as Partial<ConnectivityStatus>;
      return {
        wifiConnected: Boolean(parsed.wifiConnected),
        bluetoothConnected: Boolean(parsed.bluetoothConnected),
      };
    } catch {
      // Fall through to browser detection
    }
  }
  return {
    wifiConnected: typeof navigator !== 'undefined' ? navigator.onLine !== false : false,
    bluetoothConnected: false,
  };
}

export function openWifiScreen(): boolean {
  const bridge = getNativeBridge();
  if (bridge?.openWifiSettings) {
    try {
      bridge.openWifiSettings();
      return true;
    } catch {
      // Fall through
    }
  }
  return false;
}

export function openBluetoothScreen(): boolean {
  const bridge = getNativeBridge();
  if (bridge?.openBluetoothSettings) {
    try {
      bridge.openBluetoothSettings();
      return true;
    } catch {
      // Fall through
    }
  }
  return false;
}

/**
 * Launches the native YouTube Kids app installed on the Android head unit.
 * When mini-screen bounds are supplied and the head unit supports Android Freeform /
 * Multi-Window mode, Android opens YouTube Kids directly inside that mini-screen box.
 */
export function launchYouTubeKidsApp(bounds?: MiniScreenBounds): 'freeform' | 'native' | 'intent' | 'web' {
  const bridge = getNativeBridge();
  if (bounds && bridge?.launchAppInBounds) {
    try {
      const ok = bridge.launchAppInBounds(
        YOUTUBE_KIDS_PACKAGE,
        bounds.leftRatio,
        bounds.topRatio,
        bounds.rightRatio,
        bounds.bottomRatio
      );
      if (ok) return 'freeform';
    } catch {
      // Fall through to standard launch
    }
  }

  if (bridge?.launchApp) {
    try {
      const ok = bridge.launchApp(YOUTUBE_KIDS_PACKAGE);
      if (ok) return 'native';
    } catch {
      // Fall through
    }
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isAndroid = /android/i.test(ua);
  if (isAndroid) {
    const intentUrl = `intent://#Intent;package=${YOUTUBE_KIDS_PACKAGE};scheme=https;S.browser_fallback_url=${encodeURIComponent(
      YOUTUBE_KIDS_WEB_URL
    )};end;`;
    window.location.href = intentUrl;
    return 'intent';
  }

  window.open(YOUTUBE_KIDS_WEB_URL, '_blank', 'noopener,noreferrer');
  return 'web';
}

/**
 * Attempts to launch an offline turn-by-turn navigation companion (Magic Earth or OsmAnd)
 * directly on the Android head unit, falling back to a standard geo: intent.
 */
export function launchOfflineNavApp(
  provider: 'magic-earth' | 'osmand',
  lat: number,
  lng: number,
  query?: string | null
): 'native' | 'geo' {
  const bridge = getNativeBridge();
  const packages =
    provider === 'magic-earth' ? [MAGIC_EARTH_PACKAGE] : OSMAND_PACKAGES;

  if (bridge?.launchApp) {
    for (const pkg of packages) {
      try {
        if (bridge.launchApp(pkg)) {
          return 'native';
        }
      } catch {
        // Try next package or geo: fallback
      }
    }
  }

  const encoded = query ? encodeURIComponent(query) : '';
  const geoUrl = `geo:${lat},${lng}${encoded ? `?q=${encoded}` : ''}`;
  window.location.href = geoUrl;
  return 'geo';
}

/**
 * Estimates realistic instantaneous fuel consumption rate (L/hour) for a
 * Toyota Camry 2.5L based on live speed (km/h) and drive mode when the vehicle
 * CANBUS/OBD fuel-rate PID isn't reporting directly.
 */
export function estimateFuelRateLph(
  speedKmh: number,
  driveMode: 'SPORT' | 'NORMAL' | 'ECO'
): number {
  const modeFactor = driveMode === 'SPORT' ? 1.14 : driveMode === 'ECO' ? 0.9 : 1.0;
  const v = Math.max(0, speedKmh);
  if (v < 2) {
    // Idle 2.5L engine burn ~0.80 L/h
    return 0.8 * modeFactor;
  }
  // Approximate fuel economy (L/100km): higher in slow traffic, lowest around 80-95 km/h, rising at highway speeds
  const baseLPer100 =
    v < 35
      ? 11.4 - (v / 35) * 2.8
      : v < 95
      ? 8.6 - ((v - 35) / 60) * 2.1
      : 6.5 + Math.pow((v - 95) / 45, 1.45) * 2.4;

  const lph = (baseLPer100 * v) / 100;
  return Math.max(0.8, lph) * modeFactor;
}
