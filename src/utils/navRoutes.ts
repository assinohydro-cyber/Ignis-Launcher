export interface RouteStep {
  atProgress: number; // 0..1 along route spline
  instruction: string;
  road: string;
  turn: 'straight' | 'right' | 'left' | 'arrive';
}

export interface ActiveRoute {
  label: string;
  query: string;
  distanceKm: number;
  etaMin: number;
  waypoints: Array<[number, number]>; // [x, z] on the flat half-globe map disc (radius ~1.7)
  steps: RouteStep[];
  accentHex: string;
  startLat?: number;
  startLng?: number;
  destLat?: number;
  destLng?: number;
}

export const DEFAULT_ORIGIN_COORDS = {
  lat: 25.2854,
  lng: 51.531,
};

export const QUICK_ROUTES: ActiveRoute[] = [
  {
    label: 'Doha Corniche',
    query: 'Doha Corniche, Qatar',
    distanceKm: 4.8,
    etaMin: 9,
    startLat: 25.2861,
    startLng: 51.531,
    destLat: 25.3186,
    destLng: 51.5332,
    waypoints: [
      [-1.08, 0.56],
      [-0.58, 0.36],
      [-0.08, 0.24],
      [0.24, 0.04],
      [0.36, -0.34],
      [0.44, -0.78],
    ],
    steps: [
      { atProgress: 0.0, instruction: 'Head north', road: 'Al Corniche Approach', turn: 'straight' },
      { atProgress: 0.34, instruction: 'Bear right', road: 'Corniche Promenade', turn: 'right' },
      { atProgress: 0.72, instruction: 'Keep left', road: 'Al Corniche St', turn: 'left' },
      { atProgress: 0.94, instruction: 'Arrive', road: 'Doha Corniche', turn: 'arrive' },
    ],
    accentHex: '#48c8ff',
  },
  {
    label: 'West Bay',
    query: 'West Bay, Doha, Qatar',
    distanceKm: 7.4,
    etaMin: 13,
    startLat: 25.2854,
    startLng: 51.531,
    destLat: 25.3245,
    destLng: 51.5295,
    waypoints: [
      [-1.04, 0.62],
      [-0.52, 0.34],
      [-0.06, 0.14],
      [0.18, -0.22],
      [0.28, -0.58],
      [0.42, -0.92],
    ],
    steps: [
      { atProgress: 0.0, instruction: 'Head northeast', road: 'C-Ring Rd', turn: 'straight' },
      { atProgress: 0.4, instruction: 'Turn right', road: 'Al Majlis Tuhama St', turn: 'right' },
      { atProgress: 0.76, instruction: 'Curve right', road: 'Diplomatic Area', turn: 'right' },
      { atProgress: 0.94, instruction: 'Arrive', road: 'West Bay Skyline', turn: 'arrive' },
    ],
    accentHex: '#40d4ff',
  },
  {
    label: 'Hamad Airport',
    query: 'Hamad International Airport, Doha',
    distanceKm: 14.2,
    etaMin: 19,
    startLat: 25.2854,
    startLng: 51.531,
    destLat: 25.2609,
    destLng: 51.6138,
    waypoints: [
      [-1.12, -0.18],
      [-0.58, -0.02],
      [-0.06, 0.16],
      [0.36, 0.32],
      [0.72, 0.44],
      [0.98, 0.56],
    ],
    steps: [
      { atProgress: 0.0, instruction: 'Head southeast', road: 'D-Ring Rd', turn: 'straight' },
      { atProgress: 0.36, instruction: 'Keep right', road: 'E-Ring Express', turn: 'right' },
      { atProgress: 0.7, instruction: 'Continue straight', road: 'Airport Approach', turn: 'straight' },
      { atProgress: 0.94, instruction: 'Arrive', road: 'Hamad Int. Airport', turn: 'arrive' },
    ],
    accentHex: '#38c0ff',
  },
  {
    label: 'Mall of Qatar',
    query: 'Mall of Qatar',
    distanceKm: 18.6,
    etaMin: 24,
    startLat: 25.2854,
    startLng: 51.531,
    destLat: 25.3264,
    destLng: 51.3474,
    waypoints: [
      [0.64, 0.62],
      [0.18, 0.38],
      [-0.24, 0.16],
      [-0.64, -0.08],
      [-0.96, -0.34],
      [-1.12, -0.58],
    ],
    steps: [
      { atProgress: 0.0, instruction: 'Head northwest', road: 'Salwa Rd', turn: 'straight' },
      { atProgress: 0.38, instruction: 'Exit left', road: 'Dukhan Hwy', turn: 'left' },
      { atProgress: 0.74, instruction: 'Keep straight', road: 'Al Jahhaniya', turn: 'straight' },
      { atProgress: 0.94, instruction: 'Arrive', road: 'Mall of Qatar', turn: 'arrive' },
    ],
    accentHex: '#55cbff',
  },
  {
    label: 'Lusail Marina',
    query: 'Lusail Marina Promenade, Qatar',
    distanceKm: 15.9,
    etaMin: 21,
    startLat: 25.2854,
    startLng: 51.531,
    destLat: 25.3941,
    destLng: 51.5245,
    waypoints: [
      [-0.96, 0.54],
      [-0.56, 0.24],
      [-0.14, 0.02],
      [0.12, -0.32],
      [0.24, -0.68],
      [0.16, -1.04],
    ],
    steps: [
      { atProgress: 0.0, instruction: 'Head north', road: 'Al Istiqlal St', turn: 'straight' },
      { atProgress: 0.35, instruction: 'Merge straight', road: 'Lusail Expressway', turn: 'straight' },
      { atProgress: 0.74, instruction: 'Turn left', road: 'Marina Promenade', turn: 'left' },
      { atProgress: 0.94, instruction: 'Arrive', road: 'Lusail Marina', turn: 'arrive' },
    ],
    accentHex: '#48dcff',
  },
];

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function buildRouteForLocation(label: string, query?: string): ActiveRoute {
  const normalized = label.trim().toLowerCase();
  const preset = QUICK_ROUTES.find(
    (r) =>
      r.label.toLowerCase() === normalized ||
      r.query.toLowerCase() === (query || '').trim().toLowerCase()
  );
  if (preset) return preset;

  const seed = hashString(normalized || 'destination');
  const endAngle = ((seed % 360) * Math.PI) / 180;
  const startAngle = endAngle + Math.PI * (0.85 + ((seed % 36) / 180));
  const startR = 0.88 + ((seed % 24) / 100);
  const endR = 0.92 + ((seed % 28) / 100);

  const sx = Math.cos(startAngle) * startR;
  const sz = Math.sin(startAngle) * startR;
  const ex = Math.cos(endAngle) * Math.min(1.18, endR);
  const ez = Math.sin(endAngle) * Math.min(1.18, endR);

  const perpX = -(ez - sz);
  const perpZ = ex - sx;
  const len = Math.max(0.01, Math.hypot(perpX, perpZ));
  const curveSign = seed % 2 === 0 ? 1 : -1;
  const bend = (0.26 + ((seed % 18) / 100)) * curveSign;

  const waypoints: Array<[number, number]> = [
    [sx, sz],
    [
      sx * 0.72 + ex * 0.28 + (perpX / len) * bend * 0.48,
      sz * 0.72 + ez * 0.28 + (perpZ / len) * bend * 0.48,
    ],
    [
      sx * 0.46 + ex * 0.54 + (perpX / len) * bend,
      sz * 0.46 + ez * 0.54 + (perpZ / len) * bend,
    ],
    [
      sx * 0.22 + ex * 0.78 - (perpX / len) * bend * 0.25,
      sz * 0.22 + ez * 0.78 - (perpZ / len) * bend * 0.25,
    ],
    [ex, ez],
  ];

  const distanceKm = Number((3.5 + (seed % 180) / 10).toFixed(1));
  const etaMin = Math.max(5, Math.round(distanceKm * 1.45));

  return {
    label: label.trim() || 'Destination',
    query: query?.trim() || label.trim(),
    distanceKm,
    etaMin,
    waypoints,
    steps: [
      { atProgress: 0.0, instruction: 'Head toward route', road: 'Main Avenue', turn: 'straight' },
      {
        atProgress: 0.38,
        instruction: curveSign > 0 ? 'Bear right' : 'Bear left',
        road: 'Ring Connector',
        turn: curveSign > 0 ? 'right' : 'left',
      },
      {
        atProgress: 0.72,
        instruction: curveSign > 0 ? 'Turn left' : 'Turn right',
        road: 'Approach Rd',
        turn: curveSign > 0 ? 'left' : 'right',
      },
      { atProgress: 0.94, instruction: 'Arrive', road: label.trim(), turn: 'arrive' },
    ],
    accentHex: '#48c8ff',
  };
}

