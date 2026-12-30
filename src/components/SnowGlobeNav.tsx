import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { Compass, ExternalLink, Maximize2, Orbit, Square } from 'lucide-react';
import {
  DEFAULT_GLOBE_RENDER,
  DomeEffect,
  GlobeRenderSettings,
  GpsSnapshot,
  NavProvider,
} from '../types/launcher';
import { ActiveRoute, buildRouteForLocation } from '../utils/navRoutes';

// Global TypeScript contract for bidirectional Kotlin <-> Three.js JavaScript bridge
interface IgnisNativeBridgeApi {
  onRouteChanged?: (label: string, distanceKm: number, etaMin: number) => void;
  onNavigationStopped?: () => void;
  onGlobeTapped?: () => void;
  openExternalNav?: (url: string) => void;
  getDeviceInfo?: () => string;
}

interface IgnisGlobeBridgeApi {
  setDestination: (label: string, distanceKm?: number, etaMin?: number) => void;
  stopNavigation: () => void;
  updateGps: (lat: number, lng: number, heading: number, speedKmh: number) => void;
  pulseSpin: () => void;
}

declare global {
  interface Window {
    IgnisNativeBridge?: IgnisNativeBridgeApi;
    IgnisGlobeBridge?: IgnisGlobeBridgeApi;
  }
}

// Pre-allocated math helpers (zero GC inside animation loop)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _vec3D = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();
const _dummy = new THREE.Object3D();

const PROVIDER_LABELS: Record<NavProvider, string> = {
  'google-maps': 'Google Maps',
  waze: 'Waze',
  osmand: 'OsmAnd',
};

const DOME_RADIUS = 1.92;
const DISC_RADIUS = 1.76;
const GROUND_Y = 0.024;
const WATER_Y = 0.017;
const CONTRAIL_POINTS = 54;
const CHEVRON_COUNT = 16;

// Sweeping Doha Corniche coastline (world X at given world Z, curving around Doha Bay)
// East (+X) is Doha Bay water; West (-X) is West Bay / Sheraton / Corniche promenade.
function getCoastX(z: number): number {
  return (
    0.42 +
    0.09 * Math.sin(z * 1.65 + 0.55) -
    0.16 * Math.exp(-Math.pow((z + 1.08) / 0.55, 2)) +
    0.12 * Math.exp(-Math.pow((z - 1.15) / 0.65, 2))
  );
}

// Map disc (world x, z) -> 2D canvas pixel coordinates
function worldToTex(x: number, z: number, size: number): [number, number] {
  const half = size / 2;
  const scale = (size * 0.495) / DISC_RADIUS;
  return [half + x * scale, half + z * scale];
}

// Max safe height inside dome ceiling so no tower clips the glass
function maxHeightInsideDome(x: number, z: number, margin = 0.16): number {
  const r2 = x * x + z * z;
  const maxR = DOME_RADIUS - margin;
  if (r2 >= maxR * maxR) return 0.06;
  return Math.max(0.06, Math.sqrt(maxR * maxR - r2) - GROUND_Y);
}

// ─── SINGLE-SOURCE-OF-TRUTH DOHA ROAD NETWORK & SIGNALIZED INTERSECTIONS ───
interface RoadNodeDef {
  id: string;
  x: number;
  z: number;
  signal?: boolean;
}
interface RoadEdgeDef {
  id: string;
  from: string;
  to: string;
  axis: 'ns' | 'ew';
  curvedCorniche?: boolean;
}

const ROAD_ROWS = [-0.62, -0.14, 0.34, 0.8];
const ROAD_NODES: RoadNodeDef[] = [
  // Al Corniche St sweeping curve (Col 0)
  { id: 'c_n', x: getCoastX(-1.14) - 0.165, z: -1.14 },
  { id: 'c0', x: getCoastX(ROAD_ROWS[0]) - 0.165, z: ROAD_ROWS[0], signal: true },
  { id: 'c1', x: getCoastX(ROAD_ROWS[1]) - 0.165, z: ROAD_ROWS[1], signal: true },
  { id: 'c2', x: getCoastX(ROAD_ROWS[2]) - 0.165, z: ROAD_ROWS[2], signal: true },
  { id: 'c3', x: getCoastX(ROAD_ROWS[3]) - 0.165, z: ROAD_ROWS[3] },
  { id: 'c_s', x: getCoastX(1.22) - 0.165, z: 1.22 },
  // Diplomatic St (Col 1)
  { id: 'd_n', x: -0.54, z: -1.04 },
  { id: 'd0', x: -0.54, z: ROAD_ROWS[0], signal: true },
  { id: 'd1', x: -0.54, z: ROAD_ROWS[1], signal: true },
  { id: 'd2', x: -0.54, z: ROAD_ROWS[2], signal: true },
  { id: 'd3', x: -0.54, z: ROAD_ROWS[3] },
  { id: 'd_s', x: -0.54, z: 1.14 },
  // West Bay West Ave (Col 2)
  { id: 'w0', x: -1.04, z: ROAD_ROWS[0] },
  { id: 'w1', x: -1.04, z: ROAD_ROWS[1] },
  { id: 'w2', x: -1.04, z: ROAD_ROWS[2] },
  { id: 'w3', x: -1.04, z: ROAD_ROWS[3] },
];

const ROAD_NODE_MAP = new Map(ROAD_NODES.map((n) => [n.id, n]));

const ROAD_EDGES: RoadEdgeDef[] = [
  // Corniche NS curved segments
  { id: 'cn_c0', from: 'c_n', to: 'c0', axis: 'ns', curvedCorniche: true },
  { id: 'c0_c1', from: 'c0', to: 'c1', axis: 'ns', curvedCorniche: true },
  { id: 'c1_c2', from: 'c1', to: 'c2', axis: 'ns', curvedCorniche: true },
  { id: 'c2_c3', from: 'c2', to: 'c3', axis: 'ns', curvedCorniche: true },
  { id: 'c3_cs', from: 'c3', to: 'c_s', axis: 'ns', curvedCorniche: true },
  // Diplomatic NS
  { id: 'dn_d0', from: 'd_n', to: 'd0', axis: 'ns' },
  { id: 'd0_d1', from: 'd0', to: 'd1', axis: 'ns' },
  { id: 'd1_d2', from: 'd1', to: 'd2', axis: 'ns' },
  { id: 'd2_d3', from: 'd2', to: 'd3', axis: 'ns' },
  { id: 'd3_ds', from: 'd3', to: 'd_s', axis: 'ns' },
  // West Ave NS
  { id: 'w0_w1', from: 'w0', to: 'w1', axis: 'ns' },
  { id: 'w1_w2', from: 'w1', to: 'w2', axis: 'ns' },
  { id: 'w2_w3', from: 'w2', to: 'w3', axis: 'ns' },
  // East-West cross streets connecting avenues
  { id: 'w0_d0', from: 'w0', to: 'd0', axis: 'ew' },
  { id: 'd0_c0', from: 'd0', to: 'c0', axis: 'ew' },
  { id: 'w1_d1', from: 'w1', to: 'd1', axis: 'ew' },
  { id: 'd1_c1', from: 'd1', to: 'c1', axis: 'ew' },
  { id: 'w2_d2', from: 'w2', to: 'd2', axis: 'ew' },
  { id: 'd2_c2', from: 'd2', to: 'c2', axis: 'ew' },
  { id: 'w3_d3', from: 'w3', to: 'd3', axis: 'ew' },
  { id: 'd3_c3', from: 'd3', to: 'c3', axis: 'ew' },
  // Northern connector wrapping behind Sheraton back to Diplomatic St
  { id: 'dn_cn', from: 'd_n', to: 'c_n', axis: 'ew' },
  // Southern connector looping back
  { id: 'ds_cs', from: 'd_s', to: 'c_s', axis: 'ew' },
];

type VehicleKind = 'sedan' | 'suv' | 'karwa_taxi' | 'police' | 'ambulance' | 'coupe';

interface TrafficDirEdge {
  from: string;
  to: string;
  axis: 'ns' | 'ew';
  curve: THREE.CatmullRomCurve3;
  length: number;
}

function buildDirectedRoadCurves(): {
  edges: TrafficDirEdge[];
  outgoing: Map<string, TrafficDirEdge[]>;
} {
  const edges: TrafficDirEdge[] = [];
  const outgoing = new Map<string, TrafficDirEdge[]>();
  const laneOffset = 0.021; // Right-hand driving offset (Qatar drives on the right)

  const addDir = (fromId: string, toId: string, axis: 'ns' | 'ew', curved: boolean) => {
    const a = ROAD_NODE_MAP.get(fromId)!;
    const b = ROAD_NODE_MAP.get(toId)!;
    const pts: THREE.Vector3[] = [];
    const steps = curved ? 12 : 4;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const z = a.z + (b.z - a.z) * t;
      const baseX = curved ? getCoastX(z) - 0.165 : a.x + (b.x - a.x) * t;
      // Tangent estimate to apply clean right-hand offset
      const z2 = a.z + (b.z - a.z) * Math.min(1, t + 0.05);
      const z1 = a.z + (b.z - a.z) * Math.max(0, t - 0.05);
      const x2 = curved ? getCoastX(z2) - 0.165 : b.x;
      const x1 = curved ? getCoastX(z1) - 0.165 : a.x;
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.max(0.001, Math.hypot(dx, dz));
      // Right-hand perpendicular in XZ (+Y up): right of forward (dx, dz) is (-dz, dx)
      const rx = -dz / len;
      const rz = dx / len;
      pts.push(new THREE.Vector3(baseX + rx * laneOffset, GROUND_Y + 0.002, z + rz * laneOffset));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const edge: TrafficDirEdge = { from: fromId, to: toId, axis, curve, length: curve.getLength() };
    edges.push(edge);
    if (!outgoing.has(fromId)) outgoing.set(fromId, []);
    outgoing.get(fromId)!.push(edge);
  };

  for (const e of ROAD_EDGES) {
    addDir(e.from, e.to, e.axis, Boolean(e.curvedCorniche));
    addDir(e.to, e.from, e.axis, Boolean(e.curvedCorniche));
  }
  return { edges, outgoing };
}

interface SnowGlobeNavProps {
  gps: GpsSnapshot;
  domeEffect: DomeEffect;
  domeSpeed: 'gentle' | 'lively';
  navProvider: NavProvider;
  activeRouteLabel: string | null;
  activeRoute?: ActiveRoute | null;
  isNavigating?: boolean;
  renderSettings?: GlobeRenderSettings;
  onExpandNav: () => void;
  onLaunchExternalNav: (provider?: NavProvider) => void;
  onStopNavigation?: () => void;
  onProgressChange?: (progress: number) => void;
  onExternalDestination?: (route: ActiveRoute) => void;
  compact?: boolean;
  embedded?: boolean;
  ts7Optimized?: boolean;
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

// Carbon-fiber diagonal twill texture + matching bump map for outer bezel
function createCarbonFiberTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  cCtx.fillStyle = '#111419';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#404040';
  bCtx.fillRect(0, 0, size, size);

