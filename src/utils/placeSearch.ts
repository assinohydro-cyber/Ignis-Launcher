import rawQatarData from '../data/qatar-3d.json';

export interface PlaceSuggestion {
  id: string;
  label: string;
  subtitle: string;
  query: string;
  lat: number;
  lng: number;
  source: 'offline' | 'online';
  kind: 'landmark' | 'street' | 'place';
  distanceKm?: number;
}

interface RawFeature {
  properties?: { k?: string; c?: number; h?: number; n?: string };
  geometry?: { type?: string; coordinates?: unknown };
}

// Curated Qatar destinations & districts bundled offline so search works instantly without internet
const BUILTIN_QATAR_PLACES: Array<{ label: string; subtitle: string; lat: number; lng: number }> = [
  { label: 'West Bay', subtitle: 'Diplomatic Area · Doha', lat: 25.3208, lng: 51.5295 },
  { label: 'Doha Corniche', subtitle: 'Waterfront Promenade · Doha', lat: 25.3036, lng: 51.5332 },
  { label: 'The Pearl-Qatar', subtitle: 'Island District · Doha', lat: 25.3688, lng: 51.5515 },
  { label: 'Lusail Marina', subtitle: 'Waterfront · Lusail', lat: 25.3982, lng: 51.521 },
  { label: 'Lusail Stadium', subtitle: 'Sports Venue · Lusail', lat: 25.4209, lng: 51.4903 },
  { label: 'Souq Waqif', subtitle: 'Traditional Market · Doha', lat: 25.2877, lng: 51.5332 },
  { label: 'Katara Cultural Village', subtitle: 'West Bay Lagoon · Doha', lat: 25.36, lng: 51.5263 },
  { label: 'Hamad International Airport', subtitle: 'Airport · Doha', lat: 25.2609, lng: 51.6138 },
  { label: 'Mall of Qatar', subtitle: 'Shopping Mall · Al Rayyan', lat: 25.3264, lng: 51.3489 },
  { label: 'Villaggio Mall', subtitle: 'Shopping Mall · Aspire Zone', lat: 25.2604, lng: 51.4423 },
  { label: 'City Center Doha', subtitle: 'Shopping Mall · West Bay', lat: 25.3248, lng: 51.5311 },
  { label: 'Doha Festival City', subtitle: 'Shopping Mall · Umm Salal', lat: 25.3886, lng: 51.4419 },
  { label: 'Aspire Park', subtitle: 'Park & Sports · Al Waab', lat: 25.2623, lng: 51.4408 },
  { label: 'Education City', subtitle: 'University District · Al Rayyan', lat: 25.3168, lng: 51.4342 },
  { label: 'Museum of Islamic Art', subtitle: 'Museum · Corniche, Doha', lat: 25.2953, lng: 51.5393 },
  { label: 'National Museum of Qatar', subtitle: 'Museum · Al Corniche, Doha', lat: 25.2871, lng: 51.5484 },
  { label: 'Msheireb Downtown', subtitle: 'City Center · Doha', lat: 25.2856, lng: 51.5276 },
  { label: 'Al Sadd', subtitle: 'Central District · Doha', lat: 25.2804, lng: 51.5038 },
  { label: 'Hamad Medical City', subtitle: 'Hospital · Doha', lat: 25.2923, lng: 51.5023 },
  { label: 'Al Waab', subtitle: 'District · Doha', lat: 25.2628, lng: 51.4648 },
  { label: 'Al Rayyan', subtitle: 'Municipality · Qatar', lat: 25.2919, lng: 51.4244 },
  { label: 'Al Wakrah', subtitle: 'Coastal City · South Qatar', lat: 25.1715, lng: 51.5994 },
  { label: 'Al Khor', subtitle: 'Coastal City · North Qatar', lat: 25.6804, lng: 51.4969 },
  { label: 'Old Airport', subtitle: 'District · Doha', lat: 25.2533, lng: 51.5554 },
  { label: 'Industrial Area', subtitle: 'Commercial Zone · Doha', lat: 25.1755, lng: 51.4426 },
  { label: 'Place Vendome Mall', subtitle: 'Shopping Mall · Lusail', lat: 25.3996, lng: 51.5194 },
  { label: 'Lagoona Mall', subtitle: 'Shopping Mall · West Bay Lagoon', lat: 25.3679, lng: 51.5218 },
];

