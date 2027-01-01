import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  HardDriveDownload,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  Search,
  Home,
  Briefcase,
  Plane,
  Building2,
  Trash2,
  Waves,
  WifiOff,
  X,
} from 'lucide-react';
import {
  DomeEffect,
  GlobeRenderSettings,
  GpsSnapshot,
  NavProvider,
} from '../types/launcher';
import {
  ActiveRoute,
  QUICK_ROUTES,
  buildRouteForLocation,
} from '../utils/navRoutes';
import {
  OFFLINE_COUNTRY_CATALOG,
  OfflineCountryPack,
  StoredPackState,
  downloadCountryOfflinePack,
  formatPackSize,
  loadStoredPackStates,
  removeCountryOfflinePack,
  saveStoredPackStates,
} from '../utils/offlineMapStore';
import {
  PlaceSuggestion,
  mergeSuggestions,
  searchOfflinePlaces,
  searchOnlinePlaces,
} from '../utils/placeSearch';
import { SnowGlobeNav } from './SnowGlobeNav';

interface NavViewProps {
  gps: GpsSnapshot;
  domeEffect: DomeEffect;
  domeSpeed: 'gentle' | 'lively';
  navProvider: NavProvider;
  activeRoute: ActiveRoute | null;
  isNavigating: boolean;
  navStarted?: boolean;
  renderSettings: GlobeRenderSettings;
  liveSpeedKmh?: number;
  unit?: 'kmh' | 'mph';
  onStartNavigation: (route: ActiveRoute) => void;
  onStartDriving?: () => void;
  onStopNavigation: () => void;
  onProgressChange: (progress: number) => void;
  onRouteMetricsChange?: (
    label: string,
    distanceKm: number,
    etaMin: number,
    destLat?: number,
    destLng?: number
  ) => void;
  onSetProvider: (provider: NavProvider) => void;
  onRequestGps: () => void;
  onLaunchExternalNav: (provider?: NavProvider, query?: string) => void;
}

const PLACE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  'Doha Corniche': Waves,
  'West Bay': Building2,
  'Hamad Airport': Plane,
  'Mall of Qatar': Home,
  'Lusail Marina': Briefcase,
};

const PROVIDERS: Array<{ id: NavProvider; name: string }> = [
  { id: 'google-maps', name: 'Google Maps' },
  { id: 'waze', name: 'Waze' },
  { id: 'magic-earth', name: 'Magic Earth' },
  { id: 'osmand', name: 'OsmAnd' },
];