  const cell = 8;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const diag = ((x / cell) + (y / cell)) % 4;
      const bright = diag === 0 || diag === 1;
      const grad = cCtx.createLinearGradient(x, y, x + cell, y + cell);
      if (bright) {
        grad.addColorStop(0, '#2a3038');
        grad.addColorStop(0.5, '#3b424c');
        grad.addColorStop(1, '#1a1e24');
        bCtx.fillStyle = '#c8c8c8';
      } else {
        grad.addColorStop(0, '#12151a');
        grad.addColorStop(0.5, '#1e232a');
        grad.addColorStop(1, '#0d1014');
        bCtx.fillStyle = '#585858';
      }
      cCtx.fillStyle = grad;
      cCtx.fillRect(x, y, cell, cell);
      bCtx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(14, 2);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(14, 2);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

// Brushed aluminum texture for machined collar
function createBrushedAluminumTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#9aa3ae';
  ctx.fillRect(0, 0, w, h);

  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 900; i++) {
    const y = rand() * h;
    const len = 40 + rand() * 240;
    const x = rand() * w;
    const alpha = 0.04 + rand() * 0.14;
    ctx.strokeStyle = rand() > 0.5 ? `rgba(240,245,250,${alpha})` : `rgba(55,62,72,${alpha})`;
    ctx.lineWidth = 0.7 + rand() * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

// Illuminated cyan compass ring markings (72 ticks + N/E/S/W)
function createCompassRingTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  ctx.clearRect(0, 0, size, size);

  // Subtle translucent dark ring bed
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.49, 0, Math.PI * 2);
  ctx.arc(cx, cy, size * 0.415, 0, Math.PI * 2, true);
  ctx.fillStyle = 'rgba(6, 18, 28, 0.92)';
  ctx.fill();

  // Inner and outer glowing cyan hairline rings
  ctx.strokeStyle = 'rgba(84, 224, 255, 0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.422, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(64, 200, 245, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.484, 0, Math.PI * 2);
  ctx.stroke();

  // 72 degree ticks
  for (let i = 0; i < 72; i++) {
    const deg = i * 5;
    const rad = ((deg - 90) * Math.PI) / 180;
    const isCardinal = deg % 90 === 0;
    const isMajor = deg % 30 === 0;
    const r0 = isCardinal ? size * 0.425 : isMajor ? size * 0.43 : size * 0.442;
    const r1 = size * 0.456;
    ctx.strokeStyle = isCardinal
      ? '#aaf4ff'
      : isMajor
      ? 'rgba(110, 232, 255, 0.92)'
      : 'rgba(80, 198, 232, 0.45)';
    ctx.lineWidth = isCardinal ? 5 : isMajor ? 3 : 1.8;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * r0, cy + Math.sin(rad) * r0);
    ctx.lineTo(cx + Math.cos(rad) * r1, cy + Math.sin(rad) * r1);
    ctx.stroke();
  }

  // Cardinal labels
  const cardinals: Array<{ label: string; deg: number }> = [
    { label: 'N', deg: 0 },
    { label: 'E', deg: 90 },
    { label: 'S', deg: 180 },
    { label: 'W', deg: 270 },
  ];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 34px "Space Grotesk", system-ui, sans-serif';
  for (const c of cardinals) {
    const rad = ((c.deg - 90) * Math.PI) / 180;
    const tx = cx + Math.cos(rad) * (size * 0.468);
    const ty = cy + Math.sin(rad) * (size * 0.468);
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(rad + Math.PI / 2);
    ctx.shadowColor = '#28d8ff';
    ctx.shadowBlur = 12;
    ctx.fillStyle = c.label === 'N' ? '#ffffff' : '#9cf0ff';
    ctx.fillText(c.label, 0, 0);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

// High-detail Doha Corniche ground map texture matching coastX(z)
function createDohaCornicheMapTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.495;

  // Base seabed tone behind the water mesh
  ctx.fillStyle = '#072234';
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  // Warm dusk-lit Doha limestone/desert urban base on land side
  const landGrad = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.15, r * 0.08, cx, cy, r);
  landGrad.addColorStop(0, '#2a3038');
  landGrad.addColorStop(0.55, '#1e242c');
  landGrad.addColorStop(1, '#12161c');
  ctx.fillStyle = landGrad;
  ctx.fillRect(0, 0, size, size);

  // Subtle urban sandstone grid blocks in West Bay / inland Doha
  ctx.strokeStyle = 'rgba(130, 152, 175, 0.14)';
  ctx.lineWidth = 2;
  for (let gx = -1.6; gx <= 0.35; gx += 0.22) {
    const [px] = worldToTex(gx, 0, size);
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, size);
    ctx.stroke();
  }
  for (let gz = -1.6; gz <= 1.6; gz += 0.22) {
    const [, py] = worldToTex(0, gz, size);
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(size * 0.68, py);
    ctx.stroke();
  }

  // Soft warm sandstone plazas around Sheraton & West Bay
  const drawPlaza = (wx: number, wz: number, wr: number, color: string) => {
    const [px, py] = worldToTex(wx, wz, size);
    const pr = wr * (r / DISC_RADIUS);
    const g = ctx.createRadialGradient(px, py, pr * 0.15, px, py, pr);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(30,36,44,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  };
  drawPlaza(0.16, -0.96, 0.36, 'rgba(154, 134, 108, 0.48)');
  drawPlaza(-0.48, -0.62, 0.56, 'rgba(92, 110, 128, 0.34)');
  drawPlaza(-0.56, 0.22, 0.45, 'rgba(105, 96, 84, 0.26)');

  // Lush Corniche Park green crescent belt curving behind promenade
  ctx.beginPath();
  for (let i = 0; i <= 80; i++) {
    const z = -1.8 + (i / 80) * 3.6;
    const [px, py] = worldToTex(getCoastX(z) - 0.04, z, size);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  for (let i = 80; i >= 0; i--) {
    const z = -1.8 + (i / 80) * 3.6;
    const [px, py] = worldToTex(getCoastX(z) - 0.42, z, size);
    ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#214034';
  ctx.fill();

  // Warm illuminated sandstone promenade along the seawall
  ctx.beginPath();
  for (let i = 0; i <= 80; i++) {
    const z = -1.8 + (i / 80) * 3.6;
    const [px, py] = worldToTex(getCoastX(z) + 0.005, z, size);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = '#a89a84';
  ctx.lineWidth = 24;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Dual carriageway Al Corniche Street asphalt ribbon
  ctx.beginPath();
  for (let i = 0; i <= 80; i++) {
    const z = -1.8 + (i / 80) * 3.6;
    const [px, py] = worldToTex(getCoastX(z) - 0.165, z, size);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = '#1b1f26';
  ctx.lineWidth = 42;
  ctx.stroke();

  // Crisp subtle road shoulders
  ctx.strokeStyle = 'rgba(220, 228, 238, 0.28)';
  ctx.lineWidth = 44;
  ctx.stroke();
  ctx.strokeStyle = '#1e232b';
  ctx.lineWidth = 38;
  ctx.stroke();

  // Median divider strip (planted green + curb)
  ctx.strokeStyle = '#2c4f3e';
  ctx.lineWidth = 5;
  ctx.stroke();

  // Dashed lane markings on both sides of Al Corniche St
  ctx.save();
  ctx.setLineDash([12, 12]);
  ctx.strokeStyle = 'rgba(235, 240, 246, 0.48)';
  ctx.lineWidth = 2;
  for (const offset of [-0.13, -0.2]) {
    ctx.beginPath();
    for (let i = 0; i <= 80; i++) {
      const z = -1.8 + (i / 80) * 3.6;
      const [px, py] = worldToTex(getCoastX(z) + offset, z, size);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();

  // Connected West Bay street network matching ROAD_NODES / ROAD_EDGES pixel-for-pixel
  const drawRoadPath = (e: RoadEdgeDef, widthPx: number, color: string) => {
    const a = ROAD_NODE_MAP.get(e.from)!;
    const b = ROAD_NODE_MAP.get(e.to)!;
    ctx.beginPath();
    if (e.curvedCorniche) {
      for (let i = 0; i <= 18; i++) {
        const z = a.z + (b.z - a.z) * (i / 18);
        const [px, py] = worldToTex(getCoastX(z) - 0.165, z, size);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
    } else {
      const [ax, ay] = worldToTex(a.x, a.z, size);
      const [bx, by] = worldToTex(b.x, b.z, size);
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = widthPx;
    ctx.lineCap = 'round';
    ctx.stroke();
  };

  // Curbs & asphalt for all city avenues + cross streets
  for (const e of ROAD_EDGES) {
    if (e.curvedCorniche) continue;
    drawRoadPath(e, 28, 'rgba(205, 214, 224, 0.24)');
  }
  for (const e of ROAD_EDGES) {
    if (e.curvedCorniche) continue;
    drawRoadPath(e, 24, '#1b2028');
  }
  // Dashed lane centerlines on inland streets
  ctx.save();
  ctx.setLineDash([8, 9]);
  for (const e of ROAD_EDGES) {
    if (e.curvedCorniche) continue;
    drawRoadPath(e, 1.8, 'rgba(232, 238, 245, 0.42)');
  }
  ctx.restore();

  // Crisp intersection boxes + white zebra crosswalk bars at signalized junctions
  for (const n of ROAD_NODES) {
    const [ix, iy] = worldToTex(n.x, n.z, size);
    ctx.fillStyle = '#1b2028';
    ctx.beginPath();
    ctx.arc(ix, iy, n.signal ? 18 : 13, 0, Math.PI * 2);
    ctx.fill();

    if (n.signal) {
      ctx.fillStyle = 'rgba(236, 242, 248, 0.65)';
      for (const s of [-9, -3, 3, 9]) {
        ctx.fillRect(ix + s - 1.2, iy - 19, 2.4, 5);
        ctx.fillRect(ix + s - 1.2, iy + 14, 2.4, 5);
        ctx.fillRect(ix - 19, iy + s - 1.2, 5, 2.4);
        ctx.fillRect(ix + 14, iy + s - 1.2, 5, 2.4);
      }
    }
  }

  // Subtle bay floor depth gradient (visible right at coastline edge)
  ctx.beginPath();
  for (let i = 0; i <= 80; i++) {
    const z = -1.8 + (i / 80) * 3.6;
    const [px, py] = worldToTex(getCoastX(z), z, size);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.lineTo(size, size);
  ctx.lineTo(size, 0);
  ctx.closePath();
  const seaGrad = ctx.createLinearGradient(cx + r * 0.1, cy, cx + r * 0.98, cy);
  seaGrad.addColorStop(0, '#0f5e76');
  seaGrad.addColorStop(0.25, '#0b3e5d');
  seaGrad.addColorStop(1, '#051f36');
  ctx.fillStyle = seaGrad;
  ctx.fill();

  // Crisp bright limestone seawall rim
  ctx.beginPath();
  for (let i = 0; i <= 80; i++) {
    const z = -1.8 + (i / 80) * 3.6;
    const [px, py] = worldToTex(getCoastX(z) + 0.002, z, size);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = 'rgba(222, 212, 194, 0.72)';
  ctx.lineWidth = 6;
  ctx.stroke();

  // Museum of Islamic Art peninsula causeway
  ctx.strokeStyle = '#c4baa8';
  ctx.lineWidth = 10;
  ctx.beginPath();
  const [m0x, m0y] = worldToTex(getCoastX(0.76) - 0.02, 0.76, size);
  const [m1x, m1y] = worldToTex(0.66, 0.72, size);
  ctx.moveTo(m0x, m0y);
  ctx.lineTo(m1x, m1y);
  ctx.stroke();

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

// Crisp architectural glass window facade texture for West Bay skyline
function createTowerWindowTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#182b3e';
  ctx.fillRect(0, 0, w, h);

  let seed = 9187;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let y = 6; y < h - 4; y += 10) {
    // Horizontal spandrel mullions
    ctx.fillStyle = 'rgba(10, 18, 28, 0.85)';
    ctx.fillRect(0, y - 2, w, 3);
    for (let x = 4; x < w - 4; x += 12) {
      const lit = rand();
      if (lit > 0.78) {
        ctx.fillStyle = 'rgba(255, 224, 170, 0.82)'; // warm office floor
      } else if (lit > 0.56) {
        ctx.fillStyle = 'rgba(130, 212, 245, 0.65)'; // cool sky reflection
      } else {
        ctx.fillStyle = 'rgba(34, 62, 88, 0.85)';
      }
      ctx.fillRect(x, y + 1, 9, 6);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

// Doha Tower (Burj Qatar) metallic Islamic diagrid lattice texture
function createDiagridLatticeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Warm-amber interior glass core peeking through
  const bg = ctx.createLinearGradient(0, 0, 0, size);
  bg.addColorStop(0, '#3a4a5e');
  bg.addColorStop(0.5, '#1d3247');
  bg.addColorStop(1, '#26384d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Lit interior floor bands
  for (let y = 8; y < size; y += 16) {
    ctx.fillStyle = y % 32 === 8 ? 'rgba(255, 210, 145, 0.42)' : 'rgba(145, 220, 250, 0.25)';
    ctx.fillRect(0, y, size, 4);
  }

  // Crisp silver-champagne interlocking diagrid diamond lattice
  const step = 32;
  ctx.strokeStyle = '#d8d4c8';
  ctx.lineWidth = 3.2;
  for (let i = -size; i < size * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i + size, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
  }

  // Secondary finer lattice cross
  ctx.strokeStyle = 'rgba(205, 198, 182, 0.55)';
  ctx.lineWidth = 1.4;
  for (let i = -size; i < size * 2; i += step / 2) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i + size, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2.2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

// Build Doha Bay water mesh shape aligned strictly to coastX(z) and outer DISC_RADIUS
function buildBayWaterGeometry(): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  const zMin = -DISC_RADIUS + 0.04;
  const zMax = DISC_RADIUS - 0.04;
  const segs = 44;

  // Coast curve (left side of bay in X-Z, mapped onto shape XY with Y = -Z)
  for (let i = 0; i <= segs; i++) {
    const z = zMin + (i / segs) * (zMax - zMin);
    const x = getCoastX(z);
    if (i === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  }

  // Outer circular arc along DISC_RADIUS from south back up to north
  const startAngle = Math.atan2(-zMax, getCoastX(zMax));
  const endAngle = Math.atan2(-zMin, getCoastX(zMin));
  const arcSteps = 40;
  for (let i = 1; i <= arcSteps; i++) {
    const a = startAngle + (i / arcSteps) * (endAngle - startAngle);
    shape.lineTo(Math.cos(a) * (DISC_RADIUS - 0.01), Math.sin(a) * (DISC_RADIUS - 0.01));
  }
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape, 12);
  geo.rotateX(-Math.PI / 2); // now lies flat in XZ plane at y = 0
  return geo;
}

// Flat curved road-hugging route ribbon geometry (no round tube distortion)
function buildFlatRibbonGeometry(
  curve: THREE.CatmullRomCurve3,
  halfWidth: number,
  yOffset: number,
  segments = 96
): THREE.BufferGeometry {
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const uvs = new Float32Array((segments + 1) * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPoint(t, _vec3A);
    curve.getTangent(t, _vec3B);
    // Horizontal normal perpendicular to tangent
    _vec3C.set(-_vec3B.z, 0, _vec3B.x).normalize();

    const li = i * 6;
    positions[li] = _vec3A.x + _vec3C.x * halfWidth;
    positions[li + 1] = GROUND_Y + yOffset;
    positions[li + 2] = _vec3A.z + _vec3C.z * halfWidth;
    positions[li + 3] = _vec3A.x - _vec3C.x * halfWidth;
    positions[li + 4] = GROUND_Y + yOffset;
    positions[li + 5] = _vec3A.z - _vec3C.z * halfWidth;

    const ui = i * 4;
    uvs[ui] = 0;
    uvs[ui + 1] = t;
    uvs[ui + 2] = 1;
    uvs[ui + 3] = t;

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Build iconic stepped pyramid Sheraton Grand Doha Resort & Convention Hotel
function buildSheratonHotel(disposables: Array<{ dispose: () => void }>): THREE.Group {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xe6dccb,
    roughness: 0.58,
    metalness: 0.1,
  });
  const finMat = new THREE.MeshStandardMaterial({
    color: 0xd2c4ac,
    roughness: 0.62,
    metalness: 0.08,
  });
  const glassBandMat = new THREE.MeshStandardMaterial({
    color: 0x162939,
    emissive: 0x5c3e1e,
    emissiveIntensity: 0.58,
    roughness: 0.16,
    metalness: 0.78,
  });
  const podiumMat = new THREE.MeshStandardMaterial({
    color: 0xc2b49b,
    roughness: 0.74,
    metalness: 0.05,
  });
  const crownMat = new THREE.MeshStandardMaterial({
    color: 0xfff0c8,
    emissive: 0xffd27a,
    emissiveIntensity: 0.72,
    roughness: 0.22,
    metalness: 0.3,
  });
  disposables.push(stoneMat, finMat, glassBandMat, podiumMat, crownMat);

  // Broad landscaped waterfront podium terrace + grand entry canopy
  const podGeo = new THREE.BoxGeometry(0.26, 0.022, 0.23);
  const pod = new THREE.Mesh(podGeo, podiumMat);
  pod.position.y = 0.011;
  pod.receiveShadow = true;
  pod.castShadow = true;
  group.add(pod);

  const entryGeo = new THREE.BoxGeometry(0.09, 0.018, 0.055);
  const entry = new THREE.Mesh(entryGeo, finMat);
  entry.position.set(0, 0.026, 0.105);
  group.add(entry);
  disposables.push(podGeo, entryGeo);

  // 8 stepped A-frame pyramid ziggurat tiers with recessed warm-glazed balconies
  const tiers = 8;
  let curY = 0.022;
  for (let i = 0; i < tiers; i++) {
    const f = 1 - i / tiers;
    const w = 0.21 * f + 0.03;
    const d = 0.17 * f + 0.028;
    const h = 0.028;

    const glassGeo = new THREE.BoxGeometry(w * 0.9, h * 0.6, d * 0.9);
    const glass = new THREE.Mesh(glassGeo, glassBandMat);
    glass.position.y = curY + h * 0.3;
    group.add(glass);

    const slabGeo = new THREE.BoxGeometry(w, h * 0.4, d);
    const slab = new THREE.Mesh(slabGeo, stoneMat);
    slab.position.y = curY + h * 0.8;
    slab.castShadow = true;
    slab.receiveShadow = true;
    group.add(slab);

    disposables.push(glassGeo, slabGeo);
    curY += h;
  }

  // Iconic sloped diagonal structural buttresses matching real Sheraton ribs
  const ribGeo = new THREE.BoxGeometry(0.016, curY * 1.12, 0.024);
  for (const side of [-1, 1]) {
    const rib = new THREE.Mesh(ribGeo, finMat);
    rib.position.set(side * 0.055, curY * 0.5, 0);
    rib.rotation.z = side * 0.38;
    group.add(rib);
  }
  disposables.push(ribGeo);

  // Lit atrium skylight peak
  const capGeo = new THREE.ConeGeometry(0.026, 0.032, 4);
  capGeo.rotateY(Math.PI / 4);
  const cap = new THREE.Mesh(capGeo, crownMat);
  cap.position.y = curY + 0.016;
  group.add(cap);
  disposables.push(capGeo);

  return group;
}

// Build Doha Tower (Burj Qatar) — Jean Nouvel bullet skyscraper with mashrabiya diagrid screen
function buildDohaTower(
  diagridTex: THREE.CanvasTexture,
  disposables: Array<{ dispose: () => void }>
): THREE.Group {
  const group = new THREE.Group();

  const pts = [
    new THREE.Vector2(0.044, 0.0),
    new THREE.Vector2(0.047, 0.14),
    new THREE.Vector2(0.048, 0.32),
    new THREE.Vector2(0.046, 0.49),
    new THREE.Vector2(0.04, 0.63),
    new THREE.Vector2(0.03, 0.72),
    new THREE.Vector2(0.016, 0.78),
    new THREE.Vector2(0.005, 0.81),
    new THREE.Vector2(0.0, 0.82),
  ];
  const latheGeo = new THREE.LatheGeometry(pts, 32);
  const towerMat = new THREE.MeshStandardMaterial({
    map: diagridTex,
    roughness: 0.25,
    metalness: 0.82,
    emissive: 0x4b3822,
    emissiveIntensity: 0.32,
  });
  const baseGeo = new THREE.CylinderGeometry(0.068, 0.072, 0.022, 24);
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0xc8c0b4,
    roughness: 0.65,
    metalness: 0.18,
  });
  const collarRingGeo = new THREE.TorusGeometry(0.046, 0.0035, 8, 28);
  collarRingGeo.rotateX(Math.PI / 2);
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0xe6decb,
    metalness: 0.9,
    roughness: 0.22,
  });
  const spireGeo = new THREE.CylinderGeometry(0.0018, 0.0045, 0.115, 8);
  const spireMat = new THREE.MeshStandardMaterial({
    color: 0xe8edf4,
    metalness: 0.95,
    roughness: 0.16,
  });
  const beaconGeo = new THREE.SphereGeometry(0.009, 10, 10);
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff5a5a });

  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.y = 0.011;
  base.receiveShadow = true;

  const tower = new THREE.Mesh(latheGeo, towerMat);
  tower.position.y = 0.022;
  tower.castShadow = true;

  const collar1 = new THREE.Mesh(collarRingGeo, collarMat);
  collar1.position.y = 0.48;
  const collar2 = new THREE.Mesh(collarRingGeo, collarMat);
  collar2.scale.set(0.68, 1, 0.68);
  collar2.position.y = 0.72;

  const spire = new THREE.Mesh(spireGeo, spireMat);
  spire.position.y = 0.82 + 0.056;

  const beacon = new THREE.Mesh(beaconGeo, beaconMat);
  beacon.position.y = 0.82 + 0.114;

  group.add(base, tower, collar1, collar2, spire, beacon);
  disposables.push(
    latheGeo,
    towerMat,
    baseGeo,
    baseMat,
    collarRingGeo,
    collarMat,
    spireGeo,
    spireMat,
    beaconGeo,
    beaconMat
  );
  return group;
}

// Build Tornado Tower (QIPCO) — iconic hyperboloid hourglass diagrid tower with cyan crown ring
function buildTornadoTower(
  diagridTex: THREE.CanvasTexture,
  disposables: Array<{ dispose: () => void }>
): THREE.Group {
  const group = new THREE.Group();
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const y = t * 0.54;
    // Hyperboloid waist pinch around t = 0.52
    const waist = 0.032 + 0.026 * Math.pow((t - 0.52) / 0.52, 2);
    pts.push(new THREE.Vector2(waist, y));
  }
  const bodyGeo = new THREE.LatheGeometry(pts, 28);
  const bodyMat = new THREE.MeshStandardMaterial({
    map: diagridTex,
    color: 0xaad8f0,
    emissive: 0x0e3b5c,
    emissiveIntensity: 0.42,
    metalness: 0.86,
    roughness: 0.22,
  });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = 0.018;
  body.castShadow = true;

  const baseGeo = new THREE.CylinderGeometry(0.064, 0.07, 0.018, 24);
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x2a333f, roughness: 0.6 });
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.y = 0.009;

  // Signature glowing cyan rooftop halo ring
  const ringGeo = new THREE.TorusGeometry(0.056, 0.005, 10, 32);
  ringGeo.rotateX(Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x52ecff });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.56;

  // Helipad crown disc
  const padGeo = new THREE.CylinderGeometry(0.044, 0.044, 0.008, 20);
  const padMat = new THREE.MeshStandardMaterial({ color: 0x1c2836, roughness: 0.4 });
  const pad = new THREE.Mesh(padGeo, padMat);
  pad.position.y = 0.564;

  group.add(base, body, ring, pad);
  disposables.push(bodyGeo, bodyMat, baseGeo, baseMat, ringGeo, ringMat, padGeo, padMat);
  return group;
}

// Build Al Bidda Tower — unmistakable twisted spiraling triangular glass tower
function buildAlBiddaTower(
  windowTex: THREE.CanvasTexture,
  disposables: Array<{ dispose: () => void }>
): THREE.Group {
  const group = new THREE.Group();
  const glassMat = new THREE.MeshStandardMaterial({
    map: windowTex,
    color: 0x8bcbe8,
    emissive: 0x123850,
    emissiveIntensity: 0.36,
    metalness: 0.85,
    roughness: 0.16,
  });
  const finMat = new THREE.MeshStandardMaterial({
    color: 0xe2eaf2,
    metalness: 0.88,
    roughness: 0.22,
  });
  const segGeo = new THREE.CylinderGeometry(0.048, 0.051, 0.056, 3);
  const segs = 10;
  for (let i = 0; i < segs; i++) {
    const seg = new THREE.Mesh(segGeo, glassMat);
    const scale = 1 - i * 0.025;
    seg.scale.set(scale, 1, scale);
    seg.position.y = 0.028 + i * 0.054;
    seg.rotation.y = i * 0.14;
    seg.castShadow = true;
    group.add(seg);
  }
  // Slanted crown cap
  const capGeo = new THREE.CylinderGeometry(0.015, 0.036, 0.036, 3);
  const cap = new THREE.Mesh(capGeo, finMat);
  cap.position.y = 0.028 + segs * 0.054 + 0.008;
  cap.rotation.y = segs * 0.14;
  group.add(cap);

  disposables.push(glassMat, finMat, segGeo, capGeo);
  return group;
}

// Build World Trade Center Doha — slicing white curved fin blade piercing glass oval tower
function buildWtcDoha(
  windowTex: THREE.CanvasTexture,
  disposables: Array<{ dispose: () => void }>
): THREE.Group {
  const group = new THREE.Group();
  const glassMat = new THREE.MeshStandardMaterial({
    map: windowTex,
    color: 0x7cb8d8,
    emissive: 0x0f3248,
    emissiveIntensity: 0.32,
    metalness: 0.82,
    roughness: 0.18,
  });
  const bladeMat = new THREE.MeshStandardMaterial({
    color: 0xeef3f8,
    emissive: 0x69b8e0,
    emissiveIntensity: 0.14,
    metalness: 0.65,
    roughness: 0.25,
  });

  const coreGeo = new THREE.CylinderGeometry(0.044, 0.048, 0.44, 18);
  const core = new THREE.Mesh(coreGeo, glassMat);
  core.scale.set(1.25, 1, 0.78);
  core.position.y = 0.22;
  core.castShadow = true;
  group.add(core);

  // Slicing iconic sail-blade fin
  const bladeGeo = new THREE.BoxGeometry(0.012, 0.56, 0.13);
  const blade = new THREE.Mesh(bladeGeo, bladeMat);
  blade.position.y = 0.28;
  blade.rotation.y = 0.32;
  group.add(blade);

  const podGeo = new THREE.BoxGeometry(0.14, 0.02, 0.1);
  const pod = new THREE.Mesh(podGeo, bladeMat);
  pod.position.y = 0.01;
  group.add(pod);

  disposables.push(glassMat, bladeMat, coreGeo, bladeGeo, podGeo);
  return group;
}

// Build Kempinski Residences & Suites — stepped champagne-pearl skyscraper
function buildKempinskiTower(
  windowTex: THREE.CanvasTexture,
  disposables: Array<{ dispose: () => void }>
): THREE.Group {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    map: windowTex,
    color: 0xe0d2b8,
    emissive: 0x45321e,
    emissiveIntensity: 0.28,
    metalness: 0.72,
    roughness: 0.24,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xf4ece0,
    metalness: 0.55,
    roughness: 0.32,
  });
  const mainGeo = new THREE.BoxGeometry(0.095, 0.46, 0.072);
  const main = new THREE.Mesh(mainGeo, bodyMat);
  main.position.y = 0.23;
  main.castShadow = true;
  group.add(main);

  const wingGeo = new THREE.BoxGeometry(0.048, 0.38, 0.068);
  const wing = new THREE.Mesh(wingGeo, trimMat);
  wing.position.set(0.055, 0.19, -0.008);
  group.add(wing);

  const crownGeo = new THREE.BoxGeometry(0.11, 0.018, 0.076);
  const crown = new THREE.Mesh(crownGeo, trimMat);
  crown.position.y = 0.469;
  group.add(crown);

  disposables.push(bodyMat, trimMat, mainGeo, wingGeo, crownGeo);
  return group;
}