let offlineIndexCache: PlaceSuggestion[] | null = null;

export function distanceBetweenKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getOfflineIndex(): PlaceSuggestion[] {
  if (offlineIndexCache) return offlineIndexCache;

  const list: PlaceSuggestion[] = [];
  const seenKeys = new Set<string>();

  for (const p of BUILTIN_QATAR_PLACES) {
    const key = p.label.toLowerCase();
    seenKeys.add(key);
    list.push({
      id: `q-lm-${key}`,
      label: p.label,
      subtitle: p.subtitle,
      query: `${p.label}, Qatar`,
      lat: p.lat,
      lng: p.lng,
      source: 'offline',
      kind: 'landmark',
    });
  }

  // Extract all named landmarks & real streets directly from bundled qatar-3d.json
  const fc = rawQatarData as unknown as { features?: RawFeature[] };
  const features = Array.isArray(fc?.features) ? fc.features : [];
  const streetSums = new Map<string, { sumLat: number; sumLng: number; count: number }>();

  for (let i = 0; i < features.length; i++) {
    const f = features[i];
    const name = typeof f.properties?.n === 'string' ? f.properties.n.trim() : '';
    if (!name || !f.geometry) continue;

    if (f.properties?.k === 'p' && f.geometry.type === 'Point' && Array.isArray(f.geometry.coordinates)) {
      const key = name.toLowerCase();
      if (!seenKeys.has(key)) {
        const pt = f.geometry.coordinates as [number, number];
        if (typeof pt[0] === 'number' && typeof pt[1] === 'number') {
          seenKeys.add(key);
          list.push({
            id: `q-pt-${key}`,
            label: name,
            subtitle: 'Qatar · Offline 3D',
            query: `${name}, Qatar`,
            lat: pt[1],
            lng: pt[0],
            source: 'offline',
            kind: 'landmark',
          });
        }
      }
    } else if (
      f.properties?.k === 'r' &&
      f.geometry.type === 'LineString' &&
      Array.isArray(f.geometry.coordinates)
    ) {
      const coords = f.geometry.coordinates as Array<[number, number]>;
      if (coords.length === 0) continue;
      const mid = coords[Math.floor(coords.length / 2)];
      if (typeof mid[0] !== 'number' || typeof mid[1] !== 'number') continue;
      const prev = streetSums.get(name);
      if (prev) {
        prev.sumLng += mid[0];
        prev.sumLat += mid[1];
        prev.count += 1;
      } else {
        streetSums.set(name, { sumLng: mid[0], sumLat: mid[1], count: 1 });
      }
    }
  }

  streetSums.forEach((agg, name) => {
    const key = name.toLowerCase();
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    list.push({
      id: `q-st-${key}`,
      label: name,
      subtitle: 'Road · Qatar Offline',
      query: `${name}, Doha, Qatar`,
      lat: agg.sumLat / agg.count,
      lng: agg.sumLng / agg.count,
      source: 'offline',
      kind: 'street',
    });
  });

  offlineIndexCache = list;
  return list;
}

/**
 * Instant 0ms offline autocomplete over Qatar landmarks, districts, malls & 100+ named streets.
 */
export function searchOfflinePlaces(
  rawQuery: string,
  nearLat: number,
  nearLng: number,
  limit = 7
): PlaceSuggestion[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];

  const index = getOfflineIndex();
  const scored: Array<{ score: number; item: PlaceSuggestion }> = [];

  for (const item of index) {
    const lower = item.label.toLowerCase();
    const subLower = item.subtitle.toLowerCase();
    let score = 0;

    if (lower === q) score = 100;
    else if (lower.startsWith(q)) score = 80;
    else if (lower.split(/\s+/).some((w) => w.startsWith(q))) score = 62;
    else if (lower.includes(q)) score = 45;
    else if (subLower.includes(q)) score = 25;

    if (score === 0) continue;
    if (item.kind === 'landmark') score += 8;

    const dist = Number(distanceBetweenKm(nearLat, nearLng, item.lat, item.lng).toFixed(1));
    scored.push({
      score,
      item: { ...item, distanceKm: dist },
    });
  }

  scored.sort((a, b) => b.score - a.score || (a.item.distanceKm ?? 999) - (b.item.distanceKm ?? 999));
  return scored.slice(0, limit).map((s) => s.item);
}

