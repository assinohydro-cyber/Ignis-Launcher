import React, { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  Box,
  ChevronLeft,
  ChevronRight,
  Compass,
  ExternalLink,
  Flame,
  Layers,
  LocateFixed,
  Navigation,
  Search,
  Square,
} from 'lucide-react';
import {
  DomeEffect,
  GlobeRenderSettings,
  GpsSnapshot,
  NavProvider,
} from '../types/launcher';
import {
  ActiveRoute,
  DEFAULT_ORIGIN_COORDS,
  buildRouteForLocation,
  fetchRealDrivingGeometry,
} from '../utils/navRoutes';
import {
  EMPTY_GEOJSON,
  OfflineGeoJsonCollection,
  canReachOnlineMap,
  extractQatarLandmarks,
  loadQatarOfflineGeoJson,
} from '../utils/offlineMapStore';
import { FieryGaugeCanvas } from './FieryGaugeCanvas';
import { OfflineQatarCanvas } from './OfflineQatarCanvas';

// Global TypeScript contract for Kotlin -> WebView globe updates (IgnisNativeBridge lives in utils/carBridge.ts)
interface IgnisGlobeBridgeApi {
  setDestination: (label: string, distanceKm?: number, etaMin?: number) => void;
  stopNavigation: () => void;
  updateGps: (lat: number, lng: number, heading: number, speedKmh: number) => void;
  pulseSpin: () => void;
}

declare global {
  interface Window {
    IgnisGlobeBridge?: IgnisGlobeBridgeApi;
  }
}

interface ProviderVisual {
  label: string;
  routeHex: string;
  glowHex: string;
  rimHex: string;
  buttonBg: string;
}

const PROVIDER_VISUALS: Record<NavProvider, ProviderVisual> = {
  'google-maps': {
    label: 'Google Maps',
    routeHex: '#38aaff',
    glowHex: '#6ce2ff',
    rimHex: '#52d6ff',
    buttonBg: '#48d4ff',
  },
  waze: {
    label: 'Waze',
    routeHex: '#22d3ff',
    glowHex: '#84f3ff',
    rimHex: '#3ae8ff',
    buttonBg: '#3be3ff',
  },
  osmand: {
    label: 'OsmAnd',
    routeHex: '#56c2ff',
    glowHex: '#98e2ff',
    rimHex: '#65d0ff',
    buttonBg: '#5cc8ff',
  },
  'magic-earth': {
    label: 'Magic Earth',
    routeHex: '#34d399',
    glowHex: '#6ee7b7',
    rimHex: '#34d399',
    buttonBg: '#4ade80',
  },
};

const OPENFREEMAP_DAY_STYLE = 'https://tiles.openfreemap.org/styles/bright';
const MAP_DIM_STORAGE_KEY = 'ignis-map-dimension-v1';
const MAP_STYLE_STORAGE_KEY = 'ignis-map-style-v2';
const OFFLINE_SOURCE_ID = 'qatarOffline';
const ROUTE_SOURCE_ID = 'ignis-route-source';
const ROUTE_HALO_LAYER_ID = 'ignis-route-halo';
const ROUTE_CORE_LAYER_ID = 'ignis-route-core';
const BUILDINGS_LAYER_ID = 'ignis-3d-buildings';
const OFFLINE_BUILDINGS_LAYER_ID = 'ignis-offline-qatar-buildings';

const DEFAULT_3D_IDLE_CENTER = {
  lat: 25.31806,
  lng: 51.53051,
};
const DEFAULT_3D_IDLE_BEARING = 226.7;
const CHASE_CAMERA_PADDING = { top: 82, bottom: 26, left: 0, right: 0 };