// Build Al Fardan / Qatar Navigation Tower — curved twin-wing blue glass tower
function buildAlFardanTower(
  windowTex: THREE.CanvasTexture,
  disposables: Array<{ dispose: () => void }>
): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    map: windowTex,
    color: 0x8fcbe8,
    emissive: 0x103854,
    emissiveIntensity: 0.35,
    metalness: 0.88,
    roughness: 0.16,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xdbe6f0,
    metalness: 0.85,
    roughness: 0.22,
  });
  const g1 = new THREE.CylinderGeometry(0.042, 0.046, 0.4, 16);
  const m1 = new THREE.Mesh(g1, mat);
  m1.scale.set(1.15, 1, 0.65);
  m1.position.y = 0.2;
  m1.castShadow = true;
  group.add(m1);

  const g2 = new THREE.BoxGeometry(0.022, 0.46, 0.04);
  const m2 = new THREE.Mesh(g2, trimMat);
  m2.position.set(0, 0.23, 0);
  group.add(m2);

  disposables.push(mat, trimMat, g1, g2);
  return group;
}

// Build Palm Towers — twin fluted hexagonal glass skyscrapers on shared podium
function buildPalmTowers(
  windowTex: THREE.CanvasTexture,
  disposables: Array<{ dispose: () => void }>
): THREE.Group {
  const group = new THREE.Group();

  const glassMat = new THREE.MeshStandardMaterial({
    map: windowTex,
    color: 0x9cd2ea,
    emissive: 0x16425a,
    emissiveIntensity: 0.34,
    roughness: 0.18,
    metalness: 0.84,
  });
  const ribMat = new THREE.MeshStandardMaterial({
    color: 0xdce4ee,
    metalness: 0.9,
    roughness: 0.24,
  });
  const podiumGeo = new THREE.BoxGeometry(0.185, 0.032, 0.095);
  const podiumMat = new THREE.MeshStandardMaterial({
    color: 0x26313e,
    roughness: 0.52,
    metalness: 0.32,
  });
  const podium = new THREE.Mesh(podiumGeo, podiumMat);
  podium.position.y = 0.016;
  group.add(podium);

  const hexGeo = new THREE.CylinderGeometry(0.035, 0.042, 0.56, 6);
  const crownGeo = new THREE.CylinderGeometry(0.018, 0.036, 0.055, 6);
  const finGeo = new THREE.BoxGeometry(0.007, 0.6, 0.013);

  for (const ox of [-0.048, 0.048]) {
    const tower = new THREE.Mesh(hexGeo, glassMat);
    tower.position.set(ox, 0.3, ox > 0 ? 0.008 : -0.008);
    tower.castShadow = true;
    group.add(tower);

    const crown = new THREE.Mesh(crownGeo, ribMat);
    crown.position.set(ox, 0.605, tower.position.z);
    group.add(crown);

    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const fin = new THREE.Mesh(finGeo, ribMat);
      fin.position.set(
        ox + Math.cos(a) * 0.039,
        0.32,
        tower.position.z + Math.sin(a) * 0.039
      );
      fin.rotation.y = -a;
      group.add(fin);
    }
  }

  disposables.push(glassMat, ribMat, podiumGeo, podiumMat, hexGeo, crownGeo, finGeo);
  return group;
}

// Build Museum of Islamic Art inspired I.M. Pei limestone geometric monument
function buildMiaMuseum(disposables: Array<{ dispose: () => void }>): THREE.Group {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xe6dcc8,
    roughness: 0.66,
    metalness: 0.05,
  });
  const archMat = new THREE.MeshStandardMaterial({
    color: 0x1e2c38,
    emissive: 0x9b7236,
    emissiveIntensity: 0.35,
    roughness: 0.22,
    metalness: 0.48,
  });

  const islandGeo = new THREE.CylinderGeometry(0.135, 0.15, 0.022, 18);
  const island = new THREE.Mesh(islandGeo, stoneMat);
  island.position.y = 0.011;
  group.add(island);

  const b1Geo = new THREE.BoxGeometry(0.145, 0.044, 0.145);
  const b1 = new THREE.Mesh(b1Geo, stoneMat);
  b1.position.y = 0.044;
  group.add(b1);

  const b2Geo = new THREE.BoxGeometry(0.1, 0.044, 0.1);
  const b2 = new THREE.Mesh(b2Geo, stoneMat);
  b2.position.y = 0.088;
  b2.rotation.y = Math.PI / 4;
  group.add(b2);

  const b3Geo = new THREE.BoxGeometry(0.06, 0.038, 0.06);
  const b3 = new THREE.Mesh(b3Geo, stoneMat);
  b3.position.y = 0.128;
  group.add(b3);

  const winGeo = new THREE.BoxGeometry(0.03, 0.026, 0.066);
  const win = new THREE.Mesh(winGeo, archMat);
  win.position.y = 0.126;
  group.add(win);

  const wingGeo = new THREE.BoxGeometry(0.048, 0.032, 0.11);
  const wing = new THREE.Mesh(wingGeo, stoneMat);
  wing.position.set(-0.088, 0.038, 0);
  group.add(wing);

  disposables.push(stoneMat, archMat, islandGeo, b1Geo, b2Geo, b3Geo, winGeo, wingGeo);
  return group;
}

// Build 3D Traffic Signal Pole with glowing red / amber / green lenses for NS and EW directions
interface TrafficSignalRig {
  nodeId: string;
  phaseOffset: number;
  nsRed: THREE.MeshBasicMaterial;
  nsAmber: THREE.MeshBasicMaterial;
  nsGreen: THREE.MeshBasicMaterial;
  ewRed: THREE.MeshBasicMaterial;
  ewAmber: THREE.MeshBasicMaterial;
  ewGreen: THREE.MeshBasicMaterial;
  state: 'ns_green' | 'ns_amber' | 'all_red_1' | 'ew_green' | 'ew_amber' | 'all_red_2';
}

function buildTrafficSignal(
  node: RoadNodeDef,
  phaseOffset: number,
  disposables: Array<{ dispose: () => void }>
): { group: THREE.Group; rig: TrafficSignalRig } {
  const group = new THREE.Group();
  group.position.set(node.x + 0.048, GROUND_Y, node.z + 0.048);

  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x222830,
    metalness: 0.78,
    roughness: 0.4,
  });
  const poleGeo = new THREE.CylinderGeometry(0.004, 0.0055, 0.092, 6);
  const pole = new THREE.Mesh(poleGeo, poleMat);
  pole.position.y = 0.046;
  group.add(pole);

  const boxGeo = new THREE.BoxGeometry(0.014, 0.034, 0.014);
  const box = new THREE.Mesh(boxGeo, poleMat);
  box.position.y = 0.088;
  group.add(box);

  const lensGeo = new THREE.SphereGeometry(0.0038, 6, 6);
  const mkLens = (col: number) => {
    const m = new THREE.MeshBasicMaterial({ color: col });
    disposables.push(m);
    return m;
  };
  const nsRed = mkLens(0xff2e2e);
  const nsAmber = mkLens(0x3a2a10);
  const nsGreen = mkLens(0x103a1c);
  const ewRed = mkLens(0x3a1212);
  const ewAmber = mkLens(0x3a2a10);
  const ewGreen = mkLens(0x28ff78);

  const addLens = (mat: THREE.MeshBasicMaterial, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(lensGeo, mat);
    m.position.set(x, y, z);
    group.add(m);
  };
  addLens(nsRed, 0, 0.098, 0.008);
  addLens(nsAmber, 0, 0.088, 0.008);
  addLens(nsGreen, 0, 0.078, 0.008);
  addLens(ewRed, 0.008, 0.098, 0);
  addLens(ewAmber, 0.008, 0.088, 0);
  addLens(ewGreen, 0.008, 0.078, 0);

  disposables.push(poleMat, poleGeo, boxGeo, lensGeo);
  return {
    group,
    rig: {
      nodeId: node.id,
      phaseOffset,
      nsRed,
      nsAmber,
      nsGreen,
      ewRed,
      ewAmber,
      ewGreen,
      state: 'ns_green',
    },
  };
}

