export const OFFLINE_TILE_CACHE = 'ignis-offline-maps-v1';
const META_STORAGE_KEY = 'ignis-offline-map-packs-v1';

export interface OfflineCountryPack {
  id: string;
  name: string;
  region: string;
  bbox: [number, number, number, number]; // [minLng, minLat, maxLng, maxLat]
  center: [number, number]; // [lng, lat]
  bundled?: boolean;
  minZoom: number;
  maxZoom: number;
  estMb: string;
}

export interface StoredPackState {
  status: 'installed' | 'none';
  tilesCount: number;
  bytesApprox: number;
  updatedAt: number;
}

export const OFFLINE_COUNTRY_CATALOG: OfflineCountryPack[] = [
  {
    id: 'qatar',
    name: 'Qatar',
    region: 'Gulf · Default 3D',
    bbox: [50.75, 24.55, 51.68, 26.2],
    center: [51.5295, 25.3186],
    bundled: true,
    minZoom: 8,
    maxZoom: 12,
    estMb: 'Bundled 3D',
  },
  {
    id: 'uae',
    name: 'United Arab Emirates',
    region: 'Gulf',
    bbox: [51.5, 22.63, 56.38, 26.08],
    center: [55.2708, 25.2048],
    minZoom: 7,
    maxZoom: 11,
    estMb: '~14 MB',
  },
  {
    id: 'saudi',
    name: 'Saudi Arabia (Eastern & Central)',
    region: 'Gulf',
    bbox: [46.3, 24.2, 50.4, 26.9],
    center: [46.6753, 24.7136],
    minZoom: 7,
    maxZoom: 10,
    estMb: '~16 MB',
  },
  {
    id: 'bahrain',
    name: 'Bahrain',
    region: 'Gulf',
    bbox: [50.42, 25.79, 50.82, 26.32],
    center: [50.5577, 26.0667],
    minZoom: 9,
    maxZoom: 12,
    estMb: '~6 MB',
  },
  {
    id: 'kuwait',
    name: 'Kuwait',
    region: 'Gulf',
    bbox: [46.55, 28.52, 48.55, 30.1],
    center: [47.9774, 29.3759],
    minZoom: 8,
    maxZoom: 11,
    estMb: '~9 MB',
  },
  {
    id: 'oman',
    name: 'Oman (Muscat Coast)',
    region: 'Gulf',
    bbox: [56.2, 22.4, 59.85, 24.5],
    center: [58.3829, 23.588],
    minZoom: 7,
    maxZoom: 10,
    estMb: '~11 MB',
  },
  {
    id: 'jordan',
    name: 'Jordan',
    region: 'Middle East',
    bbox: [34.95, 29.18, 39.3, 33.37],
    center: [35.9284, 31.9454],
    minZoom: 7,
    maxZoom: 10,
    estMb: '~10 MB',
  },
  {
    id: 'egypt',
    name: 'Egypt (Cairo & Delta)',
    region: 'Middle East',
    bbox: [29.6, 29.7, 32.6, 31.65],
    center: [31.2357, 30.0444],
    minZoom: 7,
    maxZoom: 10,
    estMb: '~12 MB',
  },
  {
    id: 'turkey',
    name: 'Turkey (Istanbul)',
    region: 'Europe / Asia',
    bbox: [28.4, 40.75, 29.65, 41.35],
    center: [28.9784, 41.0082],
    minZoom: 8,
    maxZoom: 11,
    estMb: '~10 MB',
  },
  {
    id: 'uk',
    name: 'United Kingdom (London)',
    region: 'Europe',
    bbox: [-0.6, 51.25, 0.35, 51.72],
    center: [-0.1276, 51.5072],
    minZoom: 8,
    maxZoom: 11,
    estMb: '~11 MB',
  },
  {
    id: 'india',
    name: 'India (Delhi NCR)',
    region: 'Asia',
    bbox: [76.8, 28.25, 77.65, 28.95],
    center: [77.209, 28.6139],
    minZoom: 8,
    maxZoom: 11,
    estMb: '~10 MB',
  },
  {
    id: 'pakistan',
    name: 'Pakistan (Lahore & Islamabad)',
    region: 'Asia',
    bbox: [72.7, 31.3, 74.6, 33.9],
    center: [74.3587, 31.5204],
    minZoom: 7,
    maxZoom: 10,
    estMb: '~11 MB',
  },
  {
    id: 'philippines',
    name: 'Philippines (Metro Manila)',
    region: 'Asia',
    bbox: [120.75, 14.25, 121.35, 14.9],
    center: [120.9842, 14.5995],
    minZoom: 8,
    maxZoom: 11,
    estMb: '~9 MB',
  },
];

export function loadStoredPackStates(): Record<string, StoredPackState> {
  const base: Record<string, StoredPackState> = {
    qatar: {
      status: 'installed',
      tilesCount: 7306,
      bytesApprox: 1248993,
      updatedAt: Date.now(),
    },
  };
  try {
    const raw = window.localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Record<string, StoredPackState>;
    return { ...base, ...parsed, qatar: parsed.qatar?.status === 'installed' ? parsed.qatar : base.qatar };
  } catch {
    return base;
  }
}