export function getActiveStep(route: ActiveRoute, progress: number): RouteStep {
  let current = route.steps[0];
  for (const step of route.steps) {
    if (progress >= step.atProgress) {
      current = step;
    }
  }
  return current;
}

interface CachedRouteGeometry {
  destLat: number;
  destLng: number;
  distanceKm: number;
  etaMin: number;
  latLngPoints: Array<[number, number]>;
}

const sessionRouteCache = new Map<string, CachedRouteGeometry>();

/**
 * Computes great-circle distance in km between two coordinates.
 */
function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const OFFLINE_QATAR_COORDS: Array<{ keywords: string[]; lat: number; lng: number; label: string }> = [
  { keywords: ['west bay', 'diplomatic'], lat: 25.3208, lng: 51.5295, label: 'West Bay' },
  { keywords: ['corniche'], lat: 25.3036, lng: 51.5332, label: 'Doha Corniche' },
  { keywords: ['pearl'], lat: 25.3688, lng: 51.5515, label: 'The Pearl-Qatar' },
  { keywords: ['lusail', 'marina'], lat: 25.3982, lng: 51.521, label: 'Lusail Marina' },
  { keywords: ['souq', 'waqif'], lat: 25.2877, lng: 51.5332, label: 'Souq Waqif' },
  { keywords: ['katara'], lat: 25.36, lng: 51.5263, label: 'Katara' },
  { keywords: ['hamad', 'airport', 'hia'], lat: 25.2609, lng: 51.6138, label: 'Hamad Airport' },
  { keywords: ['mall of qatar', 'moq'], lat: 25.3264, lng: 51.3489, label: 'Mall of Qatar' },
  { keywords: ['wakrah', 'wakra'], lat: 25.1715, lng: 51.5994, label: 'Al Wakrah' },
  { keywords: ['khor'], lat: 25.6804, lng: 51.4969, label: 'Al Khor' },
];