// Build traditional white Qatari Dhow sailboat with lateen sail & faint wake
function buildDhowBoat(disposables: Array<{ dispose: () => void }>): {
  group: THREE.Group;
  wakeMesh: THREE.Mesh;
} {
  const group = new THREE.Group();

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x3b2618,
    roughness: 0.62,
    metalness: 0.08,
  });
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0xded4c3,
    roughness: 0.7,
    metalness: 0.04,
  });
  const sailMat = new THREE.MeshStandardMaterial({
    color: 0xf7f8fa,
    emissive: 0xc2d8ea,
    emissiveIntensity: 0.18,
    roughness: 0.55,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x5c3c24,
    roughness: 0.75,
  });
  const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffd78c });

  // Pointed hull shape along +Z forward
  const hullShape = new THREE.Shape();
  hullShape.moveTo(0, 0.095); // bow
  hullShape.quadraticCurveTo(0.032, 0.04, 0.028, -0.05);
  hullShape.lineTo(0.02, -0.082);
  hullShape.lineTo(-0.02, -0.082);
  hullShape.lineTo(-0.028, -0.05);
  hullShape.quadraticCurveTo(-0.032, 0.04, 0, 0.095);
  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 2,
  });
  hullGeo.rotateX(Math.PI / 2);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.position.y = 0.022;
  group.add(hull);

  // Cream deck & stern cabin
  const cabinGeo = new THREE.BoxGeometry(0.034, 0.018, 0.036);
  const cabin = new THREE.Mesh(cabinGeo, deckMat);
  cabin.position.set(0, 0.031, -0.048);
  group.add(cabin);

  // Raked mast
  const mastGeo = new THREE.CylinderGeometry(0.0022, 0.0035, 0.145, 6);
  const mast = new THREE.Mesh(mastGeo, woodMat);
  mast.position.set(0, 0.09, 0.012);
  mast.rotation.x = 0.1;
  group.add(mast);

  // Angled lateen spar
  const sparGeo = new THREE.CylinderGeometry(0.0018, 0.0022, 0.165, 6);
  const spar = new THREE.Mesh(sparGeo, woodMat);
  spar.position.set(0.003, 0.118, 0.018);
  spar.rotation.x = -0.78;
  group.add(spar);

  // Sculpted billowing white triangular lateen sail
  const sailGeo = new THREE.BufferGeometry();
  const sailVerts = new Float32Array([
    0.0, 0.045, 0.072,   // forward tack
    0.0, 0.175, -0.036,  // upper peak
    0.016, 0.076, -0.042, // billowed clew
    0.0, 0.045, 0.072,
    0.016, 0.076, -0.042,
    0.01, 0.112, 0.015,  // mid billow
  ]);
  sailGeo.setAttribute('position', new THREE.BufferAttribute(sailVerts, 3));
  sailGeo.computeVertexNormals();
  const sail = new THREE.Mesh(sailGeo, sailMat);
  group.add(sail);

  // Tiny warm stern lantern
  const lanternGeo = new THREE.SphereGeometry(0.0055, 6, 6);
  const lantern = new THREE.Mesh(lanternGeo, lanternMat);
  lantern.position.set(0, 0.045, -0.068);
  group.add(lantern);

  // Faint V-wake on water surface behind dhow
  const wakeShape = new THREE.Shape();
  wakeShape.moveTo(0, -0.065);
  wakeShape.lineTo(0.055, -0.24);
  wakeShape.lineTo(0.034, -0.24);
  wakeShape.lineTo(0, -0.092);
  wakeShape.lineTo(-0.034, -0.24);
  wakeShape.lineTo(-0.055, -0.24);
  wakeShape.closePath();
  const wakeGeo = new THREE.ShapeGeometry(wakeShape);
  wakeGeo.rotateX(Math.PI / 2);
  const wakeMat = new THREE.MeshBasicMaterial({
    color: 0xdff8ff,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const wakeMesh = new THREE.Mesh(wakeGeo, wakeMat);
  wakeMesh.position.y = 0.004;
  group.add(wakeMesh);

  disposables.push(
    hullMat,
    deckMat,
    sailMat,
    woodMat,
    lanternMat,
    hullGeo,
    cabinGeo,
    mastGeo,
    sparGeo,
    sailGeo,
    lanternGeo,
    wakeGeo,
    wakeMat
  );

  return { group, wakeMesh };
}

// Build iconic Qatar Airways miniature airliner (white fuselage, deep burgundy tail)
function buildQatarAirwaysPlane(disposables: Array<{ dispose: () => void }>): THREE.Group {
  const group = new THREE.Group();

  const whiteMat = new THREE.MeshStandardMaterial({
    color: 0xf7f8fb,
    roughness: 0.24,
    metalness: 0.18,
  });
  const burgundyMat = new THREE.MeshStandardMaterial({
    color: 0x5c0632, // Qatar Airways signature deep burgundy / maroon
    roughness: 0.32,
    metalness: 0.16,
  });
  const engineMat = new THREE.MeshStandardMaterial({
    color: 0xc8d0dc,
    roughness: 0.28,
    metalness: 0.78,
  });
  const windowBandMat = new THREE.MeshBasicMaterial({ color: 0x101824 });
  const redNavMat = new THREE.MeshBasicMaterial({ color: 0xff3b3b });
  const greenNavMat = new THREE.MeshBasicMaterial({ color: 0x35e26b });

  // Tapered fuselage aligned along +Z (nose at +Z, tail at -Z)
  const fusePts = [
    new THREE.Vector2(0.0, -0.105),
    new THREE.Vector2(0.006, -0.095),
    new THREE.Vector2(0.013, -0.06),
    new THREE.Vector2(0.015, 0.04),
    new THREE.Vector2(0.012, 0.082),
    new THREE.Vector2(0.005, 0.102),
    new THREE.Vector2(0.0, 0.108),
  ];
  const fuseGeo = new THREE.LatheGeometry(fusePts, 14);
  fuseGeo.rotateX(Math.PI / 2);
  const fuse = new THREE.Mesh(fuseGeo, whiteMat);
  group.add(fuse);

  // Dark cockpit windshield
  const glassGeo = new THREE.BoxGeometry(0.016, 0.007, 0.012);
  const glass = new THREE.Mesh(glassGeo, windowBandMat);
  glass.position.set(0, 0.008, 0.084);
  group.add(glass);

  // Swept main wings (built as a single extruded airfoil silhouette)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0.025);
  wingShape.lineTo(0.115, -0.032);
  wingShape.lineTo(0.115, -0.046);
  wingShape.lineTo(0, -0.014);
  wingShape.lineTo(-0.115, -0.046);
  wingShape.lineTo(-0.115, -0.032);
  wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.0035,
    bevelEnabled: false,
  });
  wingGeo.rotateX(Math.PI / 2);
  const wing = new THREE.Mesh(wingGeo, whiteMat);
  wing.position.y = 0.001;
  group.add(wing);

  // Twin under-wing engines
  const engGeo = new THREE.CylinderGeometry(0.006, 0.0065, 0.028, 10);
  engGeo.rotateX(Math.PI / 2);
  for (const ex of [-0.042, 0.042]) {
    const eng = new THREE.Mesh(engGeo, engineMat);
    eng.position.set(ex, -0.006, 0.004);
    group.add(eng);
  }

  // Horizontal stabilizers
  const hStabShape = new THREE.Shape();
  hStabShape.moveTo(0, 0.008);
  hStabShape.lineTo(0.042, -0.018);
  hStabShape.lineTo(0.042, -0.026);
  hStabShape.lineTo(0, -0.014);
  hStabShape.lineTo(-0.042, -0.026);
  hStabShape.lineTo(-0.042, -0.018);
  hStabShape.closePath();
  const hStabGeo = new THREE.ExtrudeGeometry(hStabShape, {
    depth: 0.0025,
    bevelEnabled: false,
  });
  hStabGeo.rotateX(Math.PI / 2);
  const hStab = new THREE.Mesh(hStabGeo, whiteMat);
  hStab.position.set(0, 0.004, -0.082);
  group.add(hStab);

  // Signature deep burgundy vertical tail fin
  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, 0);
  tailShape.lineTo(0.032, 0);
  tailShape.lineTo(0.012, 0.042);
  tailShape.lineTo(-0.005, 0.042);
  tailShape.closePath();
  const tailGeo = new THREE.ExtrudeGeometry(tailShape, {
    depth: 0.004,
    bevelEnabled: true,
    bevelThickness: 0.001,
    bevelSize: 0.001,
    bevelSegments: 1,
  });
  tailGeo.rotateY(Math.PI / 2);
  const tail = new THREE.Mesh(tailGeo, burgundyMat);
  tail.position.set(-0.002, 0.006, -0.072);
  group.add(tail);

  // Wingtip navigation lights (port red / starboard green)
  const navGeo = new THREE.SphereGeometry(0.0038, 6, 6);
  const redLight = new THREE.Mesh(navGeo, redNavMat);
  redLight.position.set(-0.114, 0.002, -0.039);
  const greenLight = new THREE.Mesh(navGeo, greenNavMat);
  greenLight.position.set(0.114, 0.002, -0.039);
  group.add(redLight, greenLight);

  disposables.push(
    whiteMat,
    burgundyMat,
    engineMat,
    windowBandMat,
    redNavMat,
    greenNavMat,
    fuseGeo,
    glassGeo,
    wingGeo,
    engGeo,
    hStabGeo,
    tailGeo,
    navGeo
  );

  return group;
}

// Build composite Doha vehicles: sedans, SUVs, Karwa teal taxi, Police/Lekhwiya & Hamad Ambulance
function buildMiniatureVehicle(
  kind: VehicleKind,
  paintColor: number,
  disposables: Array<{ dispose: () => void }>
): {
  group: THREE.Group;
  flashRed?: THREE.MeshBasicMaterial;
  flashBlue?: THREE.MeshBasicMaterial;
} {
  const car = new THREE.Group();

  const bodyColor =
    kind === 'karwa_taxi'
      ? 0x18a39c
      : kind === 'ambulance'
      ? 0xf7f8fb
      : kind === 'police'
      ? 0x101c34
      : paintColor;

  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: kind === 'ambulance' ? 0.36 : 0.25,
    metalness: kind === 'ambulance' ? 0.2 : 0.62,
  });
  const cabinMat = new THREE.MeshStandardMaterial({
    color: 0x0e1824,
    roughness: 0.14,
    metalness: 0.85,
  });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff4d6 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff3b3b });
  disposables.push(bodyMat, cabinMat, headMat, tailMat);

  if (kind === 'ambulance') {
    // Boxy Hamad Medical Ambulance with crimson rescue stripe & roof beacons
    const cabGeo = new THREE.BoxGeometry(0.034, 0.022, 0.026);
    const cab = new THREE.Mesh(cabGeo, bodyMat);
    cab.position.set(0, 0.013, 0.025);
    const boxGeo = new THREE.BoxGeometry(0.038, 0.032, 0.056);
    const box = new THREE.Mesh(boxGeo, bodyMat);
    box.position.set(0, 0.018, -0.014);
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xe6202a });
    const stripeGeo = new THREE.BoxGeometry(0.0395, 0.008, 0.056);
    const stripe = new THREE.Mesh(stripeGeo, stripeMat);
    stripe.position.set(0, 0.018, -0.014);
    const windGeo = new THREE.BoxGeometry(0.03, 0.01, 0.006);
    const wind = new THREE.Mesh(windGeo, cabinMat);
    wind.position.set(0, 0.02, 0.036);
    car.add(cab, box, stripe, wind);

    const flashRed = new THREE.MeshBasicMaterial({ color: 0xff2828 });
    const flashBlue = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const beaconGeo = new THREE.BoxGeometry(0.013, 0.006, 0.009);
    const b1 = new THREE.Mesh(beaconGeo, flashRed);
    b1.position.set(-0.009, 0.037, 0.006);
    const b2 = new THREE.Mesh(beaconGeo, flashBlue);
    b2.position.set(0.009, 0.037, 0.006);
    car.add(b1, b2);

    const lightGeo = new THREE.BoxGeometry(0.008, 0.004, 0.003);
    for (const lx of [-0.011, 0.011]) {
      const hl = new THREE.Mesh(lightGeo, headMat);
      hl.position.set(lx, 0.01, 0.039);
      car.add(hl);
      const tl = new THREE.Mesh(lightGeo, tailMat);
      tl.position.set(lx, 0.012, -0.043);
      car.add(tl);
    }
    disposables.push(cabGeo, boxGeo, stripeMat, stripeGeo, windGeo, flashRed, flashBlue, beaconGeo, lightGeo);
    return { group: car, flashRed, flashBlue };
  }

  const isSuv = kind === 'suv' || kind === 'police';
  const isCoupe = kind === 'coupe';
  const bodyW = isSuv ? 0.034 : 0.03;
  const bodyH = isSuv ? 0.017 : isCoupe ? 0.011 : 0.013;
  const bodyL = isSuv ? 0.072 : isCoupe ? 0.062 : 0.066;

  const bodyGeo = new THREE.BoxGeometry(bodyW, bodyH, bodyL);
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = bodyH * 0.5 + 0.002;
  car.add(body);

  const cabH = isSuv ? 0.015 : isCoupe ? 0.009 : 0.011;
  const cabL = isSuv ? 0.044 : 0.032;
  const cabinGeo = new THREE.BoxGeometry(bodyW * 0.84, cabH, cabL);
  const cabin = new THREE.Mesh(cabinGeo, cabinMat);
  cabin.position.set(0, bodyH + cabH * 0.45 + 0.001, isSuv ? -0.005 : -0.003);
  car.add(cabin);
  disposables.push(bodyGeo, cabinGeo);

  const lightGeo = new THREE.BoxGeometry(0.007, 0.004, 0.003);
  for (const lx of [-bodyW * 0.32, bodyW * 0.32]) {
    const hl = new THREE.Mesh(lightGeo, headMat);
    hl.position.set(lx, bodyH * 0.58 + 0.002, bodyL * 0.5 + 0.001);
    car.add(hl);
    const tl = new THREE.Mesh(lightGeo, tailMat);
    tl.position.set(lx, bodyH * 0.58 + 0.002, -bodyL * 0.5 - 0.001);
    car.add(tl);
  }
  disposables.push(lightGeo);

  if (kind === 'karwa_taxi') {
    const signGeo = new THREE.BoxGeometry(0.014, 0.005, 0.007);
    const signMat = new THREE.MeshBasicMaterial({ color: 0xffd447 });
    const sign = new THREE.Mesh(signGeo, signMat);
    sign.position.set(0, bodyH + cabH + 0.003, -0.002);
    car.add(sign);
    disposables.push(signGeo, signMat);
    return { group: car };
  }

  if (kind === 'police') {
    // White side stripe + flashing alternating red/blue lightbar
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xf4f7fb });
    const stripeGeo = new THREE.BoxGeometry(bodyW + 0.002, 0.006, 0.036);
    const stripe = new THREE.Mesh(stripeGeo, stripeMat);
    stripe.position.set(0, bodyH * 0.55 + 0.002, -0.002);
    car.add(stripe);

    const flashRed = new THREE.MeshBasicMaterial({ color: 0xff2424 });
    const flashBlue = new THREE.MeshBasicMaterial({ color: 0x2a8bff });
    const barGeo = new THREE.BoxGeometry(0.012, 0.0055, 0.008);
    const rLight = new THREE.Mesh(barGeo, flashRed);
    rLight.position.set(-0.007, bodyH + cabH + 0.0035, 0.0);
    const bLight = new THREE.Mesh(barGeo, flashBlue);
    bLight.position.set(0.007, bodyH + cabH + 0.0035, 0.0);
    car.add(rLight, bLight);

    disposables.push(stripeMat, stripeGeo, flashRed, flashBlue, barGeo);
    return { group: car, flashRed, flashBlue };
  }

  return { group: car };
}

// Generate a fresh randomized curved flight path near the top inside of the dome
function createRandomFlightCurve(seedOffset: number): THREE.CatmullRomCurve3 {
  const rStart = 1.18 + Math.random() * 0.14;
  const a0 = Math.random() * Math.PI * 2;
  const sweep = (Math.random() > 0.5 ? 1 : -1) * (Math.PI * (0.72 + Math.random() * 0.55));
  const y0 = 1.02 + Math.random() * 0.24;
  const yMid = 1.24 + Math.random() * 0.26;
  const y1 = 1.0 + Math.random() * 0.26;
  const ctrlR = 0.28 + Math.random() * 0.55;
  const ctrlA = a0 + sweep * 0.5 + (seedOffset % 2 === 0 ? 0.25 : -0.25);

  const p0 = new THREE.Vector3(Math.cos(a0) * rStart, y0, Math.sin(a0) * rStart);
  const p1 = new THREE.Vector3(
    Math.cos(a0 + sweep * 0.28) * (rStart * 0.72),
    y0 * 0.5 + yMid * 0.5,
    Math.sin(a0 + sweep * 0.28) * (rStart * 0.72)
  );
  const p2 = new THREE.Vector3(
    Math.cos(ctrlA) * ctrlR,
    Math.min(1.52, yMid),
    Math.sin(ctrlA) * ctrlR
  );
  const p3 = new THREE.Vector3(
    Math.cos(a0 + sweep * 0.76) * (rStart * 0.74),
    yMid * 0.45 + y1 * 0.55,
    Math.sin(a0 + sweep * 0.76) * (rStart * 0.74)
  );
  const p4 = new THREE.Vector3(
    Math.cos(a0 + sweep) * rStart,
    y1,
    Math.sin(a0 + sweep) * rStart
  );
  return new THREE.CatmullRomCurve3([p0, p1, p2, p3, p4]);
}