/**
 * Live worldwide OpenStreetMap autocomplete via Photon (fast, CORS-friendly, no API key)
 * with Nominatim fallback. Biased near the car's current GPS position.
 */
export async function searchOnlinePlaces(
  rawQuery: string,
  nearLat: number,
  nearLng: number,
  signal?: AbortSignal,
  limit = 6
): Promise<PlaceSuggestion[]> {
  const q = rawQuery.trim();
  if (q.length < 2) return [];
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return [];

  // 1. Try Photon (purpose-built OSM typeahead autocomplete)
  try {
    const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(
      q
    )}&limit=${limit}&lat=${nearLat.toFixed(4)}&lon=${nearLng.toFixed(4)}&lang=en`;
    const res = await fetch(photonUrl, { signal });
    if (res.ok) {
      const data = (await res.json()) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: {
            name?: string;
            street?: string;
            city?: string;
            district?: string;
            state?: string;
            country?: string;
            osm_id?: number;
          };
        }>;
      };
      const results: PlaceSuggestion[] = [];
      for (const f of data.features ?? []) {
        const coords = f.geometry?.coordinates;
        if (!coords || coords.length < 2) continue;
        const lng = coords[0];
        const lat = coords[1];
        const p = f.properties ?? {};
        const label = (p.name || p.street || '').trim();
        if (!label) continue;
        const subParts = [p.district, p.city || p.state, p.country].filter(Boolean);
        const subtitle = subParts.join(' · ') || 'Map result';
        results.push({
          id: `ph-${p.osm_id ?? `${lat.toFixed(4)}-${lng.toFixed(4)}`}-${label}`,
          label,
          subtitle,
          query: [label, p.city, p.country].filter(Boolean).join(', '),
          lat,
          lng,
          source: 'online',
          kind: 'place',
          distanceKm: Number(distanceBetweenKm(nearLat, nearLng, lat, lng).toFixed(1)),
        });
      }
      if (results.length > 0) return results;
    }
  } catch {
    if (signal?.aborted) return [];
    // Fall through to Nominatim
  }

  // 2. Fallback: OpenStreetMap Nominatim
  try {
    const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&limit=${limit}&addressdetails=1&q=${encodeURIComponent(
      q
    )}`;
    const res = await fetch(nomUrl, { signal });
    if (!res.ok) return [];
    const data = (await res.json()) as Array<{
      place_id?: number;
      lat?: string;
      lon?: string;
      name?: string;
      display_name?: string;
      address?: {
        suburb?: string;
        city?: string;
        town?: string;
        country?: string;
      };
    }>;
    return data
      .map((item): PlaceSuggestion | null => {
        const lat = parseFloat(item.lat ?? '');
        const lng = parseFloat(item.lon ?? '');
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const firstPart = (item.name || item.display_name?.split(',')[0] || '').trim();
        if (!firstPart) return null;
        const subParts = [
          item.address?.suburb,
          item.address?.city || item.address?.town,
          item.address?.country,
        ].filter(Boolean);
        return {
          id: `nom-${item.place_id ?? `${lat}-${lng}`}`,
          label: firstPart,
          subtitle: subParts.join(' · ') || (item.display_name ?? 'Map result'),
          query: item.display_name || firstPart,
          lat,
          lng,
          source: 'online',
          kind: 'place',
          distanceKm: Number(distanceBetweenKm(nearLat, nearLng, lat, lng).toFixed(1)),
        };
      })
      .filter((x): x is PlaceSuggestion => x !== null);
  } catch {
    return [];
  }
}

export function mergeSuggestions(
  offline: PlaceSuggestion[],
  online: PlaceSuggestion[],
  limit = 8
): PlaceSuggestion[] {
  const merged: PlaceSuggestion[] = [];
  const seen = new Set<string>();
  const addUnique = (item: PlaceSuggestion) => {
    const key = `${item.label.toLowerCase()}|${item.lat.toFixed(2)},${item.lng.toFixed(2)}`;
    if (seen.has(key)) return;
    seen.add(key);
    merged.push(item);
  };
  for (const o of offline) addUnique(o);
  for (const n of online) addUnique(n);
  return merged.slice(0, limit);
}