function buildOfflineQatarStyle(
  accentHex: string,
  show3d: boolean,
  data: OfflineGeoJsonCollection = EMPTY_GEOJSON
): StyleSpecification {
  return {
    version: 8,
    sources: {
      [OFFLINE_SOURCE_ID]: {
        type: 'geojson',
        // Pass parsed GeoJSON directly on main thread so MapLibre NEVER fails fetching
        // a relative URL inside a blob-URL WebWorker on Android WebView when offline.
        data: data as unknown as GeoJSON.FeatureCollection,
      },
    },
    layers: [
      {
        id: 'offline-bg',
        type: 'background',
        paint: { 'background-color': '#e7eef4' },
      },
      {
        id: 'offline-roads-primary-casing',
        type: 'line',
        source: OFFLINE_SOURCE_ID,
        filter: ['all', ['==', ['get', 'k'], 'r'], ['==', ['get', 'c'], 3]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#9eb2c6', 'line-width': 3.6, 'line-opacity': 0.92 },
      },
      {
        id: 'offline-roads-primary',
        type: 'line',
        source: OFFLINE_SOURCE_ID,
        filter: ['all', ['==', ['get', 'k'], 'r'], ['==', ['get', 'c'], 3]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 2.1, 'line-opacity': 1 },
      },
      {
        id: 'offline-roads-trunk-casing',
        type: 'line',
        source: OFFLINE_SOURCE_ID,
        filter: ['all', ['==', ['get', 'k'], 'r'], ['==', ['get', 'c'], 2]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#d19f3d', 'line-width': 4.8, 'line-opacity': 0.95 },
      },
      {
        id: 'offline-roads-trunk',
        type: 'line',
        source: OFFLINE_SOURCE_ID,
        filter: ['all', ['==', ['get', 'k'], 'r'], ['==', ['get', 'c'], 2]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffe59c', 'line-width': 3.2, 'line-opacity': 1 },
      },
      {
        id: 'offline-roads-motorway-casing',
        type: 'line',
        source: OFFLINE_SOURCE_ID,
        filter: ['all', ['==', ['get', 'k'], 'r'], ['==', ['get', 'c'], 1]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#bd811b', 'line-width': 6.0, 'line-opacity': 0.98 },
      },
      {
        id: 'offline-roads-motorway',
        type: 'line',
        source: OFFLINE_SOURCE_ID,
        filter: ['all', ['==', ['get', 'k'], 'r'], ['==', ['get', 'c'], 1]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffd257', 'line-width': 4.0, 'line-opacity': 1 },
      },
      {
        id: OFFLINE_BUILDINGS_LAYER_ID,
        type: 'fill-extrusion',
        source: OFFLINE_SOURCE_ID,
        filter: ['==', ['get', 'k'], 'b'],
        layout: { visibility: show3d ? 'visible' : 'none' },
        paint: {
          'fill-extrusion-color': [
            'interpolate',
            ['linear'],
            ['coalesce', ['get', 'h'], 18],
            0,
            '#dce5ef',
            35,
            '#b8cadc',
            90,
            '#8faec9',
            180,
            accentHex,
          ],
          'fill-extrusion-height': ['coalesce', ['get', 'h'], 18],
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': 0.72,
        },
      },
    ],
  };
}

function buildLandmarkLabelElement(name: string): HTMLDivElement {
  const el = document.createElement('div');
  el.style.pointerEvents = 'none';
  el.style.padding = '1px 6px';
  el.style.borderRadius = '999px';
  el.style.background = 'rgba(255, 255, 255, 0.86)';
  el.style.border = '1px solid rgba(15, 23, 42, 0.14)';
  el.style.boxShadow = '0 1px 4px rgba(15, 23, 42, 0.12)';
  el.style.color = '#1e293b';
  el.style.fontSize = '9.5px';
  el.style.fontWeight = '600';
  el.style.letterSpacing = '0.01em';
  el.style.whiteSpace = 'nowrap';
  el.textContent = name;
  return el;
}

const SATELLITE_HYBRID_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    esriImagery: {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 19,
    },
    esriRoads: {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 19,
    },
    esriLabels: {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 19,
    },
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#0b121a' } },
    { id: 'esri-imagery', type: 'raster', source: 'esriImagery' },
    {
      id: 'esri-roads',
      type: 'raster',
      source: 'esriRoads',
      paint: { 'raster-opacity': 0.78 },
    },
    {
      id: 'esri-labels',
      type: 'raster',
      source: 'esriLabels',
      paint: { 'raster-opacity': 0.9 },
    },
  ],
};

function isWebGLSupported(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl'))
    );
  } catch {
    return false;
  }
}

function readStoredDimension(): '3d' | '2d' {
  try {
    const val = window.localStorage.getItem(MAP_DIM_STORAGE_KEY);
    if (val === '2d' || val === '3d') return val;
  } catch {
    // Ignore
  }
  return '3d';
}

function readStoredStyle(): 'day' | 'satellite' {
  try {
    const val = window.localStorage.getItem(MAP_STYLE_STORAGE_KEY);
    if (val === 'satellite' || val === 'day') return val;
  } catch {
    // Ignore
  }
  return 'day';
}

function buildCarElement(heading: number, routeHex: string, glowHex: string): HTMLDivElement {
  const el = document.createElement('div');
  el.style.width = '38px';
  el.style.height = '38px';
  el.style.display = 'flex';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';
  el.style.pointerEvents = 'none';
  el.innerHTML = `<div style="width:36px;height:36px;display:flex;align-items:center;justify-content:center;transform:rotate(${Math.round(
    heading
  )}deg);filter:drop-shadow(0 2px 6px rgba(15,23,42,0.38));transition:transform 260ms ease;">
    <svg viewBox="0 0 36 36" width="34" height="34" xmlns="http://www.w3.org/2000/svg">
      <circle cx="18" cy="18" r="14" fill="#ffffff" stroke="#0284c7" stroke-width="2.6" />
      <path d="M18 6 L25 25 L18 20.6 L11 25 Z" fill="#0284c7" stroke="${routeHex}" stroke-width="0.6" stroke-linejoin="round" />
    </svg>
  </div>`;
  return el;
}

function buildDestElement(routeHex: string, glowHex: string): HTMLDivElement {
  const el = document.createElement('div');
  el.style.width = '28px';
  el.style.height = '38px';
  el.style.display = 'flex';
  el.style.alignItems = 'flex-end';
  el.style.justifyContent = 'center';
  el.style.pointerEvents = 'none';
  el.style.filter = `drop-shadow(0 4px 10px ${glowHex})`;
  el.innerHTML = `<svg viewBox="0 0 32 40" width="28" height="36" xmlns="http://www.w3.org/2000/svg">
    <path d="M16 2 C8.8 2 3 7.7 3 14.8 C3 24.4 16 38 16 38 C16 38 29 24.4 29 14.8 C29 7.7 23.2 2 16 2 Z" fill="${routeHex}" stroke="#f0fbff" stroke-width="2" />
    <circle cx="16" cy="14.5" r="5" fill="#061420" />
  </svg>`;
  return el;
}

function findFirstVectorSource(map: maplibregl.Map): string | null {
  const style = map.getStyle();
  if (!style?.sources) return null;
  if (style.sources.openmaptiles) return 'openmaptiles';
  for (const [id, src] of Object.entries(style.sources)) {
    if (src && (src as { type?: string }).type === 'vector') {
      return id;
    }
  }
  return null;
}

function findLabelLayerId(map: maplibregl.Map): string | undefined {
  const layers = map.getStyle()?.layers;
  if (!layers) return undefined;
  for (const layer of layers) {
    if (layer.type === 'symbol' && (layer.layout as { 'text-field'?: unknown })?.['text-field']) {
      return layer.id;
    }
  }
  return undefined;
}

function tintDayCockpitStyle(map: maplibregl.Map) {
  const layers = map.getStyle()?.layers;
  if (!layers) return;

  for (const layer of layers) {
    try {
      if (layer.id === 'background' && layer.type === 'background') {
        map.setPaintProperty(layer.id, 'background-color', '#e4ebf2');
      } else if (
        layer.type === 'fill' &&
        ((layer as { 'source-layer'?: string })['source-layer'] === 'water' ||
          layer.id.includes('water'))
      ) {
        map.setPaintProperty(layer.id, 'fill-color', '#a8d4f8');
      } else if (layer.id === 'building' && layer.type === 'fill') {
        map.setPaintProperty(layer.id, 'fill-color', '#e3e8ef');
        map.setPaintProperty(layer.id, 'fill-outline-color', '#cbd5e1');
      } else if (
        layer.type === 'line' &&
        (layer as { 'source-layer'?: string })['source-layer'] === 'transportation'
      ) {
        if (layer.id.includes('casing')) {
          map.setPaintProperty(layer.id, 'line-color', '#8fa3b8');
        } else if (
          layer.id.includes('primary') ||
          layer.id.includes('secondary') ||
          layer.id.includes('tertiary') ||
          layer.id.includes('street') ||
          layer.id.includes('residential') ||
          layer.id.includes('minor')
        ) {
          map.setPaintProperty(layer.id, 'line-color', '#d5dde6');
        }
      }
    } catch {
      // Skip unsupported properties
    }
  }
}

function apply3DBuildingsLayer(map: maplibregl.Map, show3d: boolean, accentHex: string) {
  if (map.getLayer(OFFLINE_BUILDINGS_LAYER_ID)) {
    map.setLayoutProperty(OFFLINE_BUILDINGS_LAYER_ID, 'visibility', show3d ? 'visible' : 'none');
  }
  if (map.getLayer(BUILDINGS_LAYER_ID)) {
    map.setLayoutProperty(BUILDINGS_LAYER_ID, 'visibility', show3d ? 'visible' : 'none');
    return;
  }

  const vectorSourceId = findFirstVectorSource(map);
  if (!vectorSourceId) return;

  const beforeId = findLabelLayerId(map);

  try {
    map.addLayer(
      {
        id: BUILDINGS_LAYER_ID,
        type: 'fill-extrusion',
        source: vectorSourceId,
        'source-layer': 'building',
        minzoom: 12.2,
        layout: {
          visibility: show3d ? 'visible' : 'none',
        },
        paint: {
          'fill-extrusion-color': [
            'interpolate',
            ['linear'],
            ['coalesce', ['get', 'render_height'], 14],
            0,
            '#e7ecf2',
            30,
            '#d2dce8',
            85,
            '#b7c9dd',
            180,
            accentHex,
          ],
          'fill-extrusion-height': [
            'interpolate',
            ['linear'],
            ['zoom'],
            12.2,
            0,
            13.6,
            ['coalesce', ['get', 'render_height'], 12],
          ],
          'fill-extrusion-base': [
            'interpolate',
            ['linear'],
            ['zoom'],
            12.2,
            0,
            13.6,
            ['coalesce', ['get', 'render_min_height'], 0],
          ],
          'fill-extrusion-opacity': 0.68,
        },
      },
      beforeId
    );
  } catch {
    // Source may lack a 'building' layer
  }
}

function syncRouteLayers(
  map: maplibregl.Map,
  coords: Array<[number, number]> | null,
  routeHex: string,
  glowHex: string
) {
  const emptyGeoJson = {
    type: 'FeatureCollection' as const,
    features: [],
  };

  const data =
    coords && coords.length >= 2
      ? {
          type: 'FeatureCollection' as const,
          features: [
            {
              type: 'Feature' as const,
              properties: {},
              geometry: {
                type: 'LineString' as const,
                coordinates: coords,
              },
            },
          ],
        }
      : emptyGeoJson;

  const existing = map.getSource(ROUTE_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
  if (existing) {
    existing.setData(data);
    if (map.getLayer(ROUTE_HALO_LAYER_ID)) {
      map.setPaintProperty(ROUTE_HALO_LAYER_ID, 'line-color', glowHex);
    }
    if (map.getLayer(ROUTE_CORE_LAYER_ID)) {
      map.setPaintProperty(ROUTE_CORE_LAYER_ID, 'line-color', routeHex);
    }
    return;
  }

  try {
    map.addSource(ROUTE_SOURCE_ID, {
      type: 'geojson',
      data,
    });
    map.addLayer({
      id: ROUTE_HALO_LAYER_ID,
      type: 'line',
      source: ROUTE_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': glowHex,
        'line-width': 11,
        'line-opacity': 0.36,
        'line-blur': 2,
      },
    });
    map.addLayer({
      id: ROUTE_CORE_LAYER_ID,
      type: 'line',
      source: ROUTE_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': routeHex,
        'line-width': 5,
        'line-opacity': 0.98,
      },
    });
  } catch {
    // Retried on style.load
  }
}