export const NavView: React.FC<NavViewProps> = ({
  gps,
  domeEffect,
  domeSpeed,
  navProvider,
  activeRoute,
  isNavigating,
  navStarted = false,
  renderSettings,
  liveSpeedKmh = 0,
  unit = 'kmh',
  onStartNavigation,
  onStartDriving,
  onStopNavigation,
  onProgressChange,
  onRouteMetricsChange,
  onSetProvider,
  onRequestGps,
  onLaunchExternalNav,
}) => {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [searchingOnline, setSearchingOnline] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(-1);
  const [showOfflineMaps, setShowOfflineMaps] = useState(false);
  const [packStates, setPackStates] = useState<Record<string, StoredPackState>>(loadStoredPackStates);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<{
    done: number;
    total: number;
    bytes: number;
  }>({ done: 0, total: 0, bytes: 0 });
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const abortRef = useRef<AbortController | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const suppressNextSearchRef = useRef(false);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      abortRef.current?.abort();
      searchAbortRef.current?.abort();
    };
  }, []);

  // Dismiss suggestions dropdown when tapping outside the search box
  useEffect(() => {
    const handleDocPointerDown = (e: PointerEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSuggestionsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleDocPointerDown);
    return () => document.removeEventListener('pointerdown', handleDocPointerDown);
  }, []);

  // Live typeahead search: 0ms offline Qatar landmarks/streets + debounced online OSM autocomplete
  useEffect(() => {
    if (suppressNextSearchRef.current) {
      suppressNextSearchRef.current = false;
      return;
    }
    const trimmed = query.trim();
    searchAbortRef.current?.abort();
    setHighlightedIdx(-1);

    if (!trimmed) {
      setSuggestions([]);
      setSearchingOnline(false);
      return;
    }

    const nearLat = gps.source === 'gps' ? gps.lat : 25.3186;
    const nearLng = gps.source === 'gps' ? gps.lng : 51.5295;
    const offlineHits = searchOfflinePlaces(trimmed, nearLat, nearLng, 6);
    setSuggestions(offlineHits);

    if (!isOnline || trimmed.length < 2) {
      setSearchingOnline(false);
      return;
    }

    setSearchingOnline(true);
    const controller = new AbortController();
    searchAbortRef.current = controller;

    const timer = window.setTimeout(() => {
      void searchOnlinePlaces(trimmed, nearLat, nearLng, controller.signal, 6)
        .then((onlineHits) => {
          if (controller.signal.aborted) return;
          setSuggestions(mergeSuggestions(offlineHits, onlineHits, 8));
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setSearchingOnline(false);
          }
        });
    }, 260);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, isOnline, gps.source, gps.lat, gps.lng]);

  const installedCount = OFFLINE_COUNTRY_CATALOG.filter(
    (p) => p.bundled || packStates[p.id]?.status === 'installed'
  ).length;

  const handleSelectSuggestion = (item: PlaceSuggestion) => {
    suppressNextSearchRef.current = true;
    setQuery(item.label);
    setSuggestionsOpen(false);
    setSearchingOnline(false);
    setHighlightedIdx(-1);

    const base = buildRouteForLocation(item.label, item.query);
    const dist =
      typeof item.distanceKm === 'number' && item.distanceKm > 0
        ? Number((item.distanceKm * 1.24).toFixed(1))
        : base.distanceKm;
    const eta = Math.max(2, Math.round((dist / 46) * 60));

    onStartNavigation({
      ...base,
      label: item.label,
      query: item.query,
      destLat: item.lat,
      destLng: item.lng,
      distanceKm: dist,
      etaMin: eta,
    });
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (highlightedIdx >= 0 && suggestions[highlightedIdx]) {
      handleSelectSuggestion(suggestions[highlightedIdx]);
      return;
    }
    if (suggestions.length > 0 && query.trim().length > 0) {
      handleSelectSuggestion(suggestions[0]);
      return;
    }
    const trimmed = query.trim();
    if (!trimmed) return;
    setSuggestionsOpen(false);
    const route = buildRouteForLocation(trimmed, trimmed);
    onStartNavigation(route);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!suggestionsOpen || suggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Escape') {
      setSuggestionsOpen(false);
    }
  };

  const handleDownloadPack = async (pack: OfflineCountryPack) => {
    if (downloadingId) return;
    setDownloadError(null);
    setDownloadingId(pack.id);
    setDownloadProgress({ done: 0, total: 100, bytes: 0 });

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await downloadCountryOfflinePack(
        pack,
        (done, total, bytes) => {
          setDownloadProgress({ done, total, bytes });
        },
        controller.signal
      );

      if (result.status === 'installed') {
        const next = { ...packStates, [pack.id]: result };
        setPackStates(next);
        saveStoredPackStates(next);
      } else {
        setDownloadError(`Could not download ${pack.name}. Check your internet connection.`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Download failed';
      if (message !== 'Download cancelled') {
        setDownloadError(message);
      }
    } finally {
      setDownloadingId(null);
      abortRef.current = null;
    }
  };

  const handleCancelDownload = () => {
    abortRef.current?.abort();
    setDownloadingId(null);
    setDownloadError(null);
  };

  const handleRemovePack = async (packId: string) => {
    const next = await removeCountryOfflinePack(packId, packStates);
    setPackStates(next);
  };

  return (
    <div className="h-full w-full overflow-y-auto cockpit-scroll px-5 py-5 lg:px-8 lg:py-6 flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#f4f7fb] flex items-center gap-2.5">
            <span>Navigation</span>
            {!isOnline && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#34d399]/15 text-[#6ee7b7] text-[11px] font-medium">
                <WifiOff className="w-3 h-3" />
                Offline 3D Active
              </span>
            )}
          </h1>
          <p className="text-xs text-white/55 mt-1 font-mono tabular-nums">
            {gps.source === 'gps'
              ? `GPS ${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)} · Accuracy ±${Math.round(
                  gps.accuracy ?? 0
                )}m`
              : gps.error ||
                'Free-drive 3D works automatically offline with Qatar 3D pre-installed'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center bg-white/[0.05] rounded-xl p-1 gap-1">
            {PROVIDERS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onSetProvider(p.id)}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  navProvider === p.id
                    ? 'bg-[#8fd0ff] text-[#05080d]'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onRequestGps}
            className="min-h-[44px] px-3.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] text-xs font-medium text-[#f4f7fb] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <LocateFixed className="w-4 h-4 text-[#8fd0ff]" />
            <span>Locate</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start flex-1">
        {/* Left column: destination search + quick destinations + offline country maps */}
        <div className="lg:col-span-6 flex flex-col gap-5">
          <div ref={searchBoxRef} className="relative z-40">
            <form onSubmit={handleSearch} className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  autoComplete="off"
                  onFocus={() => {
                    if (query.trim().length > 0) setSuggestionsOpen(true);
                  }}
                  onKeyDown={handleSearchKeyDown}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setSuggestionsOpen(true);
                  }}
                  placeholder="Search destination, mall, or street..."
                  className="w-full h-[50px] pl-10 pr-10 rounded-2xl bg-white/[0.06] border border-white/[0.09] text-sm text-[#f4f7fb] placeholder:text-white/40 focus:outline-none focus:border-[#8fd0ff]/60"
                />
                {query.length > 0 && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setQuery('');
                      setSuggestions([]);
                      setSuggestionsOpen(false);
                      setSearchingOnline(false);
                    }}
                    className="w-8 h-8 rounded-full hover:bg-white/[0.1] text-white/50 hover:text-white flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="h-[50px] px-5 rounded-2xl bg-[#8fd0ff] hover:bg-[#a6daff] text-sm font-semibold text-[#05080d] whitespace-nowrap cursor-pointer transition-colors"
              >
                Navigate
              </button>
            </form>

            {/* Instant live search suggestions dropdown */}
            {suggestionsOpen && query.trim().length > 0 && (
              <div
                role="listbox"
                aria-label="Destination suggestions"
                className="absolute left-0 right-0 top-[56px] rounded-2xl bg-[#11161f]/98 backdrop-blur-xl border border-white/[0.13] shadow-[0_20px_50px_rgba(0,0,0,0.65)] max-h-[310px] overflow-y-auto cockpit-scroll divide-y divide-white/[0.06]"
              >
                {suggestions.map((item, idx) => {
                  const isHighlighted = idx === highlightedIdx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={isHighlighted}
                      onClick={() => handleSelectSuggestion(item)}
                      className={`w-full px-3.5 py-3 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                        isHighlighted ? 'bg-white/[0.12]' : 'hover:bg-white/[0.07]'
                      }`}
                    >
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          item.kind === 'street'
                            ? 'bg-[#ffad5e]/15 text-[#ffbe76]'
                            : item.source === 'online'
                            ? 'bg-[#34d399]/15 text-[#6ee7b7]'
                            : 'bg-[#8fd0ff]/15 text-[#8fd0ff]'
                        }`}
                      >
                        {item.kind === 'street' ? (
                          <Navigation className="w-4 h-4" />
                        ) : (
                          <MapPin className="w-4 h-4" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-medium text-[#f4f7fb] truncate">
                          {item.label}
                        </div>
                        <div className="text-[11px] text-white/45 truncate">
                          {item.subtitle}
                        </div>
                      </div>

                      {typeof item.distanceKm === 'number' && (
                        <span className="text-[11px] font-mono tabular-nums text-white/50 shrink-0">
                          {item.distanceKm.toFixed(1)} km
                        </span>
                      )}
                    </button>
                  );
                })}

                {searchingOnline && (
                  <div className="px-3.5 py-2.5 flex items-center gap-2 text-[11px] text-white/55">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#8fd0ff]" />
                    <span>Searching more places…</span>
                  </div>
                )}

                {!searchingOnline && suggestions.length === 0 && (
                  <div className="px-4 py-4 text-center text-xs text-white/50">
                    No matching places found for “{query.trim()}”
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Offline Country Maps Manager */}
          <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowOfflineMaps((prev) => !prev)}
              className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-white/[0.03] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#34d399]/15 text-[#6ee7b7] flex items-center justify-center shrink-0">
                  <HardDriveDownload className="w-4 h-4" />
                </div>
                <div className="min-w-0 text-left">
                  <div className="text-sm font-semibold text-[#f4f7fb] flex items-center gap-2">
                    <span>Offline Maps</span>
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#34d399]/15 text-[#6ee7b7]">
                      {installedCount} ready
                    </span>
                  </div>
                  <div className="text-[11px] text-white/50 truncate">
                    Qatar 3D pre-installed · Download more countries for offline driving
                  </div>
                </div>
              </div>
              {showOfflineMaps ? (
                <ChevronUp className="w-4 h-4 text-white/50 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-white/50 shrink-0" />
              )}
            </button>

            {showOfflineMaps && (
              <div className="border-t border-white/[0.07] px-3 py-2.5 flex flex-col gap-2 max-h-[260px] overflow-y-auto cockpit-scroll">
                {downloadError && (
                  <div className="px-3 py-2 rounded-xl bg-red-500/15 border border-red-400/25 text-xs text-red-200 flex items-center justify-between gap-2">
                    <span>{downloadError}</span>
                    <button
                      type="button"
                      onClick={() => setDownloadError(null)}
                      className="text-red-200/80 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {OFFLINE_COUNTRY_CATALOG.map((pack) => {
                  const state = packStates[pack.id];
                  const isInstalled = Boolean(pack.bundled) || state?.status === 'installed';
                  const isDownloading = downloadingId === pack.id;
                  const pct =
                    downloadProgress.total > 0
                      ? Math.min(100, Math.round((downloadProgress.done / downloadProgress.total) * 100))
                      : 0;

                  return (
                    <div
                      key={pack.id}
                      className="rounded-xl bg-white/[0.03] border border-white/[0.06] px-3 py-2.5 flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium text-[#f4f7fb] truncate flex items-center gap-2">
                            <span>{pack.name}</span>
                            {pack.bundled && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#34d399]/18 text-[#6ee7b7]">
                                Default 3D
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-white/45 font-mono tabular-nums">
                            {pack.region} ·{' '}
                            {isInstalled
                              ? pack.bundled
                                ? '7,306 roads & 3D buildings · 1.2 MB'
                                : `${formatPackSize(state?.bytesApprox || 0)} saved`
                              : pack.estMb}
                          </div>
                        </div>

                        {isDownloading ? (
                          <button
                            type="button"
                            onClick={handleCancelDownload}
                            className="min-h-[34px] px-3 rounded-lg bg-white/[0.09] hover:bg-white/[0.16] text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Cancel</span>
                          </button>
                        ) : isInstalled ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="min-h-[32px] px-2.5 rounded-lg bg-[#34d399]/15 text-[#6ee7b7] text-[11px] font-semibold inline-flex items-center gap-1">
                              <Check className="w-3.5 h-3.5" />
                              <span>Installed</span>
                            </span>
                            {!pack.bundled && (
                              <button
                                type="button"
                                onClick={() => void handleRemovePack(pack.id)}
                                aria-label={`Remove ${pack.name} offline map`}
                                className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-red-500/20 text-white/60 hover:text-red-300 flex items-center justify-center transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={Boolean(downloadingId) || !isOnline}
                            onClick={() => void handleDownloadPack(pack)}
                            className="min-h-[34px] px-3 rounded-lg bg-[#8fd0ff]/18 hover:bg-[#8fd0ff]/30 disabled:opacity-40 text-[#8fd0ff] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download</span>
                          </button>
                        )}
                      </div>

                      {isDownloading && (
                        <div className="flex flex-col gap-1">
                          <div className="w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#8fd0ff] transition-all duration-150"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-white/50 font-mono tabular-nums">
                            <span>
                              {downloadProgress.done} / {downloadProgress.total} tiles
                            </span>
                            <span>
                              {pct}% · {formatPackSize(downloadProgress.bytes)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <div className="text-xs font-medium text-white/45 px-1 pb-1">
              Quick destinations
            </div>
            <div className="divide-y divide-white/[0.06] border-y border-white/[0.06]">
              {QUICK_ROUTES.map((route) => {
                const Icon = PLACE_ICONS[route.label] || Navigation;
                const isSelected = activeRoute?.label === route.label;
                return (
                  <div
                    key={route.label}
                    className={`flex items-center justify-between gap-3 py-2.5 px-2 rounded-lg transition-colors ${
                      isSelected ? 'bg-white/[0.05]' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onStartNavigation(route)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                          isSelected
                            ? 'bg-[#8fd0ff] text-[#05080d]'
                            : 'bg-white/[0.06] text-white/70'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#f4f7fb] truncate">
                          {route.label}
                        </div>
                        <div className="text-xs text-white/45 truncate font-mono tabular-nums">
                          {route.distanceKm} km · {route.etaMin} min
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onStartNavigation(route)}
                      className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                        isSelected && isNavigating
                          ? 'bg-[#8fd0ff]/20 text-[#8fd0ff]'
                          : 'bg-white/[0.07] hover:bg-white/[0.15] text-[#f4f7fb]'
                      }`}
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>{isSelected && isNavigating ? 'Open Globe' : 'Run 3D'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <span className="text-[11px] text-white/45">
              Offline turn-by-turn voice apps:
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onLaunchExternalNav('magic-earth', activeRoute?.query)}
                className="min-h-[34px] px-3 rounded-xl bg-[#34d399]/15 hover:bg-[#34d399]/25 text-[#6ee7b7] text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
              >
                Magic Earth
              </button>
              <button
                type="button"
                onClick={() => onLaunchExternalNav('osmand', activeRoute?.query)}
                className="min-h-[34px] px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] text-white/80 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
              >
                OsmAnd
              </button>
            </div>
          </div>
        </div>

        {/* Right column: real interactive 3D map half-globe */}
        <div className="lg:col-span-6 flex items-center justify-center py-2">
          <SnowGlobeNav
            gps={gps}
            domeEffect={domeEffect}
            domeSpeed={domeSpeed}
            navProvider={navProvider}
            activeRouteLabel={activeRoute?.label || null}
            activeRoute={activeRoute}
            isNavigating={isNavigating}
            navStarted={navStarted}
            renderSettings={renderSettings}
            liveSpeedKmh={liveSpeedKmh}
            unit={unit}
            onExpandNav={() => onLaunchExternalNav(navProvider, activeRoute?.query)}
            onLaunchExternalNav={(p) =>
              onLaunchExternalNav(p || navProvider, activeRoute?.query)
            }
            onStartDriving={onStartDriving}
            onStopNavigation={onStopNavigation}
            onProgressChange={onProgressChange}
            onRouteMetricsChange={onRouteMetricsChange}
            onExternalDestination={onStartNavigation}
          />
        </div>
      </div>
    </div>
  );
};