// Build single merged palm frond canopy geometry for 1-draw-call InstancedMesh
function createPalmCanopyGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const fronds = 7;

  for (let i = 0; i < fronds; i++) {
    const a = (i / fronds) * Math.PI * 2;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const px = -sin;
    const pz = cos;

    // 2 segments per arching drooping frond (4 triangles per frond)
    const p0x = 0, p0y = 0, p0z = 0;
    const p1x = cos * 0.028, p1y = 0.015, p1z = sin * 0.028;
    const p2x = cos * 0.056, p2y = -0.014, p2z = sin * 0.056;
    const w0 = 0.008;
    const w1 = 0.013;

    // Segment 1
    const pushTri = (
      ax: number, ay: number, az: number,
      bx: number, by: number, bz: number,
      cx: number, cy: number, cz: number
    ) => {
      positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    };
    pushTri(
      p0x - px * w0, p0y, p0z - pz * w0,
      p1x - px * w1, p1y, p1z - pz * w1,
      p1x + px * w1, p1y, p1z + pz * w1
    );
    pushTri(
      p0x - px * w0, p0y, p0z - pz * w0,
      p1x + px * w1, p1y, p1z + pz * w1,
      p0x + px * w0, p0y, p0z + pz * w0
    );
    // Tip
    pushTri(
      p1x - px * w1, p1y, p1z - pz * w1,
      p2x, p2y, p2z,
      p1x + px * w1, p1y, p1z + pz * w1
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.computeVertexNormals();
  return geo;
}

// Create sleek flat V-chevron geometry pointing along +Z
function createChevronGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.044);
  shape.lineTo(0.048, -0.012);
  shape.lineTo(0.032, -0.024);
  shape.lineTo(0, 0.016);
  shape.lineTo(-0.032, -0.024);
  shape.lineTo(-0.048, -0.012);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.012,
    bevelEnabled: false,
  });
  geo.rotateX(Math.PI / 2);
  return geo;
}