export function matchOfflineQatarPlace(
  query: string
): { lat: number; lng: number; label: string } | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  for (const item of OFFLINE_QATAR_COORDS) {
    if (item.keywords.some((k) => q.includes(k))) {
      return { lat: item.lat, lng: item.lng, label: item.label };
    }
  }
  return null;
}

function buildOfflineFallbackGeometry(
  startLat: number,
  startLng: number,
  destLat: number,
  destLng: number
): CachedRouteGeometry {
  const straightKm = haversineKm(startLat, startLng, destLat, destLng);
  // Apply mild road-factor multiplier so distance & ETA feel realistic in Doha
  const roadKm = Number(Math.max(0.4, straightKm * 1.24).toFixed(1));
  const etaMin = Math.max(2, Math.round((roadKm / 46) * 60));

  // Build a smooth multi-point path (slightly curved rather than harsh zig-zag)
  const pts: Array<[number, number]> = [];
  const steps = 12;
  const dLat = destLat - startLat;
  const dLng = destLng - startLng;
  const bend = 0.08;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const arch = Math.sin(t * Math.PI) * bend;
    pts.push([startLat + dLat * t - dLng * arch * 0.45, startLng + dLng * t + dLat * arch * 0.45]);
  }
  return {
    destLat,
    destLng,
    distanceKm: roadKm,
    etaMin,
    latLngPoints: pts,
  };
}