export interface SnowGlobeNavProps {
  gps: GpsSnapshot;
  domeEffect?: DomeEffect;
  domeSpeed: 'gentle' | 'lively';
  navProvider: NavProvider;
  activeRouteLabel?: string | null;
  activeRoute?: ActiveRoute | null;
  isNavigating?: boolean;
  navStarted?: boolean;
  renderSettings?: GlobeRenderSettings;
  onExpandNav: () => void;
  onLaunchExternalNav: (provider?: NavProvider) => void;
  onStartDriving?: () => void;
  onStopNavigation?: () => void;
  onProgressChange?: (progress: number) => void;
  onRouteMetricsChange?: (
    label: string,
    distanceKm: number,
    etaMin: number,
    destLat?: number,
    destLng?: number
  ) => void;
  onExternalDestination?: (route: ActiveRoute) => void;
  compact?: boolean;
  embedded?: boolean;
  ts7Optimized?: boolean;
  liveSpeedKmh?: number;
  unit?: 'kmh' | 'mph';
}

export const SnowGlobeNav: React.FC<SnowGlobeNavProps> = ({
  gps,
  navProvider,
  activeRouteLabel,
  activeRoute = null,
  isNavigating = false,
  navStarted = false,
  onExpandNav,
  onLaunchExternalNav,
  onStartDriving,
  onStopNavigation,
  onRouteMetricsChange,
  onExternalDestination,
  compact = false,
  embedded = false,
  ts7Optimized = false,
  liveSpeedKmh,
  unit = 'kmh',
}) => {
  const mapHostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const carMarkerRef = useRef<maplibregl.Marker | null>(null);
  const destMarkerRef = useRef<maplibregl.Marker | null>(null);
  const offlineLabelMarkersRef = useRef<maplibregl.Marker[]>([]);
  const offlineGeoJsonRef = useRef<OfflineGeoJsonCollection | null>(null);
  const routeCoordsRef = useRef<Array<[number, number]> | null>(null);
  const routeBoundsRef = useRef<maplibregl.LngLatBounds | null>(null);
  const followPausedRef = useRef(false);
  const styleLoadedRef = useRef(false);
  const offlineFallbackActiveRef = useRef(false);
  const navStartedRef = useRef(navStarted);
  const onStopRef = useRef(onStopNavigation);
  const onExternalDestRef = useRef(onExternalDestination);
  const onMetricsRef = useRef(onRouteMetricsChange);
  const swipeRef = useRef<{ active: boolean; startX: number; startY: number }>({
    active: false,
    startX: 0,
    startY: 0,
  });

  const [domePage, setDomePage] = useState<'map' | 'speed'>('map');
  const [mapStyle, setMapStyle] = useState<'day' | 'satellite'>(() => readStoredStyle());
  const [mapDimension, setMapDimension] = useState<'3d' | '2d'>(() => readStoredDimension());
  const [usingOfflineBase, setUsingOfflineBase] = useState<boolean>(
    () => typeof navigator !== 'undefined' && navigator.onLine === false
  );
  const [onlineStyleReady, setOnlineStyleReady] = useState(false);
  const [onlineTilesReady, setOnlineTilesReady] = useState(false);
  const [offlineRouteCoords, setOfflineRouteCoords] = useState<Array<[number, number]> | null>(null);
  const [offlineDestCoords, setOfflineDestCoords] = useState<[number, number] | null>(null);
  const [offlineRecenterSignal, setOfflineRecenterSignal] = useState(0);
  const [webglError, setWebglError] = useState(false);
  const [liveGpsOverride, setLiveGpsOverride] = useState<{
    lat: number;
    lng: number;
    heading: number;
  } | null>(null);
  const [startZoomSignal, setStartZoomSignal] = useState(0);

  const mapDimRef = useRef(mapDimension);
  const mapStyleRef = useRef(mapStyle);
  const visualRef = useRef(PROVIDER_VISUALS[navProvider]);

  navStartedRef.current = navStarted;
  onStopRef.current = onStopNavigation;
  onExternalDestRef.current = onExternalDestination;
  onMetricsRef.current = onRouteMetricsChange;
  mapDimRef.current = mapDimension;
  mapStyleRef.current = mapStyle;
  visualRef.current = PROVIDER_VISUALS[navProvider];

  const visual = PROVIDER_VISUALS[navProvider];
  const currentSpeedKmh = liveSpeedKmh ?? gps.speedKmh ?? 0;
  const isFreeDriving = gps.source === 'gps' || currentSpeedKmh >= 2 || Boolean(liveGpsOverride);

  const originLat =
    liveGpsOverride?.lat ??
    (gps.source === 'gps' ? gps.lat : DEFAULT_3D_IDLE_CENTER.lat || DEFAULT_ORIGIN_COORDS.lat);
  const originLng =
    liveGpsOverride?.lng ??
    (gps.source === 'gps' ? gps.lng : DEFAULT_3D_IDLE_CENTER.lng || DEFAULT_ORIGIN_COORDS.lng);
  const carHeading =
    liveGpsOverride?.heading ??
    (typeof gps.heading === 'number' && Number.isFinite(gps.heading) ? gps.heading : 0);

  useEffect(() => {
    try {
      window.localStorage.setItem(MAP_DIM_STORAGE_KEY, mapDimension);
    } catch {
      // Ignore
    }
  }, [mapDimension]);

  useEffect(() => {
    try {
      window.localStorage.setItem(MAP_STYLE_STORAGE_KEY, mapStyle);
    } catch {
      // Ignore
    }
  }, [mapStyle]);

  const toggleDomePage = () => {
    setDomePage((prev) => (prev === 'map' ? 'speed' : 'map'));
  };

  const handleSwipeStart = (e: React.PointerEvent) => {
    swipeRef.current = { active: true, startX: e.clientX, startY: e.clientY };
  };

  const handleSwipeEnd = (e: React.PointerEvent) => {
    if (!swipeRef.current.active) return;
    const dx = e.clientX - swipeRef.current.startX;
    const dy = e.clientY - swipeRef.current.startY;
    swipeRef.current.active = false;
    if (Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy) * 1.1) {
      toggleDomePage();
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    swipeRef.current = { active: true, startX: t.clientX, startY: t.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!swipeRef.current.active) return;
    const t = e.changedTouches[0];
    swipeRef.current.active = false;
    if (!t) return;
    const dx = t.clientX - swipeRef.current.startX;
    const dy = t.clientY - swipeRef.current.startY;
    if (Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy) * 1.1) {
      toggleDomePage();
    }
  };

  const handleStartNavigationClick = () => {
    followPausedRef.current = false;
    setStartZoomSignal((n) => n + 1);
    onStartDriving?.();
  };

  // Notify native Kotlin bridge when route changes
  useEffect(() => {
    const bridge = window.IgnisNativeBridge;
    if (!bridge) return;
    if (isNavigating && activeRoute) {
      bridge.onRouteChanged?.(activeRoute.label, activeRoute.distanceKm, activeRoute.etaMin);
    } else if (!isNavigating) {
      bridge.onNavigationStopped?.();
    }
  }, [isNavigating, activeRoute]);

  // Register window.IgnisGlobeBridge for Kotlin/Compose head-unit control
  useEffect(() => {
    window.IgnisGlobeBridge = {
      setDestination: (label: string, distanceKm?: number, etaMin?: number) => {
        const base = buildRouteForLocation(label, label);
        const route: ActiveRoute = {
          ...base,
          distanceKm: typeof distanceKm === 'number' ? distanceKm : base.distanceKm,
          etaMin: typeof etaMin === 'number' ? etaMin : base.etaMin,
        };
        onExternalDestRef.current?.(route);
      },
      stopNavigation: () => {
        onStopRef.current?.();
      },
      updateGps: (lat: number, lng: number, heading: number) => {
        setLiveGpsOverride({ lat, lng, heading });
      },
      pulseSpin: () => {
        const map = mapRef.current;
        if (!map) return;
        followPausedRef.current = false;
        const is3d = mapDimRef.current === '3d';
        if (navStartedRef.current) {
          map.easeTo({
            center: [originLng, originLat],
            zoom: is3d ? 18.6 : 17.6,
            pitch: is3d ? 64 : 0,
            bearing: is3d ? (carHeading || DEFAULT_3D_IDLE_BEARING) : 0,
            padding: is3d ? CHASE_CAMERA_PADDING : { top: 0, bottom: 0, left: 0, right: 0 },
            duration: 600,
          });
        } else if (routeBoundsRef.current) {
          map.fitBounds(routeBoundsRef.current, {
            padding: 36,
            pitch: is3d ? 52 : 0,
            duration: 600,
          });
        } else {
          map.easeTo({
            center: [originLng, originLat],
            zoom: is3d ? 17.6 : 16.8,
            pitch: is3d ? 62 : 0,
            bearing: is3d ? (isFreeDriving && carHeading ? carHeading : DEFAULT_3D_IDLE_BEARING) : 0,
            padding: is3d ? CHASE_CAMERA_PADDING : { top: 0, bottom: 0, left: 0, right: 0 },
            duration: 600,
          });
        }
      },
    };
    return () => {
      if (window.IgnisGlobeBridge) {
        delete window.IgnisGlobeBridge;
      }
    };
  }, [originLat, originLng, carHeading, isFreeDriving]);

  // Preload bundled Qatar 3D GeoJSON on the main thread right at mount so offline mode is instant
  useEffect(() => {
    let active = true;
    void loadQatarOfflineGeoJson().then((data) => {
      if (!active || !data) return;
      offlineGeoJsonRef.current = data;
      const map = mapRef.current;
      if (map && offlineFallbackActiveRef.current) {
        const src = map.getSource(OFFLINE_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
        if (src) {
          src.setData(data as unknown as GeoJSON.FeatureCollection);
        }
        // Refresh HTML landmark labels once loaded
        for (const m of offlineLabelMarkersRef.current) m.remove();
        offlineLabelMarkersRef.current = extractQatarLandmarks(data).map((lm) =>
          new maplibregl.Marker({
            element: buildLandmarkLabelElement(lm.name),
            anchor: 'center',
          })
            .setLngLat([lm.lng, lm.lat])
            .addTo(map)
        );
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const clearOfflineLabels = () => {
    for (const m of offlineLabelMarkersRef.current) {
      m.remove();
    }
    offlineLabelMarkersRef.current = [];
  };

  const mountOfflineLabels = (map: maplibregl.Map, data: OfflineGeoJsonCollection | null) => {
    clearOfflineLabels();
    offlineLabelMarkersRef.current = extractQatarLandmarks(data).map((lm) =>
      new maplibregl.Marker({
        element: buildLandmarkLabelElement(lm.name),
        anchor: 'center',
      })
        .setLngLat([lm.lng, lm.lat])
        .addTo(map)
    );
  };

  const activateOfflineQatar = (map: maplibregl.Map) => {
    if (offlineFallbackActiveRef.current && styleLoadedRef.current) return;
    offlineFallbackActiveRef.current = true;
    setUsingOfflineBase(true);
    setOnlineStyleReady(false);
    setOnlineTilesReady(false);
    styleLoadedRef.current = false;
    const cached = offlineGeoJsonRef.current;
    map.setStyle(
      buildOfflineQatarStyle(
        visualRef.current.routeHex,
        mapDimRef.current === '3d',
        cached ?? EMPTY_GEOJSON
      )
    );
    if (!cached) {
      void loadQatarOfflineGeoJson().then((data) => {
        if (!data || !mapRef.current) return;
        offlineGeoJsonRef.current = data;
        if (offlineFallbackActiveRef.current) {
          const src = mapRef.current.getSource(OFFLINE_SOURCE_ID) as
            | maplibregl.GeoJSONSource
            | undefined;
          if (src) {
            src.setData(data as unknown as GeoJSON.FeatureCollection);
          }
          mountOfflineLabels(mapRef.current, data);
        }
      });
    }
  };

  // Switch between online style and bundled offline Qatar 3D style automatically on connectivity loss
  useEffect(() => {
    const handleOffline = () => {
      const map = mapRef.current;
      if (!map || offlineFallbackActiveRef.current) return;
      activateOfflineQatar(map);
    };

    const handleOnline = () => {
      const map = mapRef.current;
      if (!map || !offlineFallbackActiveRef.current) return;
      // Probe actual map server reachability before tearing down the working offline map
      void canReachOnlineMap().then((reachable) => {
        if (!reachable || !mapRef.current || !offlineFallbackActiveRef.current) return;
        offlineFallbackActiveRef.current = false;
        setUsingOfflineBase(false);
        clearOfflineLabels();
        styleLoadedRef.current = false;
        mapRef.current.setStyle(
          mapStyleRef.current === 'satellite' ? SATELLITE_HYBRID_STYLE : OPENFREEMAP_DAY_STYLE
        );
      });
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Initialize MapLibre GL 3D map once inside the circular glass dome
  useEffect(() => {
    const host = mapHostRef.current;
    if (!host || mapRef.current) return;

    if (!isWebGLSupported()) {
      setWebglError(true);
      return;
    }

    const startOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    offlineFallbackActiveRef.current = startOffline;
    setUsingOfflineBase(startOffline);

    let map: maplibregl.Map;
    try {
      const is3d = mapDimRef.current === '3d';
      const initialStyle: string | StyleSpecification = startOffline
        ? buildOfflineQatarStyle(
            visualRef.current.routeHex,
            is3d,
            offlineGeoJsonRef.current ?? EMPTY_GEOJSON
          )
        : mapStyleRef.current === 'satellite'
        ? SATELLITE_HYBRID_STYLE
        : OPENFREEMAP_DAY_STYLE;

      map = new maplibregl.Map({
        container: host,
        style: initialStyle,
        center: [originLng, originLat],
        zoom: is3d ? 17.6 : 16.8,
        pitch: is3d ? 62 : 0,
        bearing: is3d ? DEFAULT_3D_IDLE_BEARING : 0,
        maxPitch: 66,
        attributionControl: false,
        antialias: false,
        pixelRatio: ts7Optimized ? 1 : Math.min(window.devicePixelRatio || 1, 1.5),
      });
    } catch {
      setWebglError(true);
      return;
    }

    const carMarker = new maplibregl.Marker({
      element: buildCarElement(carHeading, visualRef.current.routeHex, visualRef.current.glowHex),
      rotationAlignment: 'map',
      pitchAlignment: 'map',
    })
      .setLngLat([originLng, originLat])
      .addTo(map);

    map.on('dragstart', () => {
      followPausedRef.current = true;
    });

    map.on('webglcontextlost', (e) => {
      e.originalEvent?.preventDefault();
      setWebglError(true);
    });

    map.on('load', () => {
      map.resize();
    });

    map.on('idle', () => {
      if (styleLoadedRef.current && !offlineFallbackActiveRef.current) {
        try {
          if (map.isStyleLoaded() && map.areTilesLoaded()) {
            setOnlineTilesReady(true);
          }
        } catch {
          setOnlineTilesReady(true);
        }
      }
    });

    map.on('style.load', () => {
      styleLoadedRef.current = true;
      if (!offlineFallbackActiveRef.current && mapStyleRef.current === 'day') {
        clearOfflineLabels();
        tintDayCockpitStyle(map);
        apply3DBuildingsLayer(map, mapDimRef.current === '3d', visualRef.current.routeHex);
        setOnlineStyleReady(true);
      } else if (offlineFallbackActiveRef.current) {
        setOnlineStyleReady(false);
        setOnlineTilesReady(false);
        const src = map.getSource(OFFLINE_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
        if (src && offlineGeoJsonRef.current) {
          src.setData(offlineGeoJsonRef.current as unknown as GeoJSON.FeatureCollection);
        }
        apply3DBuildingsLayer(map, mapDimRef.current === '3d', visualRef.current.routeHex);
        mountOfflineLabels(map, offlineGeoJsonRef.current);
      } else {
        clearOfflineLabels();
        setOnlineStyleReady(true);
      }
      syncRouteLayers(
        map,
        routeCoordsRef.current,
        visualRef.current.routeHex,
        visualRef.current.glowHex
      );
      window.requestAnimationFrame(() => map.resize());
    });

    // If online style fails (e.g. Wi-Fi connected with NO internet), swap immediately to offline Qatar 3D
    const offlineGuard = window.setTimeout(() => {
      if (!styleLoadedRef.current && !offlineFallbackActiveRef.current && mapRef.current) {
        activateOfflineQatar(mapRef.current);
      }
    }, 2600);

    map.on('error', () => {
      if (!styleLoadedRef.current && !offlineFallbackActiveRef.current && mapRef.current) {
        activateOfflineQatar(mapRef.current);
      }
    });

    mapRef.current = map;
    carMarkerRef.current = carMarker;

    const ro = new ResizeObserver(() => {
      map.resize();
    });
    ro.observe(host);

    const settleTimer = window.setTimeout(() => {
      map.resize();
    }, 150);

    return () => {
      window.clearTimeout(offlineGuard);
      window.clearTimeout(settleTimer);
      ro.disconnect();
      styleLoadedRef.current = false;
      clearOfflineLabels();
      carMarker.remove();
      destMarkerRef.current?.remove();
      destMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
      carMarkerRef.current = null;
      routeBoundsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Resize map smoothly when flipping back from speedometer to map
  useEffect(() => {
    if (domePage === 'map' && mapRef.current) {
      window.requestAnimationFrame(() => {
        mapRef.current?.resize();
      });
    }
  }, [domePage]);

  // Switch between Bright 3D Vector (or bundled offline Qatar 3D) and Esri Satellite Hybrid
  const prevStyleRef = useRef(mapStyle);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || prevStyleRef.current === mapStyle) return;
    prevStyleRef.current = mapStyle;
    styleLoadedRef.current = false;
    setOnlineStyleReady(false);
    setOnlineTilesReady(false);
    if (mapStyle === 'day' && offlineFallbackActiveRef.current) {
      map.setStyle(
        buildOfflineQatarStyle(
          visualRef.current.routeHex,
          mapDimRef.current === '3d',
          offlineGeoJsonRef.current ?? EMPTY_GEOJSON
        )
      );
      return;
    }
    if (mapStyle === 'satellite' && (offlineFallbackActiveRef.current || (typeof navigator !== 'undefined' && navigator.onLine === false))) {
      offlineFallbackActiveRef.current = true;
      setUsingOfflineBase(true);
      map.setStyle(
        buildOfflineQatarStyle(
          visualRef.current.routeHex,
          mapDimRef.current === '3d',
          offlineGeoJsonRef.current ?? EMPTY_GEOJSON
        )
      );
      return;
    }
    offlineFallbackActiveRef.current = false;
    setUsingOfflineBase(false);
    clearOfflineLabels();
    map.setStyle(
      mapStyle === 'satellite' ? SATELLITE_HYBRID_STYLE : OPENFREEMAP_DAY_STYLE
    );
  }, [mapStyle]);

  // Smoothly toggle 3D tilted camera + extruded buildings vs flat 2D view
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const is3d = mapDimension === '3d';

    if (styleLoadedRef.current && (mapStyle === 'day' || offlineFallbackActiveRef.current)) {
      apply3DBuildingsLayer(map, is3d, visual.routeHex);
    }

    map.easeTo({
      pitch: is3d ? (navStarted ? 64 : 62) : 0,
      bearing: is3d ? (isFreeDriving && carHeading ? carHeading : DEFAULT_3D_IDLE_BEARING) : 0,
      zoom: navStarted ? (is3d ? 18.6 : 17.6) : is3d ? 17.6 : 16.8,
      padding: is3d ? CHASE_CAMERA_PADDING : { top: 0, bottom: 0, left: 0, right: 0 },
      duration: 650,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapDimension]);

  // Update live GPS vehicle marker position & heading
  useEffect(() => {
    const marker = carMarkerRef.current;
    if (!marker) return;
    marker.setLngLat([originLng, originLat]);
    const el = marker.getElement();
    const inner = el.firstElementChild as HTMLElement | null;
    if (inner) {
      inner.style.transform = `rotate(${Math.round(carHeading)}deg)`;
      inner.style.filter = `drop-shadow(0 0 9px ${visual.glowHex})`;
    }
  }, [originLat, originLng, carHeading, visual.routeHex, visual.glowHex]);

  // Update route & building colors smoothly on provider change
  useEffect(() => {
    const map = mapRef.current;
    if (map && styleLoadedRef.current) {
      syncRouteLayers(map, routeCoordsRef.current, visual.routeHex, visual.glowHex);
      const bLayer = map.getLayer(BUILDINGS_LAYER_ID)
        ? BUILDINGS_LAYER_ID
        : map.getLayer(OFFLINE_BUILDINGS_LAYER_ID)
        ? OFFLINE_BUILDINGS_LAYER_ID
        : null;
      if (bLayer) {
        map.setPaintProperty(bLayer, 'fill-extrusion-color', [
          'interpolate',
          ['linear'],
          ['coalesce', ['get', bLayer === OFFLINE_BUILDINGS_LAYER_ID ? 'h' : 'render_height'], 14],
          0,
          '#e7ecf2',
          30,
          '#d2dce8',
          85,
          '#b7c9dd',
          180,
          visual.routeHex,
        ]);
      }
    }
    if (destMarkerRef.current && map) {
      const lngLat = destMarkerRef.current.getLngLat();
      destMarkerRef.current.remove();
      destMarkerRef.current = new maplibregl.Marker({
        element: buildDestElement(visual.routeHex, visual.glowHex),
        anchor: 'bottom',
      })
        .setLngLat(lngLat)
        .addTo(map);
    }
  }, [visual.routeHex, visual.glowHex, mapStyle]);

  // Zoom straight into heading-up chase view when Start Navigation is tapped
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !navStarted) return;
    followPausedRef.current = false;
    const is3d = mapDimRef.current === '3d';
    map.easeTo({
      center: [originLng, originLat],
      zoom: is3d ? 18.6 : 17.6,
      pitch: is3d ? 64 : 0,
      bearing: is3d ? (carHeading || DEFAULT_3D_IDLE_BEARING) : 0,
      padding: is3d ? CHASE_CAMERA_PADDING : { top: 0, bottom: 0, left: 0, right: 0 },
      duration: 700,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navStarted, startZoomSignal]);

  // Free-drive 3D chase camera: tracks car & rotates heading-up automatically even WITHOUT a destination
  useEffect(() => {
    const map = mapRef.current;
    if (!map || followPausedRef.current) return;
    if (!navStarted && !isFreeDriving) return;
    const is3d = mapDimRef.current === '3d';
    map.easeTo({
      center: [originLng, originLat],
      zoom: navStarted ? (is3d ? 18.6 : 17.6) : is3d ? 17.6 : 16.8,
      bearing: is3d ? (carHeading || DEFAULT_3D_IDLE_BEARING) : 0,
      pitch: is3d ? (navStarted ? 64 : 62) : 0,
      padding: is3d ? CHASE_CAMERA_PADDING : { top: 0, bottom: 0, left: 0, right: 0 },
      duration: 500,
    });
  }, [navStarted, isFreeDriving, originLat, originLng, carHeading]);

  // Fetch and draw real road-following driving route using OSRM + Nominatim
  const destLabel = activeRoute?.label || '';
  const destQuery = activeRoute?.query || '';
  const destLatProp = typeof activeRoute?.destLat === 'number' ? activeRoute.destLat : undefined;
  const destLngProp = typeof activeRoute?.destLng === 'number' ? activeRoute.destLng : undefined;
  const qOriginLat = Number(originLat.toFixed(3));
  const qOriginLng = Number(originLng.toFixed(3));

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const clearRoute = () => {
      routeCoordsRef.current = null;
      routeBoundsRef.current = null;
      setOfflineRouteCoords(null);
      setOfflineDestCoords(null);
      destMarkerRef.current?.remove();
      destMarkerRef.current = null;
      if (styleLoadedRef.current) {
        syncRouteLayers(map, null, visualRef.current.routeHex, visualRef.current.glowHex);
      }
    };

    if (!isNavigating || !destLabel) {
      clearRoute();
      return;
    }

    const controller = new AbortController();

    const routeInput: ActiveRoute = {
      label: destLabel,
      query: destQuery || destLabel,
      distanceKm: activeRoute?.distanceKm || 0,
      etaMin: activeRoute?.etaMin || 0,
      waypoints: activeRoute?.waypoints || [],
      steps: activeRoute?.steps || [],
      accentHex: visual.routeHex,
      destLat: destLatProp,
      destLng: destLngProp,
    };

    void fetchRealDrivingGeometry(qOriginLat, qOriginLng, routeInput, controller.signal).then(
      (real) => {
        if (controller.signal.aborted || !mapRef.current) return;
        clearRoute();

        if (!real || real.latLngPoints.length < 2) {
          if (typeof destLatProp === 'number' && typeof destLngProp === 'number') {
            setOfflineDestCoords([destLngProp, destLatProp]);
            destMarkerRef.current = new maplibregl.Marker({
              element: buildDestElement(visualRef.current.routeHex, visualRef.current.glowHex),
              anchor: 'bottom',
            })
              .setLngLat([destLngProp, destLatProp])
              .addTo(map);
          }
          return;
        }

        const lngLatCoords: Array<[number, number]> = real.latLngPoints.map(([lat, lng]) => [
          lng,
          lat,
        ]);
        routeCoordsRef.current = lngLatCoords;
        setOfflineRouteCoords(lngLatCoords);
        setOfflineDestCoords([real.destLng, real.destLat]);

        if (styleLoadedRef.current) {
          syncRouteLayers(
            map,
            lngLatCoords,
            visualRef.current.routeHex,
            visualRef.current.glowHex
          );
        }

        destMarkerRef.current = new maplibregl.Marker({
          element: buildDestElement(visualRef.current.routeHex, visualRef.current.glowHex),
          anchor: 'bottom',
        })
          .setLngLat([real.destLng, real.destLat])
          .addTo(map);

        const bounds = new maplibregl.LngLatBounds();
        bounds.extend([originLng, originLat]);
        for (const coord of lngLatCoords) {
          bounds.extend(coord);
        }
        routeBoundsRef.current = bounds;

        if (!navStartedRef.current) {
          map.fitBounds(bounds, {
            padding: 36,
            pitch: mapDimRef.current === '3d' ? 46 : 0,
            duration: 700,
          });
        }

        onMetricsRef.current?.(destLabel, real.distanceKm, real.etaMin, real.destLat, real.destLng);
      }
    );

    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNavigating, destLabel, destQuery, destLatProp, destLngProp, qOriginLat, qOriginLng]);

  const handleRecenter = () => {
    setOfflineRecenterSignal((n) => n + 1);
    const map = mapRef.current;
    if (!map) return;
    followPausedRef.current = false;
    const is3d = mapDimension === '3d';
    if (navStarted) {
      map.easeTo({
        center: [originLng, originLat],
        zoom: is3d ? 18.6 : 17.6,
        pitch: is3d ? 64 : 0,
        bearing: is3d ? (carHeading || DEFAULT_3D_IDLE_BEARING) : 0,
        padding: is3d ? CHASE_CAMERA_PADDING : { top: 0, bottom: 0, left: 0, right: 0 },
        duration: 600,
      });
    } else if (isNavigating && routeBoundsRef.current) {
      map.fitBounds(routeBoundsRef.current, {
        padding: 36,
        pitch: is3d ? 52 : 0,
        duration: 600,
      });
    } else {
      map.easeTo({
        center: [originLng, originLat],
        zoom: is3d ? 17.6 : 16.8,
        pitch: is3d ? 62 : 0,
        bearing: is3d ? (isFreeDriving && carHeading ? carHeading : DEFAULT_3D_IDLE_BEARING) : 0,
        padding: is3d ? CHASE_CAMERA_PADDING : { top: 0, bottom: 0, left: 0, right: 0 },
        duration: 600,
      });
    }
  };

  const domeDiameterClass = embedded
    ? 'w-[284px] h-[284px] sm:w-[298px] sm:h-[298px] lg:w-[304px] lg:h-[304px] xl:w-[316px] xl:h-[316px] max-w-full max-h-full aspect-square'
    : compact
    ? 'w-[260px] h-[260px]'
    : 'w-[300px] h-[300px] xl:w-[356px] xl:h-[356px]';

  const rimColor = domePage === 'speed' && embedded ? '#ff8e2b' : visual.rimHex;

  const glassDomeMap = (
    <div className={`relative ${domeDiameterClass} flex items-center justify-center shrink-0`}>
      {/* Ambient under-glow beneath the metallic hardware dome base */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-2 left-1/2 -translate-x-1/2 w-[78%] h-[22px] rounded-full transition-colors duration-300"
        style={{
          background: `radial-gradient(ellipse at center, ${rimColor}55 0%, rgba(0,0,0,0.65) 58%, transparent 80%)`,
        }}
      />

      {/* Outer machined titanium & carbon segmented bezel ring */}
      <div
        className="relative w-full h-full rounded-full p-[10px] sm:p-[12px] flex items-center justify-center"
        style={{
          background:
            'conic-gradient(from 210deg, #3c434d 0deg, #1b1f26 42deg, #4b5461 88deg, #14181e 145deg, #2d343e 210deg, #101318 275deg, #454e5a 325deg, #3c434d 360deg)',
          boxShadow: `inset 0 2px 3px rgba(255,255,255,0.28), inset 0 -4px 10px rgba(0,0,0,0.88), 0 18px 42px rgba(0,0,0,0.72), 0 0 18px ${rimColor}28`,
          border: '1px solid rgba(255,255,255,0.16)',
        }}
      >
        {/* Subtle machined tick notches along the titanium ring */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-[3px] rounded-full opacity-35"
          style={{
            background:
              'repeating-conic-gradient(from 0deg, rgba(255,255,255,0.38) 0deg 1.2deg, transparent 1.2deg 15deg)',
            maskImage: 'radial-gradient(circle, transparent 64%, #000 66%, #000 98%, transparent 100%)',
            WebkitMaskImage:
              'radial-gradient(circle, transparent 64%, #000 66%, #000 98%, transparent 100%)',
          }}
        />

        {/* Illuminated LED compass / fiery rim inside bezel */}
        <div
          className="relative isolate w-full h-full rounded-full overflow-hidden bg-[#f4f6f9] transition-shadow duration-300"
          style={{
            boxShadow: `0 0 0 2px ${rimColor}cc, 0 0 14px ${rimColor}55, inset 0 0 14px rgba(15,23,42,0.16)`,
          }}
        >
          {/* Live 3D Navigation Map (guaranteed Qatar 3D Canvas offline + MapLibre GL online) */}
          <div
            className={`absolute inset-0 transition-opacity duration-200 ${
              domePage === 'speed' && embedded ? 'opacity-0 pointer-events-none' : 'opacity-100'
            }`}
          >
            {/* Guaranteed zero-network, zero-worker Qatar 3D map canvas: stays visible
                offline, while online tiles finish loading, or if WebGL fails — NEVER blank white! */}
            {(usingOfflineBase || webglError || !onlineTilesReady) && (
              <div className="absolute inset-0 z-[10] bg-[#e6edf4]">
                <OfflineQatarCanvas
                  centerLat={originLat}
                  centerLng={originLng}
                  headingDeg={carHeading}
                  is3d={mapDimension === '3d'}
                  isFreeDriving={isFreeDriving || navStarted}
                  accentHex={visual.routeHex}
                  routeCoords={offlineRouteCoords}
                  destCoords={offlineDestCoords}
                  recenterSignal={offlineRecenterSignal}
                  reducedFx={ts7Optimized}
                />
              </div>
            )}

            {/* Online MapLibre GL 3D vector / Satellite map (crossfades cleanly ONLY once tiles are painted) */}
            {!webglError && (
              <div
                ref={mapHostRef}
                className={`relative w-full h-full z-0 bg-[#e6edf4] transition-opacity duration-300 ${
                  !usingOfflineBase && onlineStyleReady && onlineTilesReady
                    ? 'opacity-100'
                    : 'opacity-0 pointer-events-none'
                }`}
                aria-label={`Interactive ${mapDimension.toUpperCase()} ${mapStyle} navigation map`}
              />
            )}

            {/* Subtle morning sky horizon mist near top of online 3D dome */}
            {mapDimension === '3d' && !webglError && !usingOfflineBase && onlineTilesReady && mapStyle === 'day' && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[28%] z-[420]"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(214, 234, 255, 0.7) 0%, rgba(235, 245, 255, 0.22) 58%, transparent 100%)',
                }}
              />
            )}
          </div>

          {/* Swiped Page 2: Exact Same Fiery Speedometer as SPORT button */}
          {embedded && domePage === 'speed' && (
            <div
              onPointerDown={handleSwipeStart}
              onPointerUp={handleSwipeEnd}
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              className="absolute inset-0 z-[430] bg-black cursor-grab active:cursor-grabbing"
              aria-label="Fiery speedometer inside globe"
            >
              <FieryGaugeCanvas
                compact
                speedKmh={currentSpeedKmh}
                unit={unit}
                reducedFx={ts7Optimized}
              />
            </div>
          )}

          {/* Subtle bright optical glass dome specular shell */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full z-[450]"
            style={{
              background:
                domePage === 'speed' && embedded
                  ? 'radial-gradient(ellipse 68% 42% at 36% 14%, rgba(255,255,255,0.2) 0%, transparent 72%), radial-gradient(circle at 50% 50%, transparent 60%, rgba(6, 18, 30, 0.34) 86%, rgba(255, 142, 43, 0.22) 100%)'
                  : 'radial-gradient(ellipse 70% 42% at 36% 14%, rgba(255,255,255,0.38) 0%, rgba(255,255,255,0.06) 46%, transparent 72%), radial-gradient(circle at 50% 50%, transparent 68%, rgba(15, 23, 42, 0.12) 90%, rgba(56, 189, 248, 0.22) 100%)',
              boxShadow:
                domePage === 'speed' && embedded
                  ? 'inset 0 6px 18px rgba(255,255,255,0.18), inset 0 -16px 32px rgba(2,10,20,0.46), inset 0 0 0 1px rgba(255,190,130,0.3)'
                  : 'inset 0 4px 12px rgba(255,255,255,0.45), inset 0 -10px 20px rgba(15,23,42,0.12), inset 0 0 0 1px rgba(255,255,255,0.55)',
            }}
          />
        </div>
      </div>

      {/* Subtle bottom rim accent glint */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 w-[48%] h-[3px] rounded-full transition-colors duration-300"
        style={{
          background: `linear-gradient(90deg, transparent, ${rimColor}, transparent)`,
          opacity: 0.72,
        }}
      />
    </div>
  );

  if (embedded) {
    return (
      <div className="dash-glass-panel relative isolate w-full h-[404px] lg:h-full lg:min-h-[324px] rounded-[26px] overflow-hidden flex flex-col select-none">
        {/* Top subtle navigation/speedometer swipeable header */}
        <div
          onPointerDown={handleSwipeStart}
          onPointerUp={handleSwipeEnd}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="flex items-center justify-between gap-2 px-3.5 pt-2 pb-0.5 shrink-0 z-10"
        >
          <button
            type="button"
            onClick={domePage === 'map' ? onExpandNav : toggleDomePage}
            className="flex items-center gap-3 min-w-0 text-left cursor-pointer group"
          >
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                domePage === 'speed' ? 'bg-[#ff8e2b]/20' : 'bg-white/[0.08]'
              }`}
            >
              {domePage === 'speed' ? (
                <Flame className="w-[17px] h-[17px] text-[#ff9d42]" />
              ) : (
                <Compass className="w-[17px] h-[17px] text-[#5ce0ff]" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[11px] text-white/45 leading-tight truncate">
                {domePage === 'speed'
                  ? 'Live Fiery Meter · Swipe for Map'
                  : isNavigating && activeRoute
                  ? `${activeRoute.distanceKm} km · ${activeRoute.etaMin} min · Open Map`
                  : usingOfflineBase
                  ? 'Qatar Offline 3D · Free Drive'
                  : `${mapDimension.toUpperCase()} Free Drive · Swipe for Speed`}
              </div>
              <div className="text-[14px] font-medium text-[#f0f2f5] truncate group-hover:text-white transition-colors leading-snug">
                {domePage === 'speed'
                  ? 'Sport Speedometer'
                  : isNavigating && activeRoute
                  ? activeRoute.label
                  : activeRouteLabel || 'Live Navigation'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onLaunchExternalNav(navProvider)}
            title={`Open ${visual.label}`}
            aria-label={`Open ${visual.label}`}
            className="min-h-[32px] min-w-[32px] rounded-full hover:bg-white/[0.09] text-white/45 hover:text-white/90 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Circular titanium glass dome (swipes between 3D Map and Fiery Speedometer) */}
        <div className="relative flex-1 min-h-0 w-full flex items-center justify-center px-1.5 py-0.5 overflow-hidden">
          {glassDomeMap}
        </div>

        {/* Footer strip with dim Left/Right Arrows + Swipe Dots + Search + 3D/2D + Layers + Recenter */}
        <div
          onPointerDown={handleSwipeStart}
          onPointerUp={handleSwipeEnd}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-t border-white/[0.06] shrink-0"
        >
          <div className="flex items-center gap-1 min-w-0">
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={toggleDomePage}
                title="Previous globe view"
                aria-label="Previous globe view"
                className="min-w-[24px] min-h-[28px] flex items-center justify-center rounded-full text-white/18 hover:text-white/55 active:text-white/85 transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setDomePage('map')}
                aria-label="Show 3D Map inside globe"
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  domePage === 'map' ? 'w-3.5 bg-[#5ce0ff]' : 'w-1.5 bg-white/25 hover:bg-white/45'
                }`}
              />
              <button
                type="button"
                onClick={() => setDomePage('speed')}
                aria-label="Show Fiery Speedometer inside globe"
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  domePage === 'speed' ? 'w-3.5 bg-[#ff8e2b]' : 'w-1.5 bg-white/25 hover:bg-white/45'
                }`}
              />

              <button
                type="button"
                onClick={toggleDomePage}
                title="Next globe view"
                aria-label="Next globe view"
                className="min-w-[24px] min-h-[28px] flex items-center justify-center rounded-full text-white/18 hover:text-white/55 active:text-white/85 transition-colors cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {domePage === 'map' ? (
              <button
                type="button"
                onClick={onExpandNav}
                title="Search destination"
                aria-label="Search destination"
                className="flex items-center gap-1.5 min-w-0 px-2 py-1 rounded-full hover:bg-white/[0.08] text-left text-xs text-white/75 hover:text-white transition-colors cursor-pointer"
              >
                <Search className="w-3 h-3 text-white/55 shrink-0" />
                <span className="truncate font-medium">
                  {isNavigating && activeRoute ? activeRoute.label : 'Search'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setDomePage('map')}
                className="px-1.5 text-xs font-medium text-[#ffbe76] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                Map
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {domePage === 'map' && isNavigating && activeRoute && !navStarted && (
              <button
                type="button"
                onClick={handleStartNavigationClick}
                style={{ backgroundColor: visual.buttonBg }}
                className="min-h-[28px] px-3 rounded-full hover:brightness-110 active:scale-[0.97] text-[#05080d] text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-all whitespace-nowrap"
              >
                <Navigation className="w-2.5 h-2.5 fill-current" />
                <span>Start</span>
              </button>
            )}

            {domePage === 'map' && isNavigating && navStarted && onStopNavigation && (
              <button
                type="button"
                onClick={onStopNavigation}
                className="min-h-[28px] px-2.5 rounded-full bg-[#e2a458] hover:bg-[#ebb169] text-[#05080d] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Square className="w-2.5 h-2.5 fill-current" />
                <span>Stop</span>
              </button>
            )}

            {domePage === 'map' ? (
              <>
                <button
                  type="button"
                  onClick={() => setMapDimension((d) => (d === '3d' ? '2d' : '3d'))}
                  title={mapDimension === '3d' ? 'Switch to flat 2D map' : 'Switch to tilted 3D map'}
                  aria-label={mapDimension === '3d' ? 'Switch to 2D map' : 'Switch to 3D map'}
                  className={`min-h-[28px] px-2 rounded-full text-[10px] font-bold tracking-wide transition-colors cursor-pointer ${
                    mapDimension === '3d'
                      ? 'bg-[#52d6ff]/20 text-[#7be0ff]'
                      : 'text-white/55 hover:text-white hover:bg-white/[0.09]'
                  }`}
                >
                  {mapDimension.toUpperCase()}
                </button>

                <button
                  type="button"
                  onClick={() => setMapStyle((s) => (s === 'day' ? 'satellite' : 'day'))}
                  title={mapStyle === 'day' ? 'Switch to satellite imagery' : 'Switch to bright morning 3D map'}
                  aria-label="Toggle day 3D or satellite map"
                  className="min-h-[28px] min-w-[28px] rounded-full hover:bg-white/[0.09] text-white/55 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={handleRecenter}
                  title="Recenter map"
                  aria-label="Recenter map"
                  className="min-h-[28px] min-w-[28px] rounded-full hover:bg-white/[0.09] text-white/55 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <LocateFixed className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={toggleDomePage}
                className="min-h-[28px] px-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-white/80 text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Compass className="w-3 h-3 text-[#5ce0ff]" />
                <span>Map</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center select-none w-full gap-3.5">
      {glassDomeMap}

      {/* Machined dark metallic plinth bar */}
      <div
        className={`snow-globe-plinth relative rounded-[22px] border border-white/10 px-4 pt-3 pb-2.5 text-center ${
          compact ? 'w-[268px]' : 'w-[320px] xl:w-[372px]'
        }`}
      >
        <div className="flex items-center justify-center gap-1.5 text-[11px] font-mono tabular-nums text-white/75">
          <Compass className="w-3.5 h-3.5 text-[#5ce0ff] shrink-0" />
          <span className="truncate">
            {isNavigating && activeRoute
              ? `${activeRoute.label} · ${activeRoute.distanceKm} km · ${activeRoute.etaMin} min`
              : usingOfflineBase
              ? 'Qatar Offline 3D · Free Drive Ready'
              : activeRouteLabel || `${mapDimension.toUpperCase()} Cockpit Map · Free Drive`}
          </span>
        </div>

        <div className="mt-2.5 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setMapDimension((d) => (d === '3d' ? '2d' : '3d'))}
            className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap cursor-pointer ${
              mapDimension === '3d'
                ? 'bg-[#52d6ff]/20 text-[#7be0ff]'
                : 'bg-white/[0.08] hover:bg-white/[0.14] text-[#f4f7fb]'
            }`}
          >
            <Box className="w-3.5 h-3.5 shrink-0" />
            <span>{mapDimension.toUpperCase()}</span>
          </button>

          <button
            type="button"
            onClick={() => setMapStyle((s) => (s === 'day' ? 'satellite' : 'day'))}
            className="min-h-[40px] px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] active:scale-[0.98] text-xs font-medium text-[#f4f7fb] flex items-center justify-center gap-1.5 transition-all whitespace-nowrap cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>{mapStyle === 'day' ? 'Satellite' : 'Day 3D'}</span>
          </button>

          {isNavigating && activeRoute && !navStarted ? (
            <button
              type="button"
              onClick={handleStartNavigationClick}
              style={{ backgroundColor: visual.buttonBg }}
              className="flex-1 min-h-[40px] px-3 rounded-xl hover:brightness-110 active:scale-[0.98] text-xs font-semibold text-[#04080e] flex items-center justify-center gap-1.5 transition-all whitespace-nowrap cursor-pointer"
            >
              <Navigation className="w-3.5 h-3.5 fill-current shrink-0" />
              <span>Start</span>
            </button>
          ) : isNavigating && navStarted && onStopNavigation ? (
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
              style={{ backgroundColor: visual.buttonBg }}
              className="flex-1 min-h-[40px] px-3 rounded-xl hover:brightness-110 active:scale-[0.98] text-xs font-semibold text-[#04080e] flex items-center justify-center gap-1.5 transition-all whitespace-nowrap cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>{visual.label}</span>
            </button>
          )}
        </div>

        <div className="mt-1.5 text-[9px] text-white/30 tracking-wide">
          {usingOfflineBase
            ? 'Offline 3D Qatar © OpenStreetMap contributors'
            : 'Map © OpenFreeMap / OSM · Offline Qatar Bundled'}
        </div>
      </div>
    </div>
  );
};
