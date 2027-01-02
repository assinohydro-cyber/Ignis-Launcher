import React, { useEffect, useRef } from 'react';
import rawQatarData from '../data/qatar-3d.json';

interface ParsedRoad {
  tier: 1 | 2 | 3; // 1=motorway/trunk, 2=primary/secondary, 3=tertiary/residential
  lanes: number; // Real OSM lane count when available, else sensible tier default
  minLng: number;
  maxLng: number;
  minLat: number;
  maxLat: number;
  coords: Float64Array; // [lng0, lat0, lng1, lat1, ...]
}

interface ParsedBuilding {
  height: number;
  minLng: number;
  maxLng: number;
  minLat: number;
  maxLat: number;
  centroidLng: number;
  centroidLat: number;
  ring: Float64Array; // [lng0, lat0, ...]
}

interface ParsedLandmark {
  name: string;
  lng: number;
  lat: number;
}

interface RawFeature {
  properties?: { k?: string; c?: number; h?: number; n?: string; l?: number };
  geometry?: { type?: string; coordinates?: unknown };
}

// Centered directly on 4-lane Al Corniche Street in West Bay looking straight down the corridor
const DOHA_WEST_BAY = { lat: 25.31806, lng: 51.53051 };
const DEFAULT_CORNICHE_HEADING = 226.7;

// Approximate Qatar peninsula landmass polygon for geographic context outside central Doha
const QATAR_LANDMASS_POLY: Array<[number, number]> = [
  [50.76, 24.58], [50.85, 24.75], [50.78, 25.02], [50.75, 25.25], [50.76, 25.45],
  [50.86, 25.62], [50.94, 25.78], [51.06, 25.98], [51.18, 26.15], [51.28, 26.14],
  [51.38, 26.02], [51.48, 25.90], [51.55, 25.76], [51.54, 25.64], [51.51, 25.54],
  [51.52, 25.44], [51.56, 25.37], [51.54, 25.31], [51.55, 25.29], [51.62, 25.27],
  [51.63, 25.18], [51.61, 25.08], [51.57, 24.94], [51.48, 24.80], [51.36, 24.64],
  [51.16, 24.56], [50.92, 24.56],
];

// Approximate Doha Bay / Persian Gulf open-water polygon east of Corniche & West Bay shoreline
const DOHA_BAY_WATER_POLYS: Array<Array<[number, number]>> = [
  [
    [51.546, 25.294],
    [51.576, 25.286],
    [51.632, 25.268],
    [51.68, 25.268],
    [51.68, 25.44],
    [51.536, 25.44],
    [51.536, 25.398],
    [51.564, 25.374],
    [51.564, 25.352],
    [51.54, 25.335],
    [51.538, 25.314],
  ],
];

let parsedCache: {
  roads: ParsedRoad[];
  buildings: ParsedBuilding[];
  landmarks: ParsedLandmark[];
} | null = null;

