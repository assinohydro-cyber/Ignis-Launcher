import React, { useEffect, useRef } from 'react';
import rawQatarData from '../data/qatar-3d.json';

interface ParsedRoad {
  tier: 1 | 2 | 3; // 1=motorway, 2=trunk, 3=primary/secondary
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
  properties?: { k?: string; c?: number; h?: number; n?: string };
  geometry?: { type?: string; coordinates?: unknown };
}

const DOHA_WEST_BAY = { lat: 25.3186, lng: 51.5295 };

// Approximate Doha Bay / Persian Gulf open-water polygons east of the Corniche & West Bay shoreline
// Safely east of all land roads in qatar-3d.json so it never covers real streets.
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
      const tier = props.c === 1 ? 1 : props.c === 2 ? 2 : 3;
      roads.push({ tier, minLng, maxLng, minLat, maxLat, coords: arr });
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

  // Sort roads so minor roads draw underneath trunk & motorways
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

  // Reset user pan whenever Recenter is pressed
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

      const bearingDeg = is3d ? (isFreeDriving ? headingDeg : 22) : 0;
      const bRad = (bearingDeg * Math.PI) / 180;
      const cosB = Math.cos(bRad);
      const sinB = Math.sin(bRad);

      const zm = zoomMulRef.current;
      const cx = w * 0.5;
      const cy = h * 0.5;

      // 3D perspective camera parameters (tuned for 300px circular dome)
      const fov = Math.min(w, h) * 1.18;
      const camBack = (is3d ? 720 : 0) * zm;
      const camAlt = (is3d ? 540 : 0) * zm;
      const pitchRad = 0.56; // ~32° downward look angle
      const cosP = Math.cos(pitchRad);
      const sinP = Math.sin(pitchRad);
      const pxPerMeter2D = (Math.min(w, h) / 2200) / zm;

      // Project world (lng, lat, zMeters) -> screen [x, y, depth] or null if behind camera
      const project = (lng: number, lat: number, zM = 0): [number, number, number] | null => {
        const dx = (lng - camLng) * metersPerDegLng;
        const dy = (lat - camLat) * metersPerDegLat;
        const rx = dx * cosB - dy * sinB;
        const ry = dx * sinB + dy * cosB;

        if (!is3d) {
          return [cx + rx * pxPerMeter2D, cy - ry * pxPerMeter2D, -ry];
        }

        const vy = ry + camBack;
        const vz = zM - camAlt;
        const cz = vy * cosP - vz * sinP;
        if (cz < 35) return null;
        const cyCam = vy * sinP + vz * cosP;
        const sx = cx + (rx / cz) * fov;
        const sy = cy - 12 - (cyCam / cz) * fov;
        return [sx, sy, cz];
      };

      // Culling bounding box around camera (generous radius so roads reach horizon)
      const cullDegLat = (is3d ? 0.042 : 0.032) * zm;
      const cullDegLng = (is3d ? 0.048 : 0.038) * zm;
      const vMinLat = camLat - cullDegLat * (is3d ? 0.55 : 1);
      const vMaxLat = camLat + cullDegLat * (is3d ? 1.35 : 1);
      const vMinLng = camLng - cullDegLng;
      const vMaxLng = camLng + cullDegLng;

      // 1. Bright morning white/cool-grey ground base
      ctx.fillStyle = '#e6edf4';
      ctx.fillRect(0, 0, w, h);

      // Subtle architectural grid rings so motion & scale are crisp even in wide desert roads
      ctx.strokeStyle = 'rgba(130, 152, 178, 0.14)';
      ctx.lineWidth = 1;
      for (const rM of [250, 500, 900, 1400]) {
        const step = 28;
        ctx.beginPath();
        let started = false;
        for (let s = 0; s <= step; s++) {
          const a = (s / step) * Math.PI * 2;
          const p = project(
            camLng + (Math.cos(a) * rM) / metersPerDegLng,
            camLat + (Math.sin(a) * rM) / metersPerDegLat,
            0
          );
          if (!p) {
            started = false;
            continue;
          }
          if (!started) {
            ctx.moveTo(p[0], p[1]);
            started = true;
          } else {
            ctx.lineTo(p[0], p[1]);
          }
        }
        ctx.stroke();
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

      // 3. Draw real Qatar OSM roads (casing first, then bright inner fill)
      const drawRoadPass = (isCasing: boolean) => {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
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

          if (isCasing) {
            ctx.strokeStyle =
              rd.tier === 1 ? '#b87b16' : rd.tier === 2 ? '#cf9e3d' : '#96adc4';
            ctx.lineWidth = rd.tier === 1 ? 6.2 : rd.tier === 2 ? 4.8 : 3.2;
          } else {
            ctx.strokeStyle =
              rd.tier === 1 ? '#ffd257' : rd.tier === 2 ? '#ffe9a6' : '#ffffff';
            ctx.lineWidth = rd.tier === 1 ? 4.0 : rd.tier === 2 ? 3.0 : 1.9;
          }

          const coords = rd.coords;
          ctx.beginPath();
          let open = false;
          for (let j = 0; j < coords.length; j += 2) {
            const p = project(coords[j], coords[j + 1], 0);
            if (!p) {
              open = false;
              continue;
            }
            if (p[0] < -w || p[0] > w * 2 || p[1] < -h || p[1] > h * 2) {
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
          ctx.stroke();
        }
      };

      drawRoadPass(true);
      drawRoadPass(false);

      // 4. Route line (if navigating offline or online fallback)
      if (routeCoords && routeCoords.length >= 2) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        const traceRoute = () => {
          ctx.beginPath();
          let open = false;
          for (let i = 0; i < routeCoords.length; i++) {
            const p = project(routeCoords[i][0], routeCoords[i][1], 1.5);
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

        // Soft glow halo
        traceRoute();
        ctx.strokeStyle = `${accentHex}55`;
        ctx.lineWidth = 11;
        ctx.stroke();

        // Crisp core route line
        traceRoute();
        ctx.strokeStyle = accentHex;
        ctx.lineWidth = 4.6;
        ctx.stroke();
        ctx.restore();
      }

      // 5. Extruded 3D buildings (painter-sorted back to front!)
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
        if (cp[0] < -80 || cp[0] > w + 80 || cp[1] < -80 || cp[1] > h + 80) continue;
        visibleBuildings.push({ b, depth: cp[2] });
      }

      visibleBuildings.sort((a, b) => b.depth - a.depth);

      for (let i = 0; i < visibleBuildings.length; i++) {
        const { b } = visibleBuildings[i];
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
            const tp = project(lng, lat, b.height);
            topPts[j] = tp ? [tp[0], tp[1]] : null;
          }
        }
        if (validBase < 3) continue;

        // Height-based bright morning architectural color palette
        const t = Math.min(1, b.height / 180);
        const roofFill =
          t > 0.72 ? '#cbe0f5' : t > 0.35 ? '#dce7f2' : '#eef3f8';

        if (is3d) {
          // Extrude side walls
          for (let j = 0; j < n - 1; j++) {
            const b0 = basePts[j];
            const b1 = basePts[j + 1];
            const t0 = topPts[j];
            const t1 = topPts[j + 1];
            if (!b0 || !b1 || !t0 || !t1) continue;

            // Simple directional sunlight shading based on edge vector
            const edx = b1[0] - b0[0];
            const shade = edx >= 0 ? '#a9bfd6' : '#8fa8c4';
            ctx.fillStyle = shade;
            ctx.beginPath();
            ctx.moveTo(b0[0], b0[1]);
            ctx.lineTo(b1[0], b1[1]);
            ctx.lineTo(t1[0], t1[1]);
            ctx.lineTo(t0[0], t0[1]);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = 'rgba(71, 95, 122, 0.28)';
            ctx.lineWidth = 0.6;
            ctx.stroke();
          }

          // Sunlit roof cap
          ctx.fillStyle = roofFill;
          ctx.strokeStyle = t > 0.68 ? accentHex : '#7d95b0';
          ctx.lineWidth = t > 0.68 ? 1.1 : 0.75;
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
          // Crisp flat 2D building footprint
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
      }

      // 6. Soft morning sky horizon mist at top in 3D mode (blends far edge cleanly)
      if (is3d) {
        const sky = ctx.createLinearGradient(0, 0, 0, h * 0.28);
        sky.addColorStop(0, 'rgba(198, 226, 255, 0.82)');
        sky.addColorStop(0.55, 'rgba(226, 240, 255, 0.34)');
        sky.addColorStop(1, 'rgba(230, 237, 244, 0)');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h * 0.28);
      }

      // 7. Landmark labels (collision-avoided, frosted crisp pills)
      const placedBoxes: Array<[number, number, number, number]> = [];
      ctx.font = '600 10px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < landmarks.length; i++) {
        const lm = landmarks[i];
        const p = project(lm.lng, lm.lat, 8);
        if (!p) continue;
        if (p[0] < 36 || p[0] > w - 36 || p[1] < 24 || p[1] > h - 24) continue;
        const tw = ctx.measureText(lm.name).width;
        const bw = tw + 12;
        const bh = 17;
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

      // 8. Destination pin marker
      if (destCoords) {
        const dp = project(destCoords[0], destCoords[1], 4);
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
      }

      // 9. Crisp un-squashed live vehicle chevron (always points straight ahead in chase mode)
      const carPt = project(baseLng, baseLat, 0);
      if (carPt) {
        const arrowDeg = is3d ? (isFreeDriving ? 0 : headingDeg - bearingDeg) : headingDeg;
        ctx.save();
        ctx.translate(carPt[0], carPt[1]);
        ctx.rotate((arrowDeg * Math.PI) / 180);

        // Soft drop shadow
        ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
        ctx.beginPath();
        ctx.arc(0, 2, 16, 0, Math.PI * 2);
        ctx.fill();

        // White puck with crisp blue ring
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(0, 0, 14.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Directional navigation arrow
        ctx.fillStyle = '#0284c7';
        ctx.beginPath();
        ctx.moveTo(0, -9);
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
    const bearingDeg = is3d ? (isFreeDriving ? headingDeg : 22) : 0;
    const bRad = (bearingDeg * Math.PI) / 180;
    const scale = 3.8 * zoomMulRef.current;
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
    const factor = e.deltaY > 0 ? 1.12 : 0.9;
    zoomMulRef.current = Math.min(2.8, Math.max(0.55, zoomMulRef.current * factor));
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