/**
 * Fetches a real road-following driving path and real-world destination coordinates
 * using OpenStreetMap Nominatim (if coords aren't known) + OSRM public routing.
 * Free, open-source, zero API key required. Falls back cleanly to offline Qatar
 * landmark/direct routing when internet is unavailable.
 */
export async function fetchRealDrivingGeometry(
  startLat: number,
  startLng: number,
  route: ActiveRoute,
  signal?: AbortSignal
): Promise<CachedRouteGeometry | null> {
  const offlineMatch =
    typeof route.destLat !== 'number' || typeof route.destLng !== 'number'
      ? matchOfflineQatarPlace(route.query || route.label)
      : null;

  let resolvedDestLat = route.destLat ?? offlineMatch?.lat;
  let resolvedDestLng = route.destLng ?? offlineMatch?.lng;

  const destId =
    typeof resolvedDestLat === 'number' && typeof resolvedDestLng === 'number'
      ? `${resolvedDestLat.toFixed(4)},${resolvedDestLng.toFixed(4)}`
      : (route.query || route.label).trim().toLowerCase();
  const cacheKey = `${startLat.toFixed(3)},${startLng.toFixed(3)}->${destId}`;
  const cached = sessionRouteCache.get(cacheKey);
  if (cached) return cached;

  const tryOfflineFallback = () => {
    if (typeof resolvedDestLat === 'number' && typeof resolvedDestLng === 'number') {
      return buildOfflineFallbackGeometry(startLat, startLng, resolvedDestLat, resolvedDestLng);
    }
    return null;
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return tryOfflineFallback();
  }

  try {
    if (typeof resolvedDestLat !== 'number' || typeof resolvedDestLng !== 'number') {
      const geoRes = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
          route.query || route.label
        )}`,
        { signal }
      );
      if (!geoRes.ok) return tryOfflineFallback();
      const geoData = (await geoRes.json()) as Array<{ lat?: string; lon?: string }>;
      if (!geoData?.[0]?.lat || !geoData?.[0]?.lon) return tryOfflineFallback();
      resolvedDestLat = parseFloat(geoData[0].lat);
      resolvedDestLng = parseFloat(geoData[0].lon);
      if (!Number.isFinite(resolvedDestLat) || !Number.isFinite(resolvedDestLng)) {
        return tryOfflineFallback();
      }
    }

    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${startLng},${startLat};${resolvedDestLng},${resolvedDestLat}?overview=full&geometries=geojson`;
    const osrmRes = await fetch(osrmUrl, { signal });
    if (!osrmRes.ok) return tryOfflineFallback();
    const osrmData = (await osrmRes.json()) as {
      routes?: Array<{
        distance?: number;
        duration?: number;
        geometry?: { coordinates?: Array<[number, number]> };
      }>;
    };
    const first = osrmData?.routes?.[0];
    const coords = first?.geometry?.coordinates;
    if (!coords || coords.length < 2) return tryOfflineFallback();

    const result: CachedRouteGeometry = {
      destLat: resolvedDestLat,
      destLng: resolvedDestLng,
      distanceKm: Number(((first.distance ?? route.distanceKm * 1000) / 1000).toFixed(1)),
      etaMin: Math.max(1, Math.round((first.duration ?? route.etaMin * 60) / 60)),
      latLngPoints: coords.map(([lng, lat]) => [lat, lng]),
    };
    if (sessionRouteCache.size > 24) {
      const oldest = sessionRouteCache.keys().next().value;
      if (oldest) sessionRouteCache.delete(oldest);
    }
    sessionRouteCache.set(cacheKey, result);
    return result;
  } catch {
    return tryOfflineFallback();
  }
}