function getParsedQatarData() {
  if (parsedCache) return parsedCache;

  const fc = rawQatarData as unknown as { features?: RawFeature[] };
  const features = Array.isArray(fc?.features) ? fc.features : [];
  const roads: ParsedRoad[] = [];
  const buildings: ParsedBuilding[] = [];
  const landmarks: ParsedLandmark[] = [];

  for (let i = 0; i < features.length; i++) {
    const f = features[i];
    const props = f.properties;
    const geom = f.geometry;
    if (!props || !geom) continue;

    if (props.k === 'r' && geom.type === 'LineString' && Array.isArray(geom.coordinates)) {
      const pts = geom.coordinates as Array<[number, number]>;
      if (pts.length < 2) continue;
      const arr = new Float64Array(pts.length * 2);
      let minLng = Infinity;
      let maxLng = -Infinity;
      let minLat = Infinity;
      let maxLat = -Infinity;
      for (let j = 0; j < pts.length; j++) {
        const lng = pts[j][0];
        const lat = pts[j][1];
        arr[j * 2] = lng;
        arr[j * 2 + 1] = lat;
        if (lng < minLng) minLng = lng;
        if (lng > maxLng) maxLng = lng;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
      const tier: 1 | 2 | 3 = props.c === 1 ? 1 : props.c === 2 ? 2 : 3;
      const rawLanes = typeof props.l === 'number' && Number.isFinite(props.l) ? Math.round(props.l) : 0;
      const lanes =
        rawLanes >= 1 && rawLanes <= 6
          ? rawLanes
          : tier === 1
          ? 3
          : tier === 2
          ? 3
          : 2;
      roads.push({ tier, lanes, minLng, maxLng, minLat, maxLat, coords: arr });
    } else if (props.k === 'b' && geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
      const outer = (geom.coordinates as Array<Array<[number, number]>>)[0];
      if (!Array.isArray(outer) || outer.length < 3) continue;
      const arr = new Float64Array(outer.length * 2);
      let minLng = Infinity;
      let maxLng = -Infinity;
      let minLat = Infinity;
      let maxLat = -Infinity;
      let sumLng = 0;
      let sumLat = 0;
      for (let j = 0; j < outer.length; j++) {
        const lng = outer[j][0];
        const lat = outer[j][1];
        arr[j * 2] = lng;
        arr[j * 2 + 1] = lat;
        if (lng < minLng) minLng = lng;
        if (lng > maxLng) maxLng = lng;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
        sumLng += lng;
        sumLat += lat;
      }
      const h = typeof props.h === 'number' && Number.isFinite(props.h) ? Math.max(6, props.h) : 18;
      buildings.push({
        height: h,
        minLng,
        maxLng,
        minLat,
        maxLat,
        centroidLng: sumLng / outer.length,
        centroidLat: sumLat / outer.length,
        ring: arr,
      });
    } else if (
      props.k === 'p' &&
      geom.type === 'Point' &&
      Array.isArray(geom.coordinates) &&
      typeof props.n === 'string'
    ) {
      const pt = geom.coordinates as [number, number];
      if (typeof pt[0] === 'number' && typeof pt[1] === 'number') {
        landmarks.push({ name: props.n, lng: pt[0], lat: pt[1] });
      }
    }
  }

  // Minor streets draw underneath secondary/primary & trunk/motorways
  roads.sort((a, b) => b.tier - a.tier);

  parsedCache = { roads, buildings, landmarks };
  return parsedCache;
}

export function isCoordInsideQatar(lat: number, lng: number): boolean {
  return lat >= 24.72 && lat <= 26.08 && lng >= 50.68 && lng <= 51.78;
}

export interface OfflineQatarCanvasProps {
  centerLat: number;
  centerLng: number;
  headingDeg: number;
  is3d: boolean;
  isFreeDriving: boolean;
  accentHex: string;
  routeCoords?: Array<[number, number]> | null; // [lng, lat][]
  destCoords?: [number, number] | null; // [lng, lat]
  recenterSignal?: number;
  reducedFx?: boolean;
}

export const OfflineQatarCanvas: React.FC<OfflineQatarCanvasProps> = ({
  centerLat,
  centerLng,
  headingDeg,
  is3d,
  isFreeDriving,
  accentHex,
  routeCoords = null,
  destCoords = null,
  recenterSignal = 0,
  reducedFx = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const panRef = useRef<{ dxM: number; dyM: number }>({ dxM: 0, dyM: 0 });
  const zoomMulRef = useRef<number>(1);
  const drawFnRef = useRef<(() => void) | null>(null);
  const dragRef = useRef<{ active: boolean; x: number; y: number; dxM: number; dyM: number }>({
    active: false,
    x: 0,
    y: 0,
    dxM: 0,
    dyM: 0,
  });

  // Reset user pan & zoom whenever Recenter is pressed
  useEffect(() => {
    panRef.current = { dxM: 0, dyM: 0 };
    zoomMulRef.current = 1;
    drawFnRef.current?.();
  }, [recenterSignal]);

  // Smoothly redraw whenever camera, mode, GPS, route, or size changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { roads, buildings, landmarks } = getParsedQatarData();
    const insideQatar = isCoordInsideQatar(centerLat, centerLng);
    const baseLat = insideQatar ? centerLat : DOHA_WEST_BAY.lat;
    const baseLng = insideQatar ? centerLng : DOHA_WEST_BAY.lng;

    const metersPerDegLat = 110772;
    const metersPerDegLng = 111320 * Math.cos((baseLat * Math.PI) / 180);

    const drawFrame = () => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(120, Math.round(rect.width || 300));
      const h = Math.max(120, Math.round(rect.height || 300));
      const dpr = reducedFx ? 1 : Math.min(window.devicePixelRatio || 1, 2);

      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Camera target (base GPS + optional user drag offset)
      const camLat = baseLat + panRef.current.dyM / metersPerDegLat;
      const camLng = baseLng + panRef.current.dxM / metersPerDegLng;

      // Default to looking straight down 4-lane Al Corniche Street when idle without live heading
      const hasLiveHeading = isFreeDriving && Number.isFinite(headingDeg) && headingDeg !== 0;
      const bearingDeg = is3d
        ? hasLiveHeading
          ? headingDeg
          : DEFAULT_CORNICHE_HEADING
        : 0;
      const bRad = (bearingDeg * Math.PI) / 180;
      const cosB = Math.cos(bRad);
      const sinB = Math.sin(bRad);

      const zm = zoomMulRef.current;
      const cx = w * 0.5;
      const cy = h * 0.5;
      const yOffset = is3d ? Math.round(h * 0.06) : 0;

      // Low lane-level 3D chase pitch (~21° downward = ~69° tilt, like Waze / Google Maps driving view)
      const pitchRad = 0.36;
      const cosP = Math.cos(pitchRad);
      const sinP = Math.sin(pitchRad);

      // First check local road density around camera (within ~800m)
      let nearbyCount = 0;
      const probeLat = 0.008;
      const probeLng = 0.009;
      for (let i = 0; i < roads.length; i++) {
        const rd = roads[i];
        if (
          rd.maxLng >= camLng - probeLng &&
          rd.minLng <= camLng + probeLng &&
          rd.maxLat >= camLat - probeLat &&
          rd.minLat <= camLat + probeLat
        ) {
          nearbyCount++;
          if (nearbyCount >= 3) break;
        }
      }

      // Gently pull back only if truly out in open desert with < 3 roads within 800m
      const sparseMode = nearbyCount < 3;
      const effectiveZm = sparseMode ? Math.max(zm, 4.5) : zm;
      const cullDegLat = (sparseMode ? 0.24 : is3d ? 0.016 : 0.010) * (effectiveZm / (sparseMode ? 4.5 : 1));
      const cullDegLng = (sparseMode ? 0.28 : is3d ? 0.018 : 0.012) * (effectiveZm / (sparseMode ? 4.5 : 1));
      const vMinLat = camLat - cullDegLat;
      const vMaxLat = camLat + cullDegLat;
      const vMinLng = camLng - cullDegLng;
      const vMaxLng = camLng + cullDegLng;

      // Close lane-level 3D camera: ~92m behind car, ~44m above ground -> 4-lane road ≈ 53px wide!
      const fov = Math.min(w, h) * 1.28;
      const camBackEff = (is3d ? 92 : 0) * effectiveZm;
      const camAltEff = (is3d ? 44 : 0) * effectiveZm;
      const pxPerMeter2DEff = (Math.min(w, h) / 230) / effectiveZm;
      const nearPlane = is3d ? 14 : -99999;

      const toCamSpace = (lng: number, lat: number): [number, number] => {
        const dx = (lng - camLng) * metersPerDegLng;
        const dy = (lat - camLat) * metersPerDegLat;
        return [dx * cosB - dy * sinB, dx * sinB + dy * cosB];
      };

      const projectCam = (rx: number, ry: number, zM = 0): [number, number, number] | null => {
        if (!is3d) {
          return [cx + rx * pxPerMeter2DEff, cy - ry * pxPerMeter2DEff, -ry];
        }
        const vy = ry + camBackEff;
        const vz = zM - camAltEff;
        const cz = vy * cosP - vz * sinP;
        if (cz < nearPlane) return null;
        const cyCam = vy * sinP + vz * cosP;
        return [cx + (rx / cz) * fov, cy + yOffset - (cyCam / cz) * fov, cz];
      };

      const project = (lng: number, lat: number, zM = 0): [number, number, number] | null => {
        const [rx, ry] = toCamSpace(lng, lat);
        return projectCam(rx, ry, zM);
      };

      // Clips a ground segment (z=0) in camera space against the near plane so roads beneath the car NEVER vanish
      const clipGroundSeg = (
        rx0: number,
        ry0: number,
        rx1: number,
        ry1: number
      ): [[number, number], [number, number]] | null => {
        if (!is3d) return [[rx0, ry0], [rx1, ry1]];
        const vz = -camAltEff;
        const cz0 = (ry0 + camBackEff) * cosP - vz * sinP;
        const cz1 = (ry1 + camBackEff) * cosP - vz * sinP;
        if (cz0 < nearPlane && cz1 < nearPlane) return null;
        if (cz0 >= nearPlane && cz1 >= nearPlane) return [[rx0, ry0], [rx1, ry1]];
        const t = (nearPlane - cz0) / (cz1 - cz0);
        const crx = rx0 + (rx1 - rx0) * t;
        const cry = ry0 + (ry1 - ry0) * t;
        return cz0 < nearPlane ? [[crx, cry], [rx1, ry1]] : [[rx0, ry0], [crx, cry]];
      };

      // 1. Bright morning sky & soft daylight urban ground plane
      ctx.fillStyle = sparseMode ? '#c8e3fa' : '#dde5ee';
      ctx.fillRect(0, 0, w, h);

      if (is3d && !sparseMode) {
        // Subtle horizon sky band at the very top of the dome
        const horizonY = Math.max(0, Math.min(h * 0.35, cy + yOffset - Math.tan(pitchRad) * fov));
        const skyGrad = ctx.createLinearGradient(0, 0, 0, Math.max(24, horizonY + 18));
        skyGrad.addColorStop(0, '#a8d3fb');
        skyGrad.addColorStop(0.68, '#d4e8fb');
        skyGrad.addColorStop(1, '#dde5ee');
        ctx.fillStyle = skyGrad;
        ctx.fillRect(0, 0, w, horizonY + 18);
      }

      if (sparseMode) {
        ctx.fillStyle = '#ece9df';
        ctx.strokeStyle = '#9ac0df';
        ctx.lineWidth = 2;
        ctx.beginPath();
        let anyLand = false;
        for (let i = 0; i < QATAR_LANDMASS_POLY.length; i++) {
          const p = project(QATAR_LANDMASS_POLY[i][0], QATAR_LANDMASS_POLY[i][1], 0);
          if (!p) continue;
          if (!anyLand) {
            ctx.moveTo(p[0], p[1]);
            anyLand = true;
          } else {
            ctx.lineTo(p[0], p[1]);
          }
        }
        if (anyLand) {
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }

      // 2. Soft Persian Gulf / Doha Bay water polygons
      ctx.fillStyle = '#b4daf7';
      ctx.strokeStyle = '#89bce8';
      ctx.lineWidth = 1.5;
      for (const poly of DOHA_BAY_WATER_POLYS) {
        ctx.beginPath();
        let any = false;
        for (let i = 0; i < poly.length; i++) {
          const p = project(poly[i][0], poly[i][1], 0);
          if (!p) continue;
          if (!any) {
            ctx.moveTo(p[0], p[1]);
            any = true;
          } else {
            ctx.lineTo(p[0], p[1]);
          }
        }
        if (any) {
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }

      // Collect visible roads once so curb, asphalt surface, and lane markings share exact geometry
      const visibleRoads: ParsedRoad[] = [];
      for (let i = 0; i < roads.length; i++) {
        const rd = roads[i];
        if (
          rd.maxLng < vMinLng ||
          rd.minLng > vMaxLng ||
          rd.maxLat < vMinLat ||
          rd.minLat > vMaxLat
        ) {
          continue;
        }
        visibleRoads.push(rd);
      }

      // Helper to trace a perspective quad for one clipped ground-space road segment
      const traceRoadQuad = (
        rx0: number,
        ry0: number,
        rx1: number,
        ry1: number,
        nx: number,
        ny: number,
        halfW: number
      ): boolean => {
        const p0L = projectCam(rx0 - nx * halfW, ry0 - ny * halfW, 0);
        const p0R = projectCam(rx0 + nx * halfW, ry0 + ny * halfW, 0);
        const p1R = projectCam(rx1 + nx * halfW, ry1 + ny * halfW, 0);
        const p1L = projectCam(rx1 - nx * halfW, ry1 - ny * halfW, 0);
        if (!p0L || !p0R || !p1R || !p1L) return false;
        if (
          Math.max(p0L[0], p0R[0], p1R[0], p1L[0]) < -60 ||
          Math.min(p0L[0], p0R[0], p1R[0], p1L[0]) > w + 60 ||
          Math.max(p0L[1], p0R[1], p1R[1], p1L[1]) < -60 ||
          Math.min(p0L[1], p0R[1], p1R[1], p1L[1]) > h + 60
        ) {
          return false;
        }
        ctx.beginPath();
        ctx.moveTo(p0L[0], p0L[1]);
        ctx.lineTo(p0R[0], p0R[1]);
        ctx.lineTo(p1R[0], p1R[1]);
        ctx.lineTo(p1L[0], p1L[1]);
        ctx.closePath();
        return true;
      };

      // Helper to draw a dashed perspective line along a lane offset
      const strokeLaneLine = (
        rx0: number,
        ry0: number,
        rx1: number,
        ry1: number,
        nx: number,
        ny: number,
        offsetM: number,
        color: string,
        lineWidth: number,
        dashed: boolean,
        dashM = 4.5,
        gapM = 4.5
      ) => {
        const sx0 = rx0 + nx * offsetM;
        const sy0 = ry0 + ny * offsetM;
        const sx1 = rx1 + nx * offsetM;
        const sy1 = ry1 + ny * offsetM;

        if (!dashed) {
          const p0 = projectCam(sx0, sy0, 0);
          const p1 = projectCam(sx1, sy1, 0);
          if (!p0 || !p1) return;
          ctx.strokeStyle = color;
          ctx.lineWidth = lineWidth;
          ctx.beginPath();
          ctx.moveTo(p0[0], p0[1]);
          ctx.lineTo(p1[0], p1[1]);
          ctx.stroke();
          return;
        }

        // Draw real-world-spaced dashes so perspective foreshortening looks authentic
        const segLen = Math.hypot(sx1 - sx0, sy1 - sy0);
        if (segLen < 0.5) return;
        const step = dashM + gapM;
        const count = Math.min(48, Math.ceil(segLen / step));
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.beginPath();
        let anyDash = false;
        for (let k = 0; k < count; k++) {
          const dStart = k * step;
          const dEnd = Math.min(segLen, dStart + dashM);
          if (dEnd <= dStart) break;
          const t0 = dStart / segLen;
          const t1 = dEnd / segLen;
          const p0 = projectCam(sx0 + (sx1 - sx0) * t0, sy0 + (sy1 - sy0) * t0, 0);
          const p1 = projectCam(sx0 + (sx1 - sx0) * t1, sy0 + (sy1 - sy0) * t1, 0);
          if (!p0 || !p1) continue;
          ctx.moveTo(p0[0], p0[1]);
          ctx.lineTo(p1[0], p1[1]);
          anyDash = true;
        }
        if (anyDash) ctx.stroke();
      };

      // 3. Multi-pass real-world width roads with crisp daylight curbs, asphalt & individual lanes
      const laneWidthM = sparseMode ? 18 : 3.55;

      // Pass 3A: Outer curb / shoulder border
      for (let i = 0; i < visibleRoads.length; i++) {
        const rd = visibleRoads[i];
        const coords = rd.coords;
        const halfW = (rd.lanes * laneWidthM) * 0.5 + (sparseMode ? 6 : 0.75);
        ctx.fillStyle = rd.tier === 1 ? '#b4924c' : rd.tier === 2 ? '#8ca0b5' : '#a8b7c7';

        for (let j = 0; j < coords.length - 2; j += 2) {
          const [rx0, ry0] = toCamSpace(coords[j], coords[j + 1]);
          const [rx1, ry1] = toCamSpace(coords[j + 2], coords[j + 3]);
          const clipped = clipGroundSeg(rx0, ry0, rx1, ry1);
          if (!clipped) continue;
          const [[ax, ay], [bx, by]] = clipped;
          const dx = bx - ax;
          const dy = by - ay;
          const len = Math.hypot(dx, dy);
          if (len < 0.25) continue;
          const nx = -dy / len;
          const ny = dx / len;
          if (traceRoadQuad(ax, ay, bx, by, nx, ny, halfW)) {
            ctx.fill();
          }
        }
      }

      // Pass 3B: Smooth daylight asphalt road surface + subtle intersection circles
      for (let i = 0; i < visibleRoads.length; i++) {
        const rd = visibleRoads[i];
        const coords = rd.coords;
        const halfW = (rd.lanes * laneWidthM) * 0.5;
        ctx.fillStyle = rd.tier === 1 ? '#cfd8e3' : rd.tier === 2 ? '#c5d0dc' : '#e6ebf1';

        for (let j = 0; j < coords.length - 2; j += 2) {
          const [rx0, ry0] = toCamSpace(coords[j], coords[j + 1]);
          const [rx1, ry1] = toCamSpace(coords[j + 2], coords[j + 3]);
          const clipped = clipGroundSeg(rx0, ry0, rx1, ry1);
          if (!clipped) continue;
          const [[ax, ay], [bx, by]] = clipped;
          const dx = bx - ax;
          const dy = by - ay;
          const len = Math.hypot(dx, dy);
          if (len < 0.25) continue;
          const nx = -dy / len;
          const ny = dx / len;
          if (traceRoadQuad(ax, ay, bx, by, nx, ny, halfW)) {
            ctx.fill();
          }
          // Round endpoint join so multi-lane curves never split into wedge gaps
          if (!sparseMode) {
            const pJoin = projectCam(bx, by, 0);
            if (pJoin && pJoin[2] < 480) {
              const rPx = is3d ? (halfW / pJoin[2]) * fov : halfW * pxPerMeter2DEff;
              if (rPx >= 1.5 && rPx <= 80 && pJoin[0] > -60 && pJoin[0] < w + 60 && pJoin[1] > -60 && pJoin[1] < h + 60) {
                ctx.beginPath();
                ctx.arc(pJoin[0], pJoin[1], rPx * 0.96, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          }
        }
      }

      // Pass 3C: Crisp individual road lane dividers (solid white edges + dashed white lane markers + amber median)
      if (!sparseMode) {
        ctx.save();
        ctx.lineCap = 'butt';
        for (let i = 0; i < visibleRoads.length; i++) {
          const rd = visibleRoads[i];
          if (rd.lanes < 2) continue;
          const coords = rd.coords;
          const totalW = rd.lanes * laneWidthM;
          const halfW = totalW * 0.5;
          const midColor = rd.tier === 1 ? '#f5b841' : 'rgba(255, 255, 255, 0.95)';
          const edgeColor = 'rgba(255, 255, 255, 0.9)';

          for (let j = 0; j < coords.length - 2; j += 2) {
            const [rx0, ry0] = toCamSpace(coords[j], coords[j + 1]);
            const [rx1, ry1] = toCamSpace(coords[j + 2], coords[j + 3]);
            const clipped = clipGroundSeg(rx0, ry0, rx1, ry1);
            if (!clipped) continue;
            const [[ax, ay], [bx, by]] = clipped;
            const dx = bx - ax;
            const dy = by - ay;
            const len = Math.hypot(dx, dy);
            if (len < 1.2) continue;

            // Skip lane lines on roads far past the skyline where a lane is narrower than ~3.5px
            const pMid = projectCam((ax + bx) * 0.5, (ay + by) * 0.5, 0);
            if (!pMid) continue;
            if (pMid[0] < -80 || pMid[0] > w + 80 || pMid[1] < -80 || pMid[1] > h + 80) continue;
            const lanePx = is3d ? (laneWidthM / pMid[2]) * fov : laneWidthM * pxPerMeter2DEff;
            if (lanePx < 3.4) continue;

            const nx = -dy / len;
            const ny = dx / len;
            const lw = Math.min(2.2, Math.max(0.9, lanePx * 0.11));

            // Solid outer shoulder lines on major/close roads
            if (lanePx >= 6.0) {
              strokeLaneLine(ax, ay, bx, by, nx, ny, -(halfW - 0.32), edgeColor, lw, false);
              strokeLaneLine(ax, ay, bx, by, nx, ny, halfW - 0.32, edgeColor, lw, false);
            }

            // Internal dashed divider line between every lane
            for (let laneIdx = 1; laneIdx < rd.lanes; laneIdx++) {
              const offsetM = -halfW + (laneIdx / rd.lanes) * totalW;
              const isCenter = Math.abs(offsetM) < 0.4;
              strokeLaneLine(
                ax,
                ay,
                bx,
                by,
                nx,
                ny,
                offsetM,
                isCenter ? midColor : 'rgba(255, 255, 255, 0.96)',
                isCenter && rd.tier === 1 ? lw * 1.2 : lw,
                true,
                isCenter && rd.tier === 1 ? 6 : 4.2,
                isCenter && rd.tier === 1 ? 4.5 : 4.2
              );
            }
          }
        }
        ctx.restore();
      }

      // 4. Route line (if navigating offline or while online tiles load)
      if (routeCoords && routeCoords.length >= 2) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        const traceRoute = () => {
          ctx.beginPath();
          let open = false;
          for (let i = 0; i < routeCoords.length; i++) {
            const p = project(routeCoords[i][0], routeCoords[i][1], 0.8);
            if (!p) {
              open = false;
              continue;
            }
            if (!open) {
              ctx.moveTo(p[0], p[1]);
              open = true;
            } else {
              ctx.lineTo(p[0], p[1]);
            }
          }
        };

        traceRoute();
        ctx.strokeStyle = `${accentHex}55`;
        ctx.lineWidth = is3d ? 14 : 11;
        ctx.stroke();

        traceRoute();
        ctx.strokeStyle = accentHex;
        ctx.lineWidth = is3d ? 6.2 : 4.6;
        ctx.stroke();

        // Crisp inner center highlight ribbon
        traceRoute();
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }

      // 5. Extruded 3D buildings (painter-sorted, semi-translucent when near camera so lanes & car stay clear!)
      const visibleBuildings: Array<{ b: ParsedBuilding; depth: number }> = [];
      for (let i = 0; i < buildings.length; i++) {
        const b = buildings[i];
        if (
          b.maxLng < vMinLng ||
          b.minLng > vMaxLng ||
          b.maxLat < vMinLat ||
          b.minLat > vMaxLat
        ) {
          continue;
        }
        const cp = project(b.centroidLng, b.centroidLat, 0);
        if (!cp) continue;
        if (cp[0] < -120 || cp[0] > w + 120 || cp[1] < -120 || cp[1] > h + 160) continue;
        visibleBuildings.push({ b, depth: cp[2] });
      }

      visibleBuildings.sort((a, b) => b.depth - a.depth);

      for (let i = 0; i < visibleBuildings.length; i++) {
        const { b, depth } = visibleBuildings[i];
        const ring = b.ring;
        const n = ring.length / 2;
        if (n < 3) continue;

        const basePts: Array<[number, number] | null> = new Array(n);
        const topPts: Array<[number, number] | null> = new Array(n);
        let validBase = 0;
        for (let j = 0; j < n; j++) {
          const lng = ring[j * 2];
          const lat = ring[j * 2 + 1];
          const bp = project(lng, lat, 0);
          basePts[j] = bp ? [bp[0], bp[1]] : null;
          if (bp) validBase++;
          if (is3d) {
            // Gently cap very close skyscrapers so they frame the lanes without swallowing the dome
            const displayH = depth < 240 ? Math.min(b.height, 90) : b.height;
            const tp = project(lng, lat, displayH);
            topPts[j] = tp ? [tp[0], tp[1]] : null;
          }
        }
        if (validBase < 3) continue;

        // Proximity transparency so nearby towers NEVER hide the road lanes or vehicle puck
        const buildingAlpha = is3d
          ? depth < 145
            ? 0.24
            : depth < 260
            ? 0.44
            : depth < 480
            ? 0.64
            : 0.78
          : 0.85;

        ctx.save();
        ctx.globalAlpha = buildingAlpha;

        const t = Math.min(1, b.height / 180);
        const roofFill = t > 0.72 ? '#cce0f6' : t > 0.35 ? '#dde8f3' : '#f1f5f9';

        if (is3d) {
          for (let j = 0; j < n - 1; j++) {
            const b0 = basePts[j];
            const b1 = basePts[j + 1];
            const t0 = topPts[j];
            const t1 = topPts[j + 1];
            if (!b0 || !b1 || !t0 || !t1) continue;

            const edx = b1[0] - b0[0];
            ctx.fillStyle = edx >= 0 ? '#b2c6da' : '#96aec8';
            ctx.beginPath();
            ctx.moveTo(b0[0], b0[1]);
            ctx.lineTo(b1[0], b1[1]);
            ctx.lineTo(t1[0], t1[1]);
            ctx.lineTo(t0[0], t0[1]);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = 'rgba(71, 95, 122, 0.24)';
            ctx.lineWidth = 0.6;
            ctx.stroke();
          }

          ctx.fillStyle = roofFill;
          ctx.strokeStyle = t > 0.68 ? accentHex : '#7d95b0';
          ctx.lineWidth = t > 0.68 ? 1.0 : 0.7;
          ctx.beginPath();
          let started = false;
          for (let j = 0; j < n; j++) {
            const tp = topPts[j];
            if (!tp) continue;
            if (!started) {
              ctx.moveTo(tp[0], tp[1]);
              started = true;
            } else {
              ctx.lineTo(tp[0], tp[1]);
            }
          }
          if (started) {
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }
        } else {
          ctx.fillStyle = '#d3dfeb';
          ctx.strokeStyle = '#9db3c8';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          let started = false;
          for (let j = 0; j < n; j++) {
            const bp = basePts[j];
            if (!bp) continue;
            if (!started) {
              ctx.moveTo(bp[0], bp[1]);
              started = true;
            } else {
              ctx.lineTo(bp[0], bp[1]);
            }
          }
          if (started) {
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // 6. Soft morning sky horizon mist along the very top arc of the dome
      if (is3d) {
        const sky = ctx.createLinearGradient(0, 0, 0, h * 0.24);
        sky.addColorStop(0, 'rgba(186, 220, 255, 0.78)');
        sky.addColorStop(0.58, 'rgba(220, 238, 255, 0.28)');
        sky.addColorStop(1, 'rgba(221, 229, 238, 0)');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h * 0.24);
      }

      // 7. Landmark labels (safely guarded so nothing can block the vehicle puck)
      try {
        const placedBoxes: Array<[number, number, number, number]> = [];
        ctx.font = '600 9.5px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let i = 0; i < landmarks.length; i++) {
          const lm = landmarks[i];
          const p = project(lm.lng, lm.lat, 8);
          if (!p) continue;
          if (p[0] < 40 || p[0] > w - 40 || p[1] < 24 || p[1] > h - 66) continue;
          const tw = ctx.measureText(lm.name).width;
          const bw = tw + 11;
          const bh = 16;
          const x1 = p[0] - bw / 2;
          const y1 = p[1] - bh / 2;
          const collides = placedBoxes.some(
            ([ox1, oy1, ox2, oy2]) => x1 < ox2 && x1 + bw > ox1 && y1 < oy2 && y1 + bh > oy1
          );
          if (collides) continue;
          placedBoxes.push([x1, y1, x1 + bw, y1 + bh]);

          ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.16)';
          ctx.lineWidth = 1;
          const r = bh / 2;
          ctx.beginPath();
          ctx.moveTo(x1 + r, y1);
          ctx.arcTo(x1 + bw, y1, x1 + bw, y1 + bh, r);
          ctx.arcTo(x1 + bw, y1 + bh, x1, y1 + bh, r);
          ctx.arcTo(x1, y1 + bh, x1, y1, r);
          ctx.arcTo(x1, y1, x1 + bw, y1, r);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#0f172a';
          ctx.fillText(lm.name, p[0], p[1] + 0.5);
        }
      } catch {
        // Never allow label rendering to prevent vehicle arrow from drawing
      }

      // 8. Destination pin marker
      if (destCoords) {
        try {
          const dp = project(destCoords[0], destCoords[1], 3);
          if (dp && dp[0] > -20 && dp[0] < w + 20 && dp[1] > -20 && dp[1] < h + 20) {
            ctx.save();
            ctx.translate(dp[0], dp[1]);
            ctx.fillStyle = accentHex;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.bezierCurveTo(-11, -12, -11, -24, 0, -24);
            ctx.bezierCurveTo(11, -24, 11, -12, 0, 0);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#061420';
            ctx.beginPath();
            ctx.arc(0, -15, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        } catch {
          // Safe guard
        }
      }

      // 9. Crisp vehicle chevron puck (ALWAYS drawn on top in lower-center third!)
      const carPt = project(baseLng, baseLat, 0);
      if (carPt) {
        const arrowDeg = is3d
          ? hasLiveHeading
            ? 0
            : 0
          : headingDeg;
        ctx.save();
        ctx.translate(carPt[0], carPt[1]);
        ctx.rotate((arrowDeg * Math.PI) / 180);

        // Soft lane-guidance glow halo under vehicle puck
        ctx.fillStyle = 'rgba(2, 132, 199, 0.22)';
        ctx.beginPath();
        ctx.arc(0, 0, 21, 0, Math.PI * 2);
        ctx.fill();

        // Subtle drop shadow
        ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
        ctx.beginPath();
        ctx.arc(0, 2.5, 15.5, 0, Math.PI * 2);
        ctx.fill();

        // Bright white puck with crisp blue ring
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(0, 0, 14.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Forward heading arrow
        ctx.fillStyle = '#0284c7';
        ctx.beginPath();
        ctx.moveTo(0, -9.2);
        ctx.lineTo(7, 7);
        ctx.lineTo(0, 3.2);
        ctx.lineTo(-7, 7);
        ctx.closePath();
        ctx.fill();

        ctx.restore();
      }
    };

    drawFnRef.current = drawFrame;
    const raf = window.requestAnimationFrame(drawFrame);
    const ro = new ResizeObserver(() => drawFrame());
    ro.observe(canvas);

    return () => {
      drawFnRef.current = null;
      window.cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [centerLat, centerLng, headingDeg, is3d, isFreeDriving, accentHex, routeCoords, destCoords, recenterSignal, reducedFx]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = {
      active: true,
      x: e.clientX,
      y: e.clientY,
      dxM: panRef.current.dxM,
      dyM: panRef.current.dyM,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    const hasLiveHeading = isFreeDriving && Number.isFinite(headingDeg) && headingDeg !== 0;
    const bearingDeg = is3d ? (hasLiveHeading ? headingDeg : DEFAULT_CORNICHE_HEADING) : 0;
    const bRad = (bearingDeg * Math.PI) / 180;
    const scale = 1.6 * zoomMulRef.current;
    const localDx = -dx * scale;
    const localDy = dy * scale;
    panRef.current = {
      dxM: dragRef.current.dxM + localDx * Math.cos(bRad) + localDy * Math.sin(bRad),
      dyM: dragRef.current.dyM - localDx * Math.sin(bRad) + localDy * Math.cos(bRad),
    };
    drawFnRef.current?.();
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.14 : 0.88;
    zoomMulRef.current = Math.min(6.0, Math.max(0.45, zoomMulRef.current * factor));
    drawFnRef.current?.();
  };

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={handleWheel}
      className="w-full h-full block touch-none cursor-grab active:cursor-grabbing"
      aria-label={`Qatar Offline ${is3d ? '3D' : '2D'} Navigation Map`}
    />
  );
};