export const SnowGlobeNav: React.FC<SnowGlobeNavProps> = ({
  gps,
  domeSpeed,
  navProvider,
  activeRouteLabel,
  activeRoute = null,
  isNavigating = false,
  renderSettings = DEFAULT_GLOBE_RENDER,
  onExpandNav,
  onLaunchExternalNav,
  onStopNavigation,
  onProgressChange,
  onExternalDestination,
  compact = false,
  embedded = false,
  ts7Optimized = false,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const pinBadgeRef = useRef<HTMLDivElement | null>(null);
  const pinTitleRef = useRef<HTMLDivElement | null>(null);
  const pinMetaRef = useRef<HTMLDivElement | null>(null);

  const gpsRef = useRef(gps);
  const speedRef = useRef(domeSpeed);
  const routeRef = useRef<ActiveRoute | null>(activeRoute);
  const navActiveRef = useRef(isNavigating);
  const settingsRef = useRef<GlobeRenderSettings>(renderSettings);
  const onProgressRef = useRef(onProgressChange);
  const onStopRef = useRef(onStopNavigation);
  const onExternalDestRef = useRef(onExternalDestination);
  const ts7Ref = useRef(ts7Optimized);
  const embeddedRef = useRef(embedded);
  const impulseRef = useRef(0);

  gpsRef.current = gps;
  speedRef.current = domeSpeed;
  routeRef.current = activeRoute;
  navActiveRef.current = isNavigating;
  settingsRef.current = renderSettings;
  onProgressRef.current = onProgressChange;
  onStopRef.current = onStopNavigation;
  onExternalDestRef.current = onExternalDestination;
  ts7Ref.current = ts7Optimized;
  embeddedRef.current = embedded;

  // Notify native Kotlin bridge when React-driven route state changes
  useEffect(() => {
    try {
      if (isNavigating && activeRoute) {
        window.IgnisNativeBridge?.onRouteChanged?.(
          activeRoute.label,
          activeRoute.distanceKm,
          activeRoute.etaMin
        );
      } else {
        window.IgnisNativeBridge?.onNavigationStopped?.();
      }
    } catch {
      // Ignore outside Android WebView
    }
  }, [isNavigating, activeRoute]);

  // Register global window.IgnisGlobeBridge for Kotlin -> WebView calls
  useEffect(() => {
    window.IgnisGlobeBridge = {
      setDestination: (label: string, distanceKm?: number, etaMin?: number) => {
        const built = buildRouteForLocation(label, label);
        const finalRoute: ActiveRoute = {
          ...built,
          distanceKm: typeof distanceKm === 'number' && distanceKm > 0 ? distanceKm : built.distanceKm,
          etaMin: typeof etaMin === 'number' && etaMin > 0 ? etaMin : built.etaMin,
        };
        routeRef.current = finalRoute;
        navActiveRef.current = true;
        onExternalDestRef.current?.(finalRoute);
      },
      stopNavigation: () => {
        navActiveRef.current = false;
        onStopRef.current?.();
      },
      updateGps: (lat: number, lng: number, heading: number, speedKmh: number) => {
        gpsRef.current = {
          ...gpsRef.current,
          lat,
          lng,
          heading,
          speedKmh,
          source: 'gps',
        };
      },
      pulseSpin: () => {
        impulseRef.current += 2.2;
      },
    };
    return () => {
      if (window.IgnisGlobeBridge) {
        delete window.IgnisGlobeBridge;
      }
    };
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const disposables: Array<{ dispose: () => void }> = [];

    const scene = new THREE.Scene();

    const width = Math.max(240, container.clientWidth);
    const height = Math.max(200, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(embedded ? 41 : 38, width / height, 0.1, 45);
    // Hero framing showcasing the Sheraton curve, West Bay skyline, bay water, dhow & plane
    const baseCamPos = embedded
      ? new THREE.Vector3(2.85, 2.38, 3.85)
      : new THREE.Vector3(2.65, 2.25, 3.65);
    const baseCamTarget = new THREE.Vector3(0.0, 0.24, -0.08);
    camera.position.copy(baseCamPos);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
        failIfMajorPerformanceCaveat: false,
      });
    } catch {
      const note = document.createElement('div');
      note.style.cssText =
        'width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;color:rgba(240,242,245,0.62);font-size:12px;text-align:center;padding:16px;gap:4px;';
      note.innerHTML =
        '<div style="font-weight:600;color:#7ec5e2;letter-spacing:0.08em;text-transform:uppercase;">Doha Corniche</div><div>3D dome waiting for graphics driver</div>';
      container.appendChild(note);
      return () => {
        if (note.parentNode === container) container.removeChild(note);
      };
    }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, ts7Ref.current ? 1.25 : 2)
    );
    renderer.shadowMap.enabled = !isSoftwareGl && !ts7Ref.current;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0); // strictly transparent background
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    // Environment map for brushed aluminum, glass dome, and water specular sheen
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    // Balanced warm-sunset / cool-bay studio lighting rig
    const hemi = new THREE.HemisphereLight(0xbbe6ff, 0x1a2028, 1.35);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffe7c6, 2.35);
    keyLight.position.set(4.5, 6.2, 3.8);
    if (!isSoftwareGl && !ts7Ref.current) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -2.4;
      keyLight.shadow.camera.right = 2.4;
      keyLight.shadow.camera.top = 2.4;
      keyLight.shadow.camera.bottom = -2.4;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x49d4ff, 1.35);
    rimLight.position.set(-4.2, 2.6, -3.5);
    scene.add(rimLight);

    if (!isSoftwareGl && !ts7Ref.current) {
      RectAreaLightUniformsLib.init();
      const softbox = new THREE.RectAreaLight(0xdff6ff, 1.65, 3.4, 1.2);
      softbox.position.set(0.4, 4.1, 2.8);
      softbox.lookAt(0, 0.2, 0);
      scene.add(softbox);
    }

    // Orbit controls — user dragging always cancels scripted camera transitions
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.target.copy(baseCamTarget);
    controls.minDistance = 2.75;
    controls.maxDistance = 6.9;
    controls.minPolarAngle = 0.22;
    controls.maxPolarAngle = Math.PI * 0.485;

    let userControlling = false;
    let cameraTransitionActive = false;
    const desiredCamPos = baseCamPos.clone();
    const desiredCamTarget = baseCamTarget.clone();
    controls.addEventListener('start', () => {
      userControlling = true;
      cameraTransitionActive = false;
      try {
        window.IgnisNativeBridge?.onGlobeTapped?.();
      } catch {
        // Ignore outside Android WebView
      }
    });
    controls.addEventListener('end', () => {
      userControlling = false;
    });

    // Optional Depth of Field post-processing (only full-screen + hardware GPU)
    let composer: EffectComposer | null = null;
    let bokehPass: BokehPass | null = null;
    if (!embeddedRef.current && !isSoftwareGl && !ts7Ref.current) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      bokehPass = new BokehPass(scene, camera, {
        focus: 4.5,
        aperture: 0.00018,
        maxblur: 0.004,
      });
      composer.addPass(bokehPass);
    }

    // Root globe group (subtle pedestal hover grounded cleanly)
    const globeGroup = new THREE.Group();
    scene.add(globeGroup);

    // ─── 1. BRUSHED-ALUMINUM & CARBON-FIBER BEZEL + CYAN COMPASS RING ───
    const carbonTex = createCarbonFiberTextures(maxAnisotropy);
    const brushedTex = createBrushedAluminumTexture(maxAnisotropy);
    const compassTex = createCompassRingTexture(maxAnisotropy);
    disposables.push(carbonTex.map, carbonTex.bumpMap, brushedTex, compassTex);

    // Carbon-fiber lower bezel skirt
    const skirtProfile = [
      new THREE.Vector2(1.9, -0.34),
      new THREE.Vector2(2.04, -0.31),
      new THREE.Vector2(2.14, -0.18),
      new THREE.Vector2(2.14, -0.05),
      new THREE.Vector2(2.06, -0.01),
    ];
    const skirtGeo = new THREE.LatheGeometry(skirtProfile, 72);
    const carbonMat = new THREE.MeshPhysicalMaterial({
      map: carbonTex.map,
      bumpMap: carbonTex.bumpMap,
      bumpScale: 0.015,
      roughness: 0.42,
      metalness: 0.25,
      clearcoat: 0.65,
      clearcoatRoughness: 0.28,
    });
    const skirtMesh = new THREE.Mesh(skirtGeo, carbonMat);
    globeGroup.add(skirtMesh);
    disposables.push(skirtGeo, carbonMat);

    // Brushed-aluminum machined upper collar
    const collarProfile = [
      new THREE.Vector2(1.92, -0.02),
      new THREE.Vector2(2.07, -0.015),
      new THREE.Vector2(2.1, 0.018),
      new THREE.Vector2(2.05, 0.048),
      new THREE.Vector2(1.95, 0.052),
      new THREE.Vector2(1.9, 0.02),
    ];
    const collarGeo = new THREE.LatheGeometry(collarProfile, 84);
    const aluminumMat = new THREE.MeshPhysicalMaterial({
      map: brushedTex,
      color: 0xd0d8e2,
      metalness: 0.92,
      roughness: 0.24,
      anisotropy: 0.72,
      envMapIntensity: 1.5,
    });
    const collarMesh = new THREE.Mesh(collarGeo, aluminumMat);
    globeGroup.add(collarMesh);
    disposables.push(collarGeo, aluminumMat);

    // Illuminated cyan compass ring seated on the collar ledge
    const compassGeo = new THREE.RingGeometry(1.74, 1.98, 96);
    compassGeo.rotateX(-Math.PI / 2);
    const compassMat = new THREE.MeshBasicMaterial({
      map: compassTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const compassMesh = new THREE.Mesh(compassGeo, compassMat);
    compassMesh.position.y = 0.054;
    globeGroup.add(compassMesh);
    disposables.push(compassGeo, compassMat);

    // Subtle illuminated cyan rim halo ring
    const rimRingGeo = new THREE.TorusGeometry(1.92, 0.012, 12, 96);
    rimRingGeo.rotateX(Math.PI / 2);
    const rimRingMat = new THREE.MeshBasicMaterial({
      color: 0x3ce0ff,
      transparent: true,
      opacity: 0.78,
    });
    const rimRing = new THREE.Mesh(rimRingGeo, rimRingMat);
    rimRing.position.y = 0.046;
    globeGroup.add(rimRing);
    disposables.push(rimRingGeo, rimRingMat);

    // Solid bottom closing disc under the bezel
    const underDiscGeo = new THREE.CircleGeometry(1.92, 64);
    underDiscGeo.rotateX(Math.PI / 2);
    const underDiscMat = new THREE.MeshStandardMaterial({
      color: 0x0c0f14,
      roughness: 0.85,
      metalness: 0.3,
    });
    const underDisc = new THREE.Mesh(underDiscGeo, underDiscMat);
    underDisc.position.y = -0.335;
    globeGroup.add(underDisc);
    disposables.push(underDiscGeo, underDiscMat);

    // ─── 2. DOHA CORNICHE GROUND MAP & ANIMATED GLSL WATER ───
    const mapTex = createDohaCornicheMapTexture(maxAnisotropy);
    const windowTex = createTowerWindowTexture(maxAnisotropy);
    const diagridTex = createDiagridLatticeTexture(maxAnisotropy);
    disposables.push(mapTex, windowTex, diagridTex);

    const mapGeo = new THREE.CircleGeometry(DISC_RADIUS, 72);
    mapGeo.rotateX(-Math.PI / 2);
    const mapPbrMat = new THREE.MeshStandardMaterial({
      map: mapTex,
      roughness: 0.78,
      metalness: 0.08,
    });
    const mapBasicMat = new THREE.MeshBasicMaterial({ map: mapTex });
    const mapMesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(mapGeo, mapPbrMat);
    mapMesh.position.y = GROUND_Y;
    mapMesh.receiveShadow = true;
    globeGroup.add(mapMesh);
    disposables.push(mapGeo, mapPbrMat, mapBasicMat);

    // Animated Doha Bay Water Ripples (custom GLSL ShaderMaterial)
    const waterGeo = buildBayWaterGeometry();
    const waterMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0.58, 0.72, 0.38).normalize() },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        varying vec2 vLocalXZ;
        uniform float uTime;

        void main() {
          vec3 pos = position;
          float wave = sin(pos.x * 16.0 + uTime * 1.45) * 0.0022
                     + cos(pos.z * 14.0 - uTime * 1.15) * 0.0020;
          pos.y += wave;
          vLocalXZ = pos.xz;
          vec4 world = modelMatrix * vec4(pos, 1.0);
          vWorldPos = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: `
        varying vec3 vWorldPos;
        varying vec2 vLocalXZ;
        uniform float uTime;
        uniform vec3 uSunDir;

        float coastXFn(float z) {
          return 0.42
            + 0.09 * sin(z * 1.65 + 0.55)
            - 0.16 * exp(-pow((z + 1.08) / 0.55, 2.0))
            + 0.12 * exp(-pow((z - 1.15) / 0.65, 2.0));
        }

        void main() {
          float cx = coastXFn(vLocalXZ.y);
          float shoreDist = max(0.0, vLocalXZ.x - cx);

          // Procedural moving ripple normals
          float w1 = sin(vLocalXZ.x * 28.0 + uTime * 1.7 + sin(vLocalXZ.y * 12.0));
          float w2 = cos(vLocalXZ.y * 32.0 - uTime * 1.3 + cos(vLocalXZ.x * 14.0));
          float w3 = sin((vLocalXZ.x + vLocalXZ.y) * 44.0 + uTime * 2.1);
          vec3 N = normalize(vec3((w1 + w3 * 0.5) * 0.14, 1.0, (w2 - w3 * 0.5) * 0.14));

          vec3 V = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);

          vec3 shallowCol = vec3(0.09, 0.56, 0.66); // luminous Qatar turquoise edge
          vec3 deepCol    = vec3(0.03, 0.18, 0.34); // rich Persian Gulf sapphire
          vec3 baseCol = mix(shallowCol, deepCol, smoothstep(0.0, 0.52, shoreDist));

          // Specular sunlight / skyline glints
          vec3 H = normalize(uSunDir + V);
          float spec = pow(max(dot(N, H), 0.0), 64.0);
          vec3 skyRefl = vec3(0.45, 0.78, 0.96);

          vec3 col = mix(baseCol, skyRefl, fresnel * 0.52) + vec3(0.92, 0.97, 1.0) * spec * 0.75;

          // Delicate shoreline lapping foam edge
          float foamLine = 1.0 - smoothstep(0.0, 0.055, shoreDist + w1 * 0.008);
          col = mix(col, vec3(0.76, 0.94, 0.98), foamLine * 0.52);

          gl_FragColor = vec4(col, 0.92);
        }
      `,
      transparent: true,
      depthWrite: true,
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.y = GROUND_Y + 0.004;
    globeGroup.add(waterMesh);
    disposables.push(waterGeo, waterMat);

    // 3D curved seawall stone coping raised along the Doha Corniche shoreline
    const seawallPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i++) {
      const z = -1.6 + (i / 40) * 3.2;
      const x = getCoastX(z);
      if (x * x + z * z < (DISC_RADIUS - 0.04) * (DISC_RADIUS - 0.04)) {
        seawallPts.push(new THREE.Vector3(x, GROUND_Y + 0.011, z));
      }
    }
    const seawallCurve = new THREE.CatmullRomCurve3(seawallPts);
    const seawallGeo = new THREE.TubeGeometry(seawallCurve, 56, 0.012, 6, false);
    const seawallMat = new THREE.MeshStandardMaterial({
      color: 0xd4c9b6,
      roughness: 0.72,
      metalness: 0.05,
    });
    const seawallMesh = new THREE.Mesh(seawallGeo, seawallMat);
    globeGroup.add(seawallMesh);
    disposables.push(seawallGeo, seawallMat);

    // ─── 3. EXACT REAL MINIATURE DOHA CORNICHE & WEST BAY LANDMARKS ───
    const sheraton = buildSheratonHotel(disposables);
    sheraton.position.set(-0.2, GROUND_Y, -1.08);
    sheraton.rotation.y = 0.36;
    globeGroup.add(sheraton);

    const dohaTower = buildDohaTower(diagridTex, disposables);
    dohaTower.position.set(-0.08, GROUND_Y, -0.38);
    globeGroup.add(dohaTower);

    const tornadoTower = buildTornadoTower(diagridTex, disposables);
    tornadoTower.position.set(-0.34, GROUND_Y, -0.38);
    globeGroup.add(tornadoTower);

    const palmTowers = buildPalmTowers(windowTex, disposables);
    palmTowers.position.set(-0.79, GROUND_Y, -0.38);
    palmTowers.rotation.y = 0.25;
    globeGroup.add(palmTowers);

    const alBiddaTower = buildAlBiddaTower(windowTex, disposables);
    alBiddaTower.position.set(-0.08, GROUND_Y, 0.1);
    globeGroup.add(alBiddaTower);

    const wtcDoha = buildWtcDoha(windowTex, disposables);
    wtcDoha.position.set(-0.34, GROUND_Y, 0.1);
    wtcDoha.rotation.y = -0.3;
    globeGroup.add(wtcDoha);

    const kempinskiTower = buildKempinskiTower(windowTex, disposables);
    kempinskiTower.position.set(-0.79, GROUND_Y, 0.1);
    globeGroup.add(kempinskiTower);

    const alFardanTower = buildAlFardanTower(windowTex, disposables);
    alFardanTower.position.set(-0.1, GROUND_Y, 0.57);
    alFardanTower.rotation.y = 0.18;
    globeGroup.add(alFardanTower);

    const qfcTower = buildKempinskiTower(windowTex, disposables);
    qfcTower.scale.set(0.86, 0.72, 0.86);
    qfcTower.position.set(-0.79, GROUND_Y, 0.57);
    qfcTower.rotation.y = Math.PI / 2;
    globeGroup.add(qfcTower);

    const miaMuseum = buildMiaMuseum(disposables);
    miaMuseum.position.set(0.68, GROUND_Y, 0.72);
    miaMuseum.rotation.y = -0.35;
    globeGroup.add(miaMuseum);

    // 3D Working Traffic Signals at 5 key intersections
    const signalRigs: TrafficSignalRig[] = [];
    const signalMap = new Map<string, TrafficSignalRig>();
    let sigIdx = 0;
    for (const node of ROAD_NODES) {
      if (!node.signal) continue;
      const { group: sg, rig } = buildTrafficSignal(node, sigIdx * 3.1, disposables);
      globeGroup.add(sg);
      signalRigs.push(rig);
      signalMap.set(node.id, rig);
      sigIdx++;
    }

    // Secondary Doha infill buildings strictly outside ALL roads, intersections & hero landmarks
    const towerCoords: Array<{ x: number; z: number; w: number; d: number; h: number; tint: number }> = [];
    const isNearRoad = (x: number, z: number): boolean => {
      if (x > getCoastX(z) - 0.3) return true; // off Corniche + water
      if (Math.abs(x + 0.54) < 0.12 && z > -1.08 && z < 1.18) return true; // Diplomatic St
      if (Math.abs(x + 1.04) < 0.12 && z > -0.68 && z < 0.86) return true; // West Ave
      for (const rz of ROAD_ROWS) {
        if (Math.abs(z - rz) < 0.11 && x > -1.14 && x < getCoastX(rz) - 0.08) return true;
      }
      return false;
    };
    const heroZones: Array<[number, number, number]> = [
      [-0.2, -1.08, 0.25],
      [-0.08, -0.38, 0.16],
      [-0.34, -0.38, 0.16],
      [-0.79, -0.38, 0.22],
      [-0.08, 0.1, 0.16],
      [-0.34, 0.1, 0.16],
      [-0.79, 0.1, 0.18],
      [-0.1, 0.57, 0.16],
      [-0.79, 0.57, 0.18],
    ];
    let rng = 1337;
    const rand = () => {
      rng = (rng * 16807) % 2147483647;
      return (rng - 1) / 2147483646;
    };
    const palette = [0x92c4de, 0xbfd0dc, 0x7aa4bf, 0xcabca6, 0xa8d4e8, 0x80a2b8];

    let attempts = 0;
    while (towerCoords.length < 34 && attempts < 600) {
      attempts++;
      const x = -1.46 + rand() * 1.48;
      const z = -1.3 + rand() * 2.5;
      const dist = Math.hypot(x, z);
      if (dist > 1.42) continue;
      if (isNearRoad(x, z)) continue;
      if (heroZones.some(([hx, hz, hr]) => Math.hypot(x - hx, z - hz) < hr)) continue;
      if (towerCoords.some((t) => Math.hypot(x - t.x, z - t.z) < 0.145)) continue;

      const northBoost = THREE.MathUtils.clamp((-z + 0.35) / 1.45, 0.15, 1.0);
      const maxSafe = maxHeightInsideDome(x, z, 0.22);
      const h = THREE.MathUtils.clamp(
        (0.08 + rand() * 0.32) * (0.45 + northBoost * 0.65),
        0.06,
        maxSafe
      );
      towerCoords.push({
        x,
        z,
        w: 0.064 + rand() * 0.044,
        d: 0.064 + rand() * 0.044,
        h,
        tint: palette[Math.floor(rand() * palette.length)],
      });
    }

    const bldgGeo = new THREE.BoxGeometry(1, 1, 1);
    const bldgPbrMat = new THREE.MeshStandardMaterial({
      map: windowTex,
      roughness: 0.26,
      metalness: 0.74,
      emissive: 0x0c2436,
      emissiveIntensity: 0.24,
    });
    const bldgBasicMat = new THREE.MeshBasicMaterial({ map: windowTex });
    const skylineInstanced = new THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>(
      bldgGeo,
      bldgPbrMat,
      towerCoords.length
    );
    skylineInstanced.castShadow = !isSoftwareGl && !ts7Ref.current;
    skylineInstanced.receiveShadow = true;

    const penthouseGeo = new THREE.BoxGeometry(0.62, 0.018, 0.62);
    const penthouseMat = new THREE.MeshStandardMaterial({
      color: 0xd0d8e4,
      roughness: 0.4,
      metalness: 0.6,
    });
    const penthouseInstanced = new THREE.InstancedMesh(penthouseGeo, penthouseMat, towerCoords.length);

    towerCoords.forEach((t, idx) => {
      _dummy.position.set(t.x, GROUND_Y + t.h / 2, t.z);
      _dummy.rotation.set(0, (idx % 4) * 0.08, 0);
      _dummy.scale.set(t.w, t.h, t.d);
      _dummy.updateMatrix();
      skylineInstanced.setMatrixAt(idx, _dummy.matrix);
      _color.setHex(t.tint);
      skylineInstanced.setColorAt(idx, _color);

      _dummy.position.set(t.x, GROUND_Y + t.h + 0.009, t.z);
      _dummy.scale.set(t.w, 1, t.d);
      _dummy.updateMatrix();
      penthouseInstanced.setMatrixAt(idx, _dummy.matrix);
    });
    skylineInstanced.instanceMatrix.needsUpdate = true;
    if (skylineInstanced.instanceColor) skylineInstanced.instanceColor.needsUpdate = true;
    penthouseInstanced.instanceMatrix.needsUpdate = true;
    skylineInstanced.computeBoundingSphere();
    penthouseInstanced.computeBoundingSphere();
    globeGroup.add(skylineInstanced, penthouseInstanced);
    disposables.push(bldgGeo, bldgPbrMat, bldgBasicMat, penthouseGeo, penthouseMat);

    // ─── 4. PALM-LINED CORNICHE PROMENADE (GPU INSTANCED) ───
    const palmSpots: Array<{ x: number; z: number; s: number; rot: number; lean: number }> = [];
    for (let i = 0; i < 34; i++) {
      const z = -1.32 + (i / 33) * 2.64;
      const cx = getCoastX(z);
      // Waterfront row
      const px1 = cx - 0.055;
      if (Math.hypot(px1, z) < 1.56) {
        palmSpots.push({
          x: px1,
          z,
          s: 0.78 + rand() * 0.42,
          rot: rand() * Math.PI * 2,
          lean: (rand() - 0.5) * 0.14,
        });
      }
      // Parkland belt row (every other slot)
      if (i % 2 === 0) {
        const px2 = cx - 0.275;
        if (Math.hypot(px2, z) < 1.52 && Math.hypot(px2 - 0.14, z + 0.98) > 0.22) {
          palmSpots.push({
            x: px2,
            z,
            s: 0.72 + rand() * 0.45,
            rot: rand() * Math.PI * 2,
            lean: (rand() - 0.5) * 0.16,
          });
        }
      }
    }

    const trunkGeo = new THREE.CylinderGeometry(0.0045, 0.008, 0.072, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6c4c34, roughness: 0.88 });
    const canopyGeo = createPalmCanopyGeometry();
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0x3b7a42,
      roughness: 0.78,
      side: THREE.DoubleSide,
    });
    const palmTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmSpots.length);
    const palmCanopies = new THREE.InstancedMesh(canopyGeo, canopyMat, palmSpots.length);

    palmSpots.forEach((p, idx) => {
      _dummy.position.set(p.x, GROUND_Y + 0.036 * p.s, p.z);
      _dummy.rotation.set(p.lean, p.rot, p.lean * 0.6);
      _dummy.scale.set(p.s, p.s, p.s);
      _dummy.updateMatrix();
      palmTrunks.setMatrixAt(idx, _dummy.matrix);

      _dummy.position.set(
        p.x + Math.sin(p.lean * 0.6) * 0.02 * p.s,
        GROUND_Y + 0.072 * p.s,
        p.z + Math.sin(p.lean) * 0.02 * p.s
      );
      _dummy.rotation.set(0, p.rot, 0);
      _dummy.scale.set(p.s, p.s, p.s);
      _dummy.updateMatrix();
      palmCanopies.setMatrixAt(idx, _dummy.matrix);

      _color.setHSL(0.32 + (idx % 5) * 0.012, 0.42, 0.34 + (idx % 3) * 0.04);
      palmCanopies.setColorAt(idx, _color);
    });
    palmTrunks.instanceMatrix.needsUpdate = true;
    palmCanopies.instanceMatrix.needsUpdate = true;
    if (palmCanopies.instanceColor) palmCanopies.instanceColor.needsUpdate = true;
    palmTrunks.computeBoundingSphere();
    palmCanopies.computeBoundingSphere();
    globeGroup.add(palmTrunks, palmCanopies);
    disposables.push(trunkGeo, trunkMat, canopyGeo, canopyMat);

    // ─── 5. LIVING MINIATURE SCENE: DHOW, TRAFFIC & QATAR AIRWAYS PLANE ───
    const dhow = buildDhowBoat(disposables);
    const dhowCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0.92, GROUND_Y + WATER_Y, 0.36),
        new THREE.Vector3(1.18, GROUND_Y + WATER_Y, -0.18),
        new THREE.Vector3(0.98, GROUND_Y + WATER_Y, -0.78),
        new THREE.Vector3(0.68, GROUND_Y + WATER_Y, -0.34),
        new THREE.Vector3(0.68, GROUND_Y + WATER_Y, 0.24),
      ],
      true
    );
    globeGroup.add(dhow.group);

    // Build connected street graph for autonomous roaming traffic & signals
    const roadGraph = buildDirectedRoadCurves();

    interface RoamingVehicle {
      kind: VehicleKind;
      mesh: THREE.Group;
      edge: TrafficDirEdge;
      dist: number;
      curSpeed: number;
      maxSpeed: number;
      flashRed?: THREE.MeshBasicMaterial;
      flashBlue?: THREE.MeshBasicMaterial;
      isEmergency: boolean;
      active: boolean;
      dutyTimeLeft: number;
      worldPos: THREE.Vector3;
    }

    const civilianColors = [
      0xf4f6f9, // pearl white Camry lead car
      0xc2ccd6,
      0x26313e,
      0xb6a488,
      0x8ea0b2,
      0x5c0632,
      0xe8ecf0,
      0x7f1d28,
    ];
    const vehicles: RoamingVehicle[] = [];
    const vehicleSpecs: Array<{ kind: VehicleKind; color: number }> = [
      { kind: 'sedan', color: civilianColors[0] },
      { kind: 'suv', color: 0xf4f6f9 },
      { kind: 'sedan', color: civilianColors[1] },
      { kind: 'karwa_taxi', color: 0x18a39c },
      { kind: 'sedan', color: civilianColors[2] },
      { kind: 'coupe', color: 0x9b1c2c },
      { kind: 'suv', color: civilianColors[3] },
      { kind: 'sedan', color: civilianColors[4] },
      { kind: 'karwa_taxi', color: 0x18a39c },
      { kind: 'sedan', color: civilianColors[5] },
      { kind: 'coupe', color: 0x3b4859 },
      { kind: 'sedan', color: civilianColors[6] },
      { kind: 'suv', color: 0x222933 },
      { kind: 'sedan', color: civilianColors[7] },
      // Special random emergency patrol units (managed by cooldown scheduler!)
      { kind: 'police', color: 0x101c34 },
      { kind: 'ambulance', color: 0xf7f8fb },
    ];

    vehicleSpecs.forEach((spec, idx) => {
      const built = buildMiniatureVehicle(spec.kind, spec.color, disposables);
      const startEdge = roadGraph.edges[(idx * 3) % roadGraph.edges.length];
      const isEmergency = spec.kind === 'police' || spec.kind === 'ambulance';
      // Start police/ambulance hidden off-shift so they show up randomly after a moment
      built.group.visible = !isEmergency;
      globeGroup.add(built.group);
      vehicles.push({
        kind: spec.kind,
        mesh: built.group,
        edge: startEdge,
        dist: isEmergency ? 0 : Math.min(startEdge.length * 0.65, 0.08 + (idx % 3) * 0.14),
        curSpeed: isEmergency ? 0 : 0.14,
        maxSpeed: isEmergency
          ? 0.25
          : spec.kind === 'coupe'
          ? 0.21
          : spec.kind === 'suv'
          ? 0.165
          : 0.18 + (idx % 3) * 0.014,
        flashRed: built.flashRed,
        flashBlue: built.flashBlue,
        isEmergency,
        active: !isEmergency,
        dutyTimeLeft: 0,
        worldPos: startEdge.curve.getPoint(0).clone(),
      });
    });

    // Random emergency dispatch timer (shows police OR ambulance intermittently, not constantly)
    let emergencyCooldown = 4.5 + Math.random() * 5.0; // first cameo arrives within ~5-9s

    // Qatar Airways airplane with realistic quiet gaps between flyovers!
    const plane = buildQatarAirwaysPlane(disposables);
    plane.visible = false;
    globeGroup.add(plane);

    let flightCurve = createRandomFlightCurve(0);
    let flightSeed = 1;
    let flightT = 0;
    let flightSpeed = 0.092;
    let flightActive = false;
    let flightCooldown = 2.5 + Math.random() * 2.5; // first flight after short natural delay

    const contrailPositions = new Float32Array(CONTRAIL_POINTS * 3);
    const contrailColors = new Float32Array(CONTRAIL_POINTS * 3);
    const contrailHistory: THREE.Vector3[] = Array.from({ length: CONTRAIL_POINTS }, () =>
      flightCurve.getPoint(0).clone()
    );
    const contrailGeo = new THREE.BufferGeometry();
    contrailGeo.setAttribute('position', new THREE.BufferAttribute(contrailPositions, 3));
    contrailGeo.setAttribute('color', new THREE.BufferAttribute(contrailColors, 3));
    const contrailMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    const contrailLine = new THREE.Line(contrailGeo, contrailMat);
    globeGroup.add(contrailLine);
    disposables.push(contrailGeo, contrailMat);

    // ─── 6. DESTINATION-TRIGGERED 3D NAVIGATION RIBBON, CHEVRONS & PIN ───
    const navGroup = new THREE.Group();
    navGroup.visible = false;
    globeGroup.add(navGroup);

    const ribbonMat = new THREE.MeshBasicMaterial({
      color: 0x52f2ff,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ribbonGlowMat = new THREE.MeshBasicMaterial({
      color: 0x16b8ff,
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ribbonMesh = new THREE.Mesh(new THREE.BufferGeometry(), ribbonMat);
    const ribbonGlowMesh = new THREE.Mesh(new THREE.BufferGeometry(), ribbonGlowMat);
    navGroup.add(ribbonGlowMesh, ribbonMesh);
    disposables.push(ribbonMat, ribbonGlowMat);

    // Animated directional cyan chevrons marching forward along the active route
    const chevronGeo = createChevronGeometry();
    const chevronMat = new THREE.MeshBasicMaterial({
      color: 0xd9fcff,
      transparent: true,
      opacity: 0.96,
    });
    const chevrons = new THREE.InstancedMesh(chevronGeo, chevronMat, CHEVRON_COUNT);
    chevrons.frustumCulled = false;
    navGroup.add(chevrons);
    disposables.push(chevronGeo, chevronMat);

    // 3D floating destination beacon pin
    const pinGroup = new THREE.Group();
    const pinRingGeo = new THREE.RingGeometry(0.06, 0.088, 32);
    pinRingGeo.rotateX(-Math.PI / 2);
    const pinRingMat = new THREE.MeshBasicMaterial({
      color: 0x4de8ff,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const pinRing = new THREE.Mesh(pinRingGeo, pinRingMat);
    pinRing.position.y = GROUND_Y + 0.015;

    const pinStemGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.36, 8);
    const pinStemMat = new THREE.MeshBasicMaterial({
      color: 0x56ecff,
      transparent: true,
      opacity: 0.72,
    });
    const pinStem = new THREE.Mesh(pinStemGeo, pinStemMat);
    pinStem.position.y = GROUND_Y + 0.2;

    const pinHeadGeo = new THREE.OctahedronGeometry(0.052, 1);
    const pinHeadMat = new THREE.MeshStandardMaterial({
      color: 0x6ef2ff,
      emissive: 0x22d8ff,
      emissiveIntensity: 0.95,
      roughness: 0.14,
      metalness: 0.4,
    });
    const pinHead = new THREE.Mesh(pinHeadGeo, pinHeadMat);
    pinHead.position.y = GROUND_Y + 0.42;

    pinGroup.add(pinRing, pinStem, pinHead);
    navGroup.add(pinGroup);
    disposables.push(pinRingGeo, pinRingMat, pinStemGeo, pinStemMat, pinHeadGeo, pinHeadMat);

    // Subtle soft volumetric skyline glow cone (controlled by volumetricLighting setting)
    const volConeGeo = new THREE.ConeGeometry(0.75, 1.32, 32, 1, true);
    const volConeMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0x52dcff) } },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          float fade = smoothstep(0.0, 0.85, 1.0 - vUv.y) * 0.12;
          gl_FragColor = vec4(uColor, fade);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const volCone = new THREE.Mesh(volConeGeo, volConeMat);
    volCone.position.set(0.0, 0.72, -0.5);
    globeGroup.add(volCone);
    disposables.push(volConeGeo, volConeMat);

    // Subtle sleek gyro compass reticle arm (honors inverseKinematics toggle)
    const ikGroup = new THREE.Group();
    const ikArcGeo = new THREE.TorusGeometry(1.78, 0.008, 8, 64, Math.PI * 0.25);
    const ikArcMat = new THREE.MeshBasicMaterial({
      color: 0x6ce8ff,
      transparent: true,
      opacity: 0.48,
    });
    const ikArc = new THREE.Mesh(ikArcGeo, ikArcMat);
    ikArc.rotation.x = Math.PI / 2;
    ikArc.position.y = 0.08;
    ikGroup.add(ikArc);
    globeGroup.add(ikGroup);
    disposables.push(ikArcGeo, ikArcMat);

    // Subtle high-orbit cyan gyro probe (honors magnusEffect toggle / spin impulse)
    const probeGeo = new THREE.OctahedronGeometry(0.028, 0);
    const probeMat = new THREE.MeshStandardMaterial({
      color: 0x9cf0ff,
      emissive: 0x35d6ff,
      emissiveIntensity: 0.75,
      metalness: 0.7,
      roughness: 0.2,
    });
    const probeMesh = new THREE.Mesh(probeGeo, probeMat);
    globeGroup.add(probeMesh);
    disposables.push(probeGeo, probeMat);

    // ─── 7. TRANSPARENT REFLECTIVE GLASS HALF-DOME (NO BLACK TRANSMISSION PASS) ───
    const domeGeo = new THREE.SphereGeometry(DOME_RADIUS, 72, 48, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const domeGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xe6f6ff,
      transparent: true,
      opacity: 0.19,
      roughness: 0.05,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      ior: 1.52,
      reflectivity: 1.0,
      envMapIntensity: 1.85,
      depthWrite: false,
    });
    const domeMesh = new THREE.Mesh(domeGeo, domeGlassMat);
    domeMesh.position.y = 0.02;
    domeMesh.renderOrder = 10;
    globeGroup.add(domeMesh);
    disposables.push(domeGeo, domeGlassMat);

    // Crisp Fresnel glass rim reflection shell for studio realism over matte charcoal
    const fresnelGeo = new THREE.SphereGeometry(
      DOME_RADIUS + 0.008,
      56,
      36,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.5
    );
    const fresnelMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0x9eeeff) },
      },
      vertexShader: `
        varying vec3 vNormalW;
        varying vec3 vViewDir;
        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vNormalW = normalize(mat3(modelMatrix) * normal);
          vViewDir = normalize(cameraPosition - worldPos.xyz);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying vec3 vNormalW;
        varying vec3 vViewDir;
        void main() {
          float f = pow(1.0 - max(dot(vNormalW, vViewDir), 0.0), 3.4);
          gl_FragColor = vec4(uColor, f * 0.44);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const fresnelMesh = new THREE.Mesh(fresnelGeo, fresnelMat);
    fresnelMesh.position.y = 0.02;
    fresnelMesh.renderOrder = 11;
    globeGroup.add(fresnelMesh);
    disposables.push(fresnelGeo, fresnelMat);

    // Pre-warm shaders on GPU
    if (!isSoftwareGl && !ts7Ref.current) {
      renderer.compile(scene, camera);
    }

    // Active route spline state
    let activeRouteCurve: THREE.CatmullRomCurve3 | null = null;
    let builtRouteKey = '';
    let navProgress = 0;
    let lastReportedProg = -1;
    let prevNavActive = false;

    const rebuildRouteGeometry = (route: ActiveRoute | null) => {
      if (!route) {
        activeRouteCurve = null;
        navGroup.visible = false;
        builtRouteKey = '';
        return;
      }
      const key = `${route.label}:${route.distanceKm}:${route.waypoints.length}`;
      if (key === builtRouteKey && activeRouteCurve) return;
      builtRouteKey = key;

      const pts = route.waypoints.map(([x, z]) => new THREE.Vector3(x, GROUND_Y + 0.02, z));
      activeRouteCurve = new THREE.CatmullRomCurve3(pts);

      ribbonMesh.geometry.dispose();
      ribbonGlowMesh.geometry.dispose();
      ribbonMesh.geometry = buildFlatRibbonGeometry(activeRouteCurve, 0.032, 0.021, 96);
      ribbonGlowMesh.geometry = buildFlatRibbonGeometry(activeRouteCurve, 0.068, 0.017, 96);

      const dest = pts[pts.length - 1];
      pinGroup.position.set(dest.x, 0, dest.z);
      navGroup.visible = true;
      navProgress = 0;
      lastReportedProg = -1;

      if (pinTitleRef.current) pinTitleRef.current.textContent = route.label;
      if (pinMetaRef.current) {
        pinMetaRef.current.textContent = `${route.distanceKm} km · ${route.etaMin} min`;
      }

      // Compute camera framing looking across route toward destination landmark
      const mid = activeRouteCurve.getPoint(0.58);
      desiredCamTarget.set(mid.x * 0.58, 0.24, mid.z * 0.58);
      const angle = Math.atan2(dest.z - mid.z, dest.x - mid.x) + Math.PI * 0.68;
      desiredCamPos.set(
        desiredCamTarget.x + Math.cos(angle) * 2.95,
        2.12,
        desiredCamTarget.z + Math.sin(angle) * 2.95
      );
      if (!userControlling) cameraTransitionActive = true;
    };

    // Resize observer
    const handleResize = () => {
      if (!container) return;
      const w = Math.max(200, container.clientWidth);
      const h = Math.max(180, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (composer) composer.setSize(w, h);
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    // Animation loop state
    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;
    let dhowT = 0.08;
    let probeAngle = 0.4;
    let probeSpin = 1.0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || !gl.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const speedMult = speedRef.current === 'lively' ? 1.45 : 1.0;
      elapsed += dt * speedMult;

      const s = settingsRef.current;

      // Sync render setting toggles
      mapMesh.material = s.pbrMaterials ? mapPbrMat : mapBasicMat;
      skylineInstanced.material = s.pbrMaterials ? bldgPbrMat : bldgBasicMat;
      skylineInstanced.visible = s.gpuInstancing;
      penthouseInstanced.visible = s.gpuInstancing;
      palmTrunks.visible = s.gpuInstancing;
      palmCanopies.visible = s.gpuInstancing;
      volCone.visible = s.volumetricLighting && !ts7Ref.current;
      ikGroup.visible = s.inverseKinematics;
      probeMesh.visible = s.magnusEffect;

      // Animated water ripple uniform
      waterMat.uniforms.uTime.value = elapsed;

      // Traditional white dhow cruising smoothly across Doha Bay
      dhowT = (dhowT + dt * 0.032 * speedMult) % 1;
      dhowCurve.getPoint(dhowT, _vec3A);
      dhowCurve.getTangent(dhowT, _vec3B);
      dhow.group.position.copy(_vec3A);
      dhow.group.rotation.set(
        Math.sin(elapsed * 2.2) * 0.018,
        Math.atan2(_vec3B.x, _vec3B.z),
        Math.cos(elapsed * 1.9) * 0.025
      );
      dhow.wakeMesh.scale.set(
        1 + Math.sin(elapsed * 3.0) * 0.06,
        1,
        1 + Math.cos(elapsed * 2.4) * 0.08
      );

      // ─── UPDATE 3D TRAFFIC SIGNAL PHASES (NS GREEN -> AMBER -> ALL RED -> EW) ───
      const CYCLE = 16.0;
      for (const rig of signalRigs) {
        const ph = (elapsed + rig.phaseOffset) % CYCLE;
        let state: TrafficSignalRig['state'];
        if (ph < 6.0) state = 'ns_green';
        else if (ph < 7.4) state = 'ns_amber';
        else if (ph < 8.1) state = 'all_red_1';
        else if (ph < 14.0) state = 'ew_green';
        else if (ph < 15.3) state = 'ew_amber';
        else state = 'all_red_2';
        rig.state = state;

        rig.nsRed.color.setHex(
          state === 'ns_green' || state === 'ns_amber' ? 0x3a1010 : 0xff2b2b
        );
        rig.nsAmber.color.setHex(state === 'ns_amber' ? 0xffb824 : 0x38280e);
        rig.nsGreen.color.setHex(state === 'ns_green' ? 0x26ff78 : 0x10361a);

        rig.ewRed.color.setHex(
          state === 'ew_green' || state === 'ew_amber' ? 0x3a1010 : 0xff2b2b
        );
        rig.ewAmber.color.setHex(state === 'ew_amber' ? 0xffb824 : 0x38280e);
        rig.ewGreen.color.setHex(state === 'ew_green' ? 0x26ff78 : 0x10361a);
      }

      // ─── RANDOM EMERGENCY UNIT DISPATCH (POLICE OR AMBULANCE OCCASIONALLY) ───
      const anyEmergencyActive = vehicles.some((v) => v.isEmergency && v.active);
      if (!anyEmergencyActive) {
        emergencyCooldown -= dt;
        if (emergencyCooldown <= 0) {
          const emergencies = vehicles.filter((v) => v.isEmergency);
          const pick = emergencies[Math.floor(Math.random() * emergencies.length)];
          if (pick) {
            const start = roadGraph.edges[Math.floor(Math.random() * roadGraph.edges.length)];
            pick.edge = start;
            pick.dist = 0;
            pick.curSpeed = pick.maxSpeed * 0.7;
            pick.active = true;
            pick.dutyTimeLeft = 18 + Math.random() * 14; // patrol for ~18-32s
            pick.mesh.visible = true;
          }
          emergencyCooldown = 18 + Math.random() * 20; // quiet gap before next dispatch
        }
      }

      // ─── AUTONOMOUS ROAMING VEHICLES: SIGNALS, QUEUING & RANDOM TURNS ───
      for (const v of vehicles) {
        if (!v.active) continue;

        if (v.isEmergency) {
          v.dutyTimeLeft -= dt;
          if (v.dutyTimeLeft <= 0 && v.dist < 0.06) {
            v.active = false;
            v.mesh.visible = false;
            continue;
          }
          // Alternating emergency lightbar flash
          const strobe = Math.floor(elapsed * 9.5) % 2 === 0;
          if (v.kind === 'police') {
            v.flashRed?.color.setHex(strobe ? 0xff2424 : 0x330808);
            v.flashBlue?.color.setHex(strobe ? 0x0a1c3a : 0x38a2ff);
          } else if (v.kind === 'ambulance') {
            v.flashRed?.color.setHex(strobe ? 0xff2424 : 0x3b0909);
            v.flashBlue?.color.setHex(strobe ? 0x3b3b3b : 0xffffff);
          }
        }

        const remaining = v.edge.length - v.dist;
        let shouldStop = false;

        // Respect red & amber traffic lights ahead (unless emergency unit rushing!)
        if (!v.isEmergency && remaining < 0.14 && remaining > 0.045) {
          const rig = signalMap.get(v.edge.to);
          if (rig) {
            const canGo =
              (v.edge.axis === 'ns' && rig.state === 'ns_green') ||
              (v.edge.axis === 'ew' && rig.state === 'ew_green');
            if (!canGo) shouldStop = true;
          }
        }

        // Maintain safe car-following distance on same directed lane
        if (!shouldStop) {
          for (const other of vehicles) {
            if (other === v || !other.active || other.edge !== v.edge) continue;
            const gap = other.dist - v.dist;
            if (gap > 0 && gap < 0.115) {
              shouldStop = true;
              break;
            }
          }
        }

        const targetSpeed = shouldStop ? 0 : v.maxSpeed * speedMult;
        v.curSpeed = THREE.MathUtils.damp(v.curSpeed, targetSpeed, shouldStop ? 7.5 : 3.2, dt);
        v.dist += v.curSpeed * dt;

        // At intersection, pick a valid random next street (avoid instant U-turn if possible)
        if (v.dist >= v.edge.length) {
          const options = roadGraph.outgoing.get(v.edge.to) || roadGraph.edges;
          const nonU = options.filter((o) => o.to !== v.edge.from);
          const pool = nonU.length > 0 ? nonU : options;
          const next = pool[Math.floor(Math.random() * pool.length)];
          v.dist = Math.max(0, v.dist - v.edge.length);
          v.edge = next;
        }

        const u = THREE.MathUtils.clamp(v.dist / Math.max(0.001, v.edge.length), 0, 1);
        v.edge.curve.getPoint(u, _vec3A);
        v.edge.curve.getTangent(u, _vec3B);
        v.worldPos.copy(_vec3A);
        v.mesh.position.copy(_vec3A);
        v.mesh.rotation.y = Math.atan2(_vec3B.x, _vec3B.z);
      }

      // ─── QATAR AIRWAYS PLANE WITH REALISTIC QUIET COOLDOWN GAPS ───
      if (!flightActive) {
        flightCooldown -= dt;
        contrailMat.opacity = Math.max(0, contrailMat.opacity - dt * 0.22);
        if (flightCooldown <= 0) {
          flightSeed++;
          flightCurve = createRandomFlightCurve(flightSeed);
          flightSpeed = 0.082 + Math.random() * 0.032;
          flightT = 0;
          flightActive = true;
          plane.visible = true;
          contrailMat.opacity = 0.46;
          const startPt = flightCurve.getPoint(0);
          for (let i = 0; i < CONTRAIL_POINTS; i++) {
            contrailHistory[i].copy(startPt);
          }
        }
      } else {
        flightT += dt * flightSpeed * speedMult;
        if (flightT >= 1.0) {
          flightActive = false;
          plane.visible = false;
          flightCooldown = 14 + Math.random() * 16; // wait 14-30s before next random flight
        } else {
          flightCurve.getPoint(flightT, _vec3A);
          flightCurve.getTangent(flightT, _vec3B);
          plane.position.copy(_vec3A);
          _vec3C.copy(_vec3A).add(_vec3B);
          plane.lookAt(_vec3C);
          plane.rotateZ(Math.sin(flightT * Math.PI * 2 + flightSeed) * 0.16);

          // Fade plane contrail gracefully near entry/exit of dome arc
          const arcFade = Math.sin(flightT * Math.PI);
          contrailMat.opacity = 0.46 * Math.min(1, arcFade * 2.2);

          for (let i = CONTRAIL_POINTS - 1; i > 0; i--) {
            contrailHistory[i].copy(contrailHistory[i - 1]);
          }
          _vec3D.copy(_vec3B).normalize().multiplyScalar(-0.09);
          contrailHistory[0].copy(_vec3A).add(_vec3D);
          for (let i = 0; i < CONTRAIL_POINTS; i++) {
            const idx = i * 3;
            contrailPositions[idx] = contrailHistory[i].x;
            contrailPositions[idx + 1] = contrailHistory[i].y;
            contrailPositions[idx + 2] = contrailHistory[i].z;
            const fade = Math.pow(1 - i / (CONTRAIL_POINTS - 1), 1.6);
            contrailColors[idx] = 0.92 * fade;
            contrailColors[idx + 1] = 0.97 * fade;
            contrailColors[idx + 2] = 1.0 * fade;
          }
          contrailGeo.attributes.position.needsUpdate = true;
          contrailGeo.attributes.color.needsUpdate = true;
        }
      }

      // Subtle compass arc sweep & Magnus impulse drone
      ikGroup.rotation.y = elapsed * 0.18;
      if (impulseRef.current > 0.01) {
        probeSpin += impulseRef.current * dt * 2.4;
        impulseRef.current = THREE.MathUtils.damp(impulseRef.current, 0, 2.2, dt);
      }
      probeAngle += dt * (0.45 + probeSpin * 0.18) * speedMult;
      probeSpin = THREE.MathUtils.damp(probeSpin, 1.0, 0.9, dt);
      probeMesh.position.set(
        Math.cos(probeAngle) * 1.48,
        0.56 + Math.sin(elapsed * 2.1) * 0.08,
        Math.sin(probeAngle) * 1.48
      );
      probeMesh.rotation.y = elapsed * 1.6;

      // Destination-triggered navigation ribbon, chevrons, camera shift & floating pin
      const navNow = Boolean(navActiveRef.current && routeRef.current);
      if (navNow && routeRef.current) {
        rebuildRouteGeometry(routeRef.current);
      } else if (prevNavActive && !navNow) {
        rebuildRouteGeometry(null);
        desiredCamPos.copy(baseCamPos);
        desiredCamTarget.copy(baseCamTarget);
        if (!userControlling) cameraTransitionActive = true;
      }
      prevNavActive = navNow;

      let showPinBadge = false;
      if (navNow && activeRouteCurve && routeRef.current) {
        navProgress = (navProgress + dt * 0.075 * speedMult) % 1;
        if (Math.abs(navProgress - lastReportedProg) > 0.025) {
          lastReportedProg = navProgress;
          onProgressRef.current?.(navProgress);
        }

        // March directional cyan chevrons smoothly along the route ribbon
        for (let i = 0; i < CHEVRON_COUNT; i++) {
          const ct = (i / CHEVRON_COUNT + elapsed * 0.24) % 1;
          activeRouteCurve.getPoint(ct, _vec3A);
          activeRouteCurve.getTangent(ct, _vec3B);
          _quat.setFromUnitVectors(_vec3C.set(0, 0, 1), _vec3B.setY(0).normalize());
          _scale.set(1, 1, 1);
          _vec3A.y = GROUND_Y + 0.032;
          _mat4.compose(_vec3A, _quat, _scale);
          chevrons.setMatrixAt(i, _mat4);
        }
        chevrons.instanceMatrix.needsUpdate = true;

        // Animate floating 3D pin head & ground halo pulse
        pinHead.position.y = GROUND_Y + 0.42 + Math.sin(elapsed * 3.1) * 0.03;
        pinHead.rotation.y = elapsed * 1.5;
        const ringPulse = 1 + ((elapsed * 0.9) % 1) * 0.85;
        pinRing.scale.set(ringPulse, 1, ringPulse);
        pinRingMat.opacity = (1 - ((elapsed * 0.9) % 1)) * 0.8;

        // Project 3D pin top directly onto HTML badge (zero React re-renders)
        if (pinBadgeRef.current && container) {
          _vec3A.set(pinGroup.position.x, GROUND_Y + 0.56, pinGroup.position.z);
          globeGroup.localToWorld(_vec3A);
          _vec3A.project(camera);
          if (_vec3A.z < 1 && _vec3A.z > -1) {
            const cw = container.clientWidth;
            const ch = container.clientHeight;
            const sx = (_vec3A.x * 0.5 + 0.5) * cw;
            const sy = (-_vec3A.y * 0.5 + 0.5) * ch;
            pinBadgeRef.current.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -100%)`;
            showPinBadge = true;
          }
        }
      }

      if (pinBadgeRef.current) {
        pinBadgeRef.current.style.opacity = showPinBadge ? '1' : '0';
      }

      // Smooth damped camera transition toward route or showcase framing
      if (cameraTransitionActive && !userControlling) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredCamPos.x, 3.4, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredCamPos.y, 3.4, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredCamPos.z, 3.4, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, desiredCamTarget.x, 3.8, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, desiredCamTarget.y, 3.8, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, desiredCamTarget.z, 3.8, dt);
        if (
          camera.position.distanceToSquared(desiredCamPos) < 0.002 &&
          controls.target.distanceToSquared(desiredCamTarget) < 0.001
        ) {
          cameraTransitionActive = false;
        }
      }

      // Gentle GPS heading tie-in on compass ring
      const headingRad = -((gpsRef.current.heading ?? 0) * Math.PI) / 180;
      compassMesh.rotation.y = THREE.MathUtils.damp(compassMesh.rotation.y, headingRad * 0.14, 2.0, dt);

      controls.update();

      if (composer && bokehPass && s.depthOfField && !ts7Ref.current) {
        const uniforms = bokehPass.uniforms as Record<string, { value: number }>;
        uniforms['focus'].value = camera.position.distanceTo(controls.target);
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      controls.dispose();
      if (composer) composer.dispose();
      ribbonMesh.geometry.dispose();
      ribbonGlowMesh.geometry.dispose();
      disposables.forEach((d) => d.dispose());
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const coordText =
    gps.source === 'gps'
      ? `${gps.lat.toFixed(4)}, ${gps.lng.toFixed(4)}`
      : 'Doha Corniche · 25.2854° N';

  const triggerMagnusSpin = () => {
    impulseRef.current += 2.2;
  };

  // Projected destination pin pill overlay (no backdrop-blur over WebGL!)
  const floatingPinOverlay = (
    <div
      ref={pinBadgeRef}
      style={{
        opacity: 0,
        transform: 'translate3d(-999px, -999px, 0)',
        pointerEvents: 'none',
        background: 'rgba(6, 18, 28, 0.9)',
        border: '1px solid rgba(88, 232, 255, 0.58)',
        boxShadow: '0 6px 20px rgba(0, 18, 32, 0.65)',
      }}
      className="absolute top-0 left-0 z-20 rounded-full px-2.5 py-1 flex items-center gap-1.5 whitespace-nowrap transition-opacity duration-200"
    >
      <span className="w-1.5 h-1.5 rounded-full bg-[#58ecff] shrink-0" />
      <span
        ref={pinTitleRef}
        className="text-[10px] font-semibold text-[#eefaff] tracking-tight"
      />
      <span className="text-[10px] text-[#7deeff] font-mono tabular-nums">
        <span ref={pinMetaRef} />
      </span>
    </div>
  );

  if (embedded) {
    return (
      <div className="dash-glass-panel relative w-full h-[335px] lg:h-full lg:min-h-[250px] rounded-[26px] overflow-hidden flex flex-col select-none">
        {/* Top subtle navigation card header */}
        <div className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-1 shrink-0 z-10">
          <button
            type="button"
            onClick={onExpandNav}
            className="flex items-center gap-3 min-w-0 text-left cursor-pointer group"
          >
            <div className="w-9 h-9 rounded-full bg-white/[0.08] flex items-center justify-center shrink-0">
              <Compass className="w-[18px] h-[18px] text-[#7deeff]" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] text-white/45 leading-tight">
                {isNavigating && activeRoute
                  ? `${activeRoute.distanceKm} km · ${activeRoute.etaMin} min`
                  : 'Doha Corniche · Tap to navigate'}
              </div>
              <div className="text-[15px] font-medium text-[#f0f2f5] truncate group-hover:text-white transition-colors leading-snug">
                {isNavigating && activeRoute
                  ? activeRoute.label
                  : activeRouteLabel || '3D Navigation'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onLaunchExternalNav(navProvider)}
            title={`Open ${PROVIDER_LABELS[navProvider]}`}
            aria-label={`Open ${PROVIDER_LABELS[navProvider]}`}
            className="min-h-[34px] min-w-[34px] rounded-full hover:bg-white/[0.09] text-white/45 hover:text-white/90 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 3D Doha Corniche Half-Globe Diorama seated inside the card */}
        <div className="relative flex-1 min-h-0 w-full overflow-hidden">
          <div
            ref={mountRef}
            aria-label="Interactive 3D Doha Corniche half-globe diorama. Drag to orbit."
            className="absolute inset-0 cursor-grab active:cursor-grabbing"
          />
          {floatingPinOverlay}
        </div>

        {/* Footer strip */}
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-t border-white/[0.06] shrink-0">
          <button
            type="button"
            onClick={onExpandNav}
            className="flex items-center gap-2 min-w-0 text-left text-xs text-white/75 hover:text-white transition-colors cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5 text-white/55 shrink-0" />
            <span className="truncate font-medium">
              {isNavigating && activeRoute
                ? `${activeRoute.label} · Navigating`
                : `${PROVIDER_LABELS[navProvider]} · Navigation`}
            </span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            {isNavigating && onStopNavigation && (
              <button
                type="button"
                onClick={onStopNavigation}
                className="min-h-[28px] px-2.5 rounded-full bg-[#e2a458] hover:bg-[#ebb169] text-[#05080d] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Square className="w-2.5 h-2.5 fill-current" />
                <span>Stop</span>
              </button>
            )}

            <button
              type="button"
              onClick={triggerMagnusSpin}
              title="Apply Magnus spin impulse"
              aria-label="Apply Magnus spin impulse"
              className="min-h-[28px] min-w-[28px] rounded-full hover:bg-white/[0.09] text-white/45 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <Orbit className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center select-none w-full">
      {/* Three.js 3D Doha Corniche Half-Globe Mount */}
      <div
        className={`relative w-full ${
          compact ? 'h-[268px] max-w-[320px]' : 'h-[305px] xl:h-[365px] max-w-[440px]'
        }`}
      >
        <div
          ref={mountRef}
          aria-label="Interactive 3D Doha Corniche half-globe diorama. Drag to orbit."
          className="absolute inset-0 cursor-grab active:cursor-grabbing"
        />
        {floatingPinOverlay}
      </div>

      {/* Machined dark metallic plinth bar */}
      <div
        className={`snow-globe-plinth relative -mt-2 rounded-[22px] border border-white/10 px-4 pt-3 pb-3 text-center ${
          compact ? 'w-[268px]' : 'w-[310px] xl:w-[356px]'
        }`}
      >
        <div className="flex items-center justify-center gap-1.5 text-[11px] font-mono tabular-nums text-white/75">
          <Compass className="w-3.5 h-3.5 text-[#58ecff] shrink-0" />
          <span className="truncate">
            {isNavigating && activeRoute
              ? `${activeRoute.label} · ${activeRoute.distanceKm} km · ${activeRoute.etaMin} min`
              : activeRouteLabel || coordText}
          </span>
        </div>

        <div className="mt-2.5 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={onExpandNav}
            className="flex-1 min-h-[40px] px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] active:scale-[0.98] text-xs font-medium text-[#f4f7fb] flex items-center justify-center gap-1.5 transition-all whitespace-nowrap cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5 shrink-0" />
            <span>Map</span>
          </button>

          {isNavigating && onStopNavigation ? (
            <button
              type="button"
              onClick={onStopNavigation}
              className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#e2a458] hover:bg-[#ebb169] active:scale-[0.98] text-xs font-semibold text-[#05080d] flex items-center justify-center gap-1.5 transition-all whitespace-nowrap cursor-pointer"
            >
              <Square className="w-3 h-3 fill-current shrink-0" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onLaunchExternalNav(navProvider)}
              className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#58ecff] hover:bg-[#84f3ff] active:scale-[0.98] text-xs font-semibold text-[#04080e] flex items-center justify-center gap-1.5 transition-all whitespace-nowrap cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>{PROVIDER_LABELS[navProvider]}</span>
            </button>
          )}

          <button
            type="button"
            onClick={triggerMagnusSpin}
            title="Apply Magnus spin impulse"
            aria-label="Apply Magnus spin impulse"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-white/[0.08] hover:bg-white/[0.14] active:scale-[0.96] text-white/80 hover:text-white flex items-center justify-center transition-all cursor-pointer"
          >
            <Orbit className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