export function saveStoredPackStates(states: Record<string, StoredPackState>): void {
  try {
    window.localStorage.setItem(META_STORAGE_KEY, JSON.stringify(states));
  } catch {
    // Ignore quota errors
  }
}

function lngToTileX(lng: number, z: number): number {
  return Math.floor(((lng + 180) / 360) * Math.pow(2, z));
}

function latToTileY(lat: number, z: number): number {
  const rad = (lat * Math.PI) / 180;
  return Math.floor(
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * Math.pow(2, z)
  );
}

function buildTileList(bbox: [number, number, number, number], minZ: number, maxZ: number): Array<{ z: number; x: number; y: number }> {
  const [minLng, minLat, maxLng, maxLat] = bbox;
  const tiles: Array<{ z: number; x: number; y: number }> = [];
  for (let z = minZ; z <= maxZ; z++) {
    const x1 = lngToTileX(minLng, z);
    const x2 = lngToTileX(maxLng, z);
    const y1 = latToTileY(maxLat, z);
    const y2 = latToTileY(minLat, z);
    for (let x = x1; x <= x2; x++) {
      for (let y = y1; y <= y2; y++) {
        tiles.push({ z, x, y });
        if (tiles.length >= 160) return tiles; // Keep downloads fast & safe for head-unit storage
      }
    }
  }
  return tiles;
}

export async function downloadCountryOfflinePack(
  pack: OfflineCountryPack,
  onProgress: (done: number, total: number, bytes: number) => void,
  signal?: AbortSignal
): Promise<StoredPackState> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    throw new Error('Offline storage unavailable in this browser');
  }

  // Fetch live OpenFreeMap TileJSON so cached tile URLs match the current vector planet release
  let tileTemplate = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
  try {
    const tjRes = await fetch('https://tiles.openfreemap.org/planet', { signal });
    if (tjRes.ok) {
      const tj = (await tjRes.json()) as { tiles?: string[] };
      if (tj.tiles?.[0]) {
        tileTemplate = tj.tiles[0];
      }
    }
  } catch {
    // Fallback to Esri template if planet TileJSON unreachable
  }

  const coords = buildTileList(pack.bbox, pack.minZoom, pack.maxZoom);
  const cache = await window.caches.open(OFFLINE_TILE_CACHE);

  let done = 0;
  let bytes = 0;
  let savedCount = 0;
  const concurrency = 6;

  const queue = [...coords];
  const worker = async () => {
    while (queue.length > 0 && !signal?.aborted) {
      const item = queue.shift();
      if (!item) break;
      const url = tileTemplate
        .replace('{z}', String(item.z))
        .replace('{x}', String(item.x))
        .replace('{y}', String(item.y));
      try {
        const res = await fetch(url, { signal, mode: 'cors' });
        if (res.ok) {
          const clone = res.clone();
          const buf = await clone.arrayBuffer();
          bytes += buf.byteLength;
          await cache.put(url, res);
          savedCount += 1;
        }
      } catch {
        // Skip individual failed tiles
      } finally {
        done += 1;
        onProgress(done, coords.length, bytes);
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, coords.length) }, () => worker()));

  if (signal?.aborted) {
    throw new Error('Download cancelled');
  }

  // Also ensure the OpenFreeMap bright morning style JSON & TileJSON are cached for offline boot
  try {
    const styleRes = await fetch('https://tiles.openfreemap.org/styles/bright');
    if (styleRes.ok) await cache.put('https://tiles.openfreemap.org/styles/bright', styleRes);
    const tjRes = await fetch('https://tiles.openfreemap.org/planet');
    if (tjRes.ok) await cache.put('https://tiles.openfreemap.org/planet', tjRes);
  } catch {
    // Non-blocking
  }

  return {
    status: savedCount > 0 ? 'installed' : 'none',
    tilesCount: savedCount,
    bytesApprox: bytes,
    updatedAt: Date.now(),
  };
}

export async function removeCountryOfflinePack(
  packId: string,
  states: Record<string, StoredPackState>
): Promise<Record<string, StoredPackState>> {
  const next = { ...states };
  if (packId === 'qatar') {
    // Qatar bundled 3D map always remains available offline
    return next;
  }
  delete next[packId];
  saveStoredPackStates(next);
  return next;
}

export function formatPackSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export interface OfflineGeoJsonFeature {
  type: 'Feature';
  properties?: {
    k?: string;
    c?: number;
    h?: number;
    n?: string;
    [key: string]: unknown;
  };
  geometry: {
    type: 'Point' | 'LineString' | 'Polygon' | 'MultiLineString' | 'MultiPolygon';
    coordinates: unknown;
  };
}

export interface OfflineGeoJsonCollection {
  type: 'FeatureCollection';
  features: OfflineGeoJsonFeature[];
}

