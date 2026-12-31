import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Compass,
  ExternalLink,
  Layers,
  LocateFixed,
  Maximize2,
  Navigation,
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

// Global TypeScript contract for bidirectional Kotlin <-> WebView JavaScript bridge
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
};

function createCarIcon(heading: number, routeHex: string, glowHex: string): L.DivIcon {
  return L.divIcon({
    className: 'ignis-car-marker',
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    html: `<div style="width:36px;height:36px;display:flex;align-items:center;justify-content:center;transform:rotate(${Math.round(
      heading
    )}deg);filter:drop-shadow(0 0 8px ${glowHex});transition:transform 250ms ease;">
      <svg viewBox="0 0 36 36" width="34" height="34" xmlns="http://www.w3.org/2000/svg">
        <circle cx="18" cy="18" r="14" fill="rgba(12,24,38,0.84)" stroke="${routeHex}" stroke-width="2.4" />
        <path d="M18 7 L25 25 L18 21 L11 25 Z" fill="#e8fbff" stroke="${routeHex}" stroke-width="1.2" stroke-linejoin="round" />
      </svg>
    </div>`,
  });
}

function createDestinationIcon(routeHex: string, glowHex: string): L.DivIcon {
  return L.divIcon({
    className: 'ignis-dest-marker',
    iconSize: [28, 38],
    iconAnchor: [14, 36],
    html: `<div style="width:28px;height:38px;display:flex;align-items:flex-end;justify-content:center;filter:drop-shadow(0 4px 10px ${glowHex});">
      <svg viewBox="0 0 32 40" width="28" height="36" xmlns="http://www.w3.org/2000/svg">
        <path d="M16 2 C8.8 2 3 7.7 3 14.8 C3 24.4 16 38 16 38 C16 38 29 24.4 29 14.8 C29 7.7 23.2 2 16 2 Z" fill="${routeHex}" stroke="#e8fbff" stroke-width="2" />
        <circle cx="16" cy="14.5" r="5" fill="#061420" />
      </svg>
    </div>`,
  });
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
}) => {
  const mapHostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileGroupRef = useRef<L.LayerGroup | null>(null);
  const carMarkerRef = useRef<L.Marker | null>(null);
  const destMarkerRef = useRef<L.Marker | null>(null);
  const routeHaloRef = useRef<L.Polyline | null>(null);
  const routeCoreRef = useRef<L.Polyline | null>(null);
  const routeBoundsRef = useRef<L.LatLngBounds | null>(null);
  const followPausedRef = useRef(false);
  const navStartedRef = useRef(navStarted);
  const onStopRef = useRef(onStopNavigation);
  const onExternalDestRef = useRef(onExternalDestination);
  const onMetricsRef = useRef(onRouteMetricsChange);

  const [mapMode, setMapMode] = useState<'satellite' | 'street'>('satellite');
  const [routeStatus, setRouteStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [liveGpsOverride, setLiveGpsOverride] = useState<{
    lat: number;
    lng: number;
    heading: number;
  } | null>(null);
  const [startZoomSignal, setStartZoomSignal] = useState(0);

  navStartedRef.current = navStarted;
  onStopRef.current = onStopNavigation;
  onExternalDestRef.current = onExternalDestination;
  onMetricsRef.current = onRouteMetricsChange;

  const visual = PROVIDER_VISUALS[navProvider];

  const originLat =
    liveGpsOverride?.lat ??
    (gps.source === 'gps' ? gps.lat : DEFAULT_ORIGIN_COORDS.lat);
  const originLng =
    liveGpsOverride?.lng ??
    (gps.source === 'gps' ? gps.lng : DEFAULT_ORIGIN_COORDS.lng);
  const carHeading =
    liveGpsOverride?.heading ??
    (typeof gps.heading === 'number' && Number.isFinite(gps.heading) ? gps.heading : 0);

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
        if (navStartedRef.current) {
          map.setView([originLat, originLng], 17, { animate: true });
        } else if (routeBoundsRef.current) {
          map.fitBounds(routeBoundsRef.current, { padding: [30, 30], animate: true });
        } else {
          map.setView([originLat, originLng], 13, { animate: true });
        }
      },
    };
    return () => {
      if (window.IgnisGlobeBridge) {
        delete window.IgnisGlobeBridge;
      }
    };
  }, [originLat, originLng]);

  // Initialize Leaflet map once inside the circular glass dome
  useEffect(() => {
    const host = mapHostRef.current;
    if (!host || mapRef.current) return;

    const map = L.map(host, {
      center: [originLat, originLng],
      zoom: 13,
      zoomControl: false,
      attributionControl: false,
      preferCanvas: true,
      worldCopyJump: true,
    });

    const tileGroup = L.layerGroup().addTo(map);
    const carMarker = L.marker([originLat, originLng], {
      icon: createCarIcon(carHeading, visual.routeHex, visual.glowHex),
      zIndexOffset: 500,
    }).addTo(map);

    map.on('dragstart', () => {
      followPausedRef.current = true;
    });

    mapRef.current = map;
    tileGroupRef.current = tileGroup;
    carMarkerRef.current = carMarker;

    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    ro.observe(host);

    // Ensure accurate size after initial flex layout settles
    const settleTimer = window.setTimeout(() => {
      map.invalidateSize({ animate: false });
    }, 120);

    return () => {
      window.clearTimeout(settleTimer);
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      tileGroupRef.current = null;
      carMarkerRef.current = null;
      destMarkerRef.current = null;
      routeHaloRef.current = null;
      routeCoreRef.current = null;
      routeBoundsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch between free Esri Satellite Hybrid (imagery + roads + labels) and OpenStreetMap street view
  useEffect(() => {
    const group = tileGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (mapMode === 'satellite') {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 19 }
      ).addTo(group);
      // Roads + place names overlay matching a real satellite navigation hybrid map
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 19, opacity: 0.78 }
      ).addTo(group);
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 19, opacity: 0.9 }
      ).addTo(group);
    } else {
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        subdomains: ['a', 'b', 'c'],
      }).addTo(group);
    }
  }, [mapMode]);

  // Update live GPS vehicle marker position, heading & provider color accent
  useEffect(() => {
    const marker = carMarkerRef.current;
    if (!marker) return;
    marker.setLatLng([originLat, originLng]);
    marker.setIcon(createCarIcon(carHeading, visual.routeHex, visual.glowHex));
  }, [originLat, originLng, carHeading, visual.routeHex, visual.glowHex]);

  // Zoom straight in to car location when Start Navigation is tapped
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !navStarted) return;
    followPausedRef.current = false;
    map.setView([originLat, originLng], 17, { animate: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navStarted, startZoomSignal]);

  // Follow live GPS position while navigation is actively started (unless user dragged away)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !navStarted || followPausedRef.current) return;
    map.panTo([originLat, originLng], { animate: true, duration: 0.5 });
  }, [navStarted, originLat, originLng]);

  // Update existing route & destination colors smoothly if user changes nav provider theme
  useEffect(() => {
    if (routeHaloRef.current) {
      routeHaloRef.current.setStyle({ color: visual.glowHex });
    }
    if (routeCoreRef.current) {
      routeCoreRef.current.setStyle({ color: visual.routeHex });
    }
    if (destMarkerRef.current) {
      destMarkerRef.current.setIcon(createDestinationIcon(visual.routeHex, visual.glowHex));
    }
  }, [visual.routeHex, visual.glowHex]);

  // Fetch and draw real road-following driving route using free open-source OSRM + Nominatim
  const destLabel = activeRoute?.label || '';
  const destQuery = activeRoute?.query || '';
  const destLatProp = typeof activeRoute?.destLat === 'number' ? activeRoute.destLat : undefined;
  const destLngProp = typeof activeRoute?.destLng === 'number' ? activeRoute.destLng : undefined;
  const qOriginLat = Number(originLat.toFixed(3));
  const qOriginLng = Number(originLng.toFixed(3));

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const clearRouteLayers = () => {
      if (routeHaloRef.current) {
        routeHaloRef.current.remove();
        routeHaloRef.current = null;
      }
      if (routeCoreRef.current) {
        routeCoreRef.current.remove();
        routeCoreRef.current = null;
      }
      if (destMarkerRef.current) {
        destMarkerRef.current.remove();
        destMarkerRef.current = null;
      }
      routeBoundsRef.current = null;
    };

    if (!isNavigating || !destLabel) {
      clearRouteLayers();
      setRouteStatus('idle');
      return;
    }

    const controller = new AbortController();
    setRouteStatus('loading');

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
        clearRouteLayers();

        if (!real || real.latLngPoints.length < 2) {
          if (typeof destLatProp === 'number' && typeof destLngProp === 'number') {
            destMarkerRef.current = L.marker([destLatProp, destLngProp], {
              icon: createDestinationIcon(visual.routeHex, visual.glowHex),
              zIndexOffset: 400,
            }).addTo(map);
          }
          setRouteStatus('error');
          return;
        }

        const halo = L.polyline(real.latLngPoints, {
          color: visual.glowHex,
          weight: 10,
          opacity: 0.36,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(map);
        const core = L.polyline(real.latLngPoints, {
          color: visual.routeHex,
          weight: 4.5,
          opacity: 0.96,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(map);

        routeHaloRef.current = halo;
        routeCoreRef.current = core;

        destMarkerRef.current = L.marker([real.destLat, real.destLng], {
          icon: createDestinationIcon(visual.routeHex, visual.glowHex),
          zIndexOffset: 400,
        }).addTo(map);

        const bounds = core.getBounds().extend([originLat, originLng]);
        routeBoundsRef.current = bounds;
        if (!navStartedRef.current) {
          map.fitBounds(bounds, { padding: [32, 32], animate: true });
        }

        onMetricsRef.current?.(destLabel, real.distanceKm, real.etaMin, real.destLat, real.destLng);
        setRouteStatus('ready');
      }
    );

    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNavigating, destLabel, destQuery, destLatProp, destLngProp, qOriginLat, qOriginLng]);

  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map) return;
    followPausedRef.current = false;
    if (navStarted) {
      map.setView([originLat, originLng], 17, { animate: true });
    } else if (isNavigating && routeBoundsRef.current) {
      map.fitBounds(routeBoundsRef.current, { padding: [32, 32], animate: true });
    } else {
      map.setView([originLat, originLng], 13, { animate: true });
    }
  };

  const domeDiameterClass = embedded
    ? 'w-[228px] h-[228px] lg:w-[244px] lg:h-[244px]'
    : compact
    ? 'w-[248px] h-[248px]'
    : 'w-[290px] h-[290px] xl:w-[348px] xl:h-[348px]';

  const glassDomeMap = (
    <div className={`relative ${domeDiameterClass} flex items-center justify-center shrink-0`}>
      {/* Ambient cyan under-glow beneath the metallic hardware dome base */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-2 left-1/2 -translate-x-1/2 w-[78%] h-[22px] rounded-full"
        style={{
          background: `radial-gradient(ellipse at center, ${visual.rimHex}55 0%, rgba(0,0,0,0.65) 58%, transparent 80%)`,
        }}
      />

      {/* Outer machined titanium & carbon segmented bezel ring */}
      <div
        className="relative w-full h-full rounded-full p-[10px] sm:p-[12px] flex items-center justify-center"
        style={{
          background:
            'conic-gradient(from 210deg, #3c434d 0deg, #1b1f26 42deg, #4b5461 88deg, #14181e 145deg, #2d343e 210deg, #101318 275deg, #454e5a 325deg, #3c434d 360deg)',
          boxShadow: `inset 0 2px 3px rgba(255,255,255,0.28), inset 0 -4px 10px rgba(0,0,0,0.88), 0 18px 42px rgba(0,0,0,0.72), 0 0 18px ${visual.rimHex}24`,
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

        {/* Illuminated cyan LED compass ring inside bezel */}
        <div
          className="relative w-full h-full rounded-full overflow-hidden bg-[#0c141d]"
          style={{
            boxShadow: `0 0 0 2px ${visual.rimHex}cc, 0 0 14px ${visual.rimHex}66, inset 0 0 18px rgba(0,0,0,0.65)`,
          }}
        >
          {/* Real free interactive Leaflet satellite / street map (zero API key, zero quota banner) */}
          <div
            ref={mapHostRef}
            className="w-full h-full z-0"
            style={{ background: '#0c141d' }}
            aria-label={`Interactive live ${mapMode} map`}
          />

          {/* Subtle optical glass dome specular shell (strictly pointer-events-none so map stays interactive) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full z-[450]"
            style={{
              background:
                'radial-gradient(ellipse 68% 42% at 36% 14%, rgba(255,255,255,0.22) 0%, rgba(210,242,255,0.05) 44%, transparent 72%), radial-gradient(circle at 50% 50%, transparent 58%, rgba(6, 18, 30, 0.34) 86%, rgba(82, 214, 255, 0.2) 100%)',
              boxShadow: `inset 0 6px 18px rgba(255,255,255,0.2), inset 0 -16px 32px rgba(2,10,20,0.48), inset 0 0 0 1px rgba(190,238,255,0.34)`,
            }}
          />

          {/* Compact unclipped routing status badge centered safely inside the dome */}
          {isNavigating && (routeStatus === 'loading' || routeStatus === 'error') && (
            <div
              className="pointer-events-none absolute bottom-7 left-1/2 -translate-x-1/2 z-[500] max-w-[78%] truncate px-2.5 py-1 rounded-full text-[10px] font-medium text-center"
              style={{
                background: 'rgba(6, 16, 28, 0.92)',
                border: `1px solid ${
                  routeStatus === 'error' ? 'rgba(226,164,88,0.65)' : `${visual.rimHex}66`
                }`,
                color: routeStatus === 'error' ? '#f5c787' : '#e6f8ff',
              }}
            >
              {routeStatus === 'loading' ? 'Calculating route…' : 'Offline · Tap Open'}
            </div>
          )}
        </div>
      </div>

      {/* Subtle bottom rim accent glint */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 w-[48%] h-[3px] rounded-full"
        style={{
          background: `linear-gradient(90deg, transparent, ${visual.rimHex}, transparent)`,
          opacity: 0.72,
        }}
      />
    </div>
  );

  if (embedded) {
    return (
      <div className="dash-glass-panel relative w-full h-[365px] lg:h-full lg:min-h-[308px] rounded-[26px] overflow-hidden flex flex-col select-none">
        {/* Top subtle navigation card header */}
        <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-1 shrink-0 z-10">
          <button
            type="button"
            onClick={onExpandNav}
            className="flex items-center gap-3 min-w-0 text-left cursor-pointer group"
          >
            <div className="w-8 h-8 rounded-full bg-white/[0.08] flex items-center justify-center shrink-0">
              <Compass className="w-[17px] h-[17px] text-[#5ce0ff]" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] text-white/45 leading-tight truncate">
                {isNavigating && activeRoute
                  ? `${activeRoute.distanceKm} km · ${activeRoute.etaMin} min · Open Map`
                  : `Live Satellite · Esri / OSM`}
              </div>
              <div className="text-[14px] font-medium text-[#f0f2f5] truncate group-hover:text-white transition-colors leading-snug">
                {isNavigating && activeRoute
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

        {/* Real free interactive satellite map seated inside the titanium glass dome */}
        <div className="relative flex-1 min-h-0 w-full flex items-center justify-center px-2 py-1">
          {glassDomeMap}
        </div>

        {/* Footer strip */}
        <div className="flex items-center justify-between gap-2 px-4 py-2 border-t border-white/[0.06] shrink-0">
          <button
            type="button"
            onClick={onExpandNav}
            className="flex items-center gap-2 min-w-0 text-left text-xs text-white/75 hover:text-white transition-colors cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5 text-white/55 shrink-0" />
            <span className="truncate font-medium">
              {isNavigating && activeRoute ? `${activeRoute.label} · Change` : 'Search destination'}
            </span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            {isNavigating && activeRoute && !navStarted && (
              <button
                type="button"
                onClick={handleStartNavigationClick}
                style={{ backgroundColor: visual.buttonBg }}
                className="min-h-[28px] px-3 rounded-full hover:brightness-110 active:scale-[0.97] text-[#05080d] text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-all whitespace-nowrap"
              >
                <Navigation className="w-2.5 h-2.5 fill-current" />
                <span>Start Navigation</span>
              </button>
            )}

            {isNavigating && navStarted && onStopNavigation && (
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
              onClick={() => setMapMode((m) => (m === 'satellite' ? 'street' : 'satellite'))}
              title="Toggle satellite / street map"
              aria-label="Toggle satellite or street map"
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
          compact ? 'w-[268px]' : 'w-[310px] xl:w-[356px]'
        }`}
      >
        <div className="flex items-center justify-center gap-1.5 text-[11px] font-mono tabular-nums text-white/75">
          <Compass className="w-3.5 h-3.5 text-[#5ce0ff] shrink-0" />
          <span className="truncate">
            {isNavigating && activeRoute
              ? `${activeRoute.label} · ${activeRoute.distanceKm} km · ${activeRoute.etaMin} min`
              : activeRouteLabel || 'Open satellite map · No key needed'}
          </span>
        </div>

        <div className="mt-2.5 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setMapMode((m) => (m === 'satellite' ? 'street' : 'satellite'))}
            className="min-h-[40px] px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] active:scale-[0.98] text-xs font-medium text-[#f4f7fb] flex items-center justify-center gap-1.5 transition-all whitespace-nowrap cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>{mapMode === 'satellite' ? 'Street' : 'Satellite'}</span>
          </button>

          {isNavigating && activeRoute && !navStarted ? (
            <button
              type="button"
              onClick={handleStartNavigationClick}
              style={{ backgroundColor: visual.buttonBg }}
              className="flex-1 min-h-[40px] px-3 rounded-xl hover:brightness-110 active:scale-[0.98] text-xs font-semibold text-[#04080e] flex items-center justify-center gap-1.5 transition-all whitespace-nowrap cursor-pointer"
            >
              <Navigation className="w-3.5 h-3.5 fill-current shrink-0" />
              <span>Start Navigation</span>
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
          Imagery © Esri · Map © OpenStreetMap · Routing: OSRM
        </div>
      </div>
    </div>
  );
};