export interface OfflineLandmark {
  name: string;
  lat: number;
  lng: number;
}

export const EMPTY_GEOJSON: OfflineGeoJsonCollection = {
  type: 'FeatureCollection',
  features: [],
};

// Built-in fallback landmarks so offline search & labels work even before JSON finishes parsing
export const DEFAULT_QATAR_LANDMARKS: OfflineLandmark[] = [
  { name: 'West Bay', lat: 25.3208, lng: 51.5295 },
  { name: 'Doha Corniche', lat: 25.3036, lng: 51.5332 },
  { name: 'The Pearl-Qatar', lat: 25.3688, lng: 51.5515 },
  { name: 'Lusail Marina', lat: 25.3982, lng: 51.521 },
  { name: 'Souq Waqif', lat: 25.2877, lng: 51.5332 },
  { name: 'Katara', lat: 25.36, lng: 51.5263 },
  { name: 'Hamad Airport', lat: 25.2609, lng: 51.6138 },
  { name: 'Mall of Qatar', lat: 25.3264, lng: 51.3489 },
  { name: 'Al Wakrah', lat: 25.1715, lng: 51.5994 },
  { name: 'Al Khor', lat: 25.6804, lng: 51.4969 },
];

let cachedQatarGeoJson: OfflineGeoJsonCollection | null = null;
let qatarLoadPromise: Promise<OfflineGeoJsonCollection | null> | null = null;

function isValidFeatureCollection(data: unknown): data is OfflineGeoJsonCollection {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as { type?: unknown; features?: unknown };
  return (
    candidate.type === 'FeatureCollection' &&
    Array.isArray(candidate.features) &&
    candidate.features.length > 0
  );
}

/**
 * Loads the bundled Qatar 3D GeoJSON on the main thread so MapLibre NEVER has
 * to fetch a relative URL from inside a blob-URL WebWorker (which silently fails
 * on Android WebView and leaves a blank white dome when offline).
 */
export async function loadQatarOfflineGeoJson(): Promise<OfflineGeoJsonCollection | null> {
  if (cachedQatarGeoJson) return cachedQatarGeoJson;
  if (qatarLoadPromise) return qatarLoadPromise;

  qatarLoadPromise = (async () => {
    const absUrl =
      typeof window !== 'undefined'
        ? new URL('./offline-maps/qatar-3d.json', window.location.href).toString()
        : '/offline-maps/qatar-3d.json';
    const candidates = Array.from(
      new Set([absUrl, './offline-maps/qatar-3d.json', '/offline-maps/qatar-3d.json'])
    );

    // 1. Try CacheStorage first (instant offline hit from Service Worker pre-cache)
    if (typeof window !== 'undefined' && 'caches' in window) {
      try {
        const mapCache = await window.caches.open(OFFLINE_TILE_CACHE);
        for (const url of candidates) {
          const hit = await mapCache.match(url);
          if (hit) {
            const parsed = await hit.json();
            if (isValidFeatureCollection(parsed)) {
              cachedQatarGeoJson = parsed;
              return parsed;
            }
          }
        }
        const anyHit = await window.caches.match(absUrl);
        if (anyHit) {
          const parsed = await anyHit.json();
          if (isValidFeatureCollection(parsed)) {
            cachedQatarGeoJson = parsed;
            return parsed;
          }
        }
      } catch {
        // Continue to direct asset fetch
      }
    }

    // 2. Main-thread fetch directly from bundled APK assets / web server
    for (const url of candidates) {
      try {
        const res = await fetch(url, { cache: 'force-cache' });
        if (!res.ok) continue;
        const parsed = await res.json();
        if (isValidFeatureCollection(parsed)) {
          cachedQatarGeoJson = parsed;
          return parsed;
        }
      } catch {
        // Try next candidate path
      }
    }

    return null;
  })().finally(() => {
    if (!cachedQatarGeoJson) {
      qatarLoadPromise = null;
    }
  });

  return qatarLoadPromise;
}

export function extractQatarLandmarks(
  geoJson: OfflineGeoJsonCollection | null
): OfflineLandmark[] {
  if (!geoJson) return DEFAULT_QATAR_LANDMARKS;
  const out: OfflineLandmark[] = [];
  for (const f of geoJson.features) {
    if (f.properties?.k === 'p' && f.geometry.type === 'Point' && typeof f.properties.n === 'string') {
      const coords = f.geometry.coordinates;
      if (
        Array.isArray(coords) &&
        coords.length >= 2 &&
        typeof coords[0] === 'number' &&
        typeof coords[1] === 'number'
      ) {
        out.push({ name: f.properties.n, lng: coords[0], lat: coords[1] });
      }
    }
  }
  return out.length > 0 ? out : DEFAULT_QATAR_LANDMARKS;
}

/**
 * Verifies actual internet reachability to the map server so head-unit Wi-Fi
 * connections without internet data do not switch the globe to a blank online style.
 */
export async function canReachOnlineMap(timeoutMs = 2600): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch('https://tiles.openfreemap.org/styles/bright', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

