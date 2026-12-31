import React, { useState } from 'react';
import {
  LocateFixed,
  Navigation,
  Search,
  Home,
  Briefcase,
  Plane,
  Building2,
  Waves,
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

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    const route = buildRouteForLocation(trimmed, trimmed);
    onStartNavigation(route);
  };

  return (
    <div className="h-full w-full overflow-y-auto cockpit-scroll px-5 py-5 lg:px-8 lg:py-6 flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#f4f7fb]">
            Navigation
          </h1>
          <p className="text-xs text-white/55 mt-1 font-mono tabular-nums">
            {gps.source === 'gps'
              ? `GPS ${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)} · Accuracy ±${Math.round(
                  gps.accuracy ?? 0
                )}m`
              : gps.error || 'Choose any destination to open real live navigation inside the globe'}
          </p>
        </div>

        <div className="flex items-center gap-2">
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center flex-1">
        {/* Left column: destination search + quick destinations (guidance card removed per user request) */}
        <div className="lg:col-span-6 flex flex-col gap-5">
          <form onSubmit={handleSearch} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search any location to navigate live..."
                className="w-full h-[50px] pl-10 pr-4 rounded-2xl bg-white/[0.06] border border-white/[0.09] text-sm text-[#f4f7fb] placeholder:text-white/40 focus:outline-none focus:border-[#8fd0ff]/60"
              />
            </div>
            <button
              type="submit"
              className="h-[50px] px-5 rounded-2xl bg-[#8fd0ff] hover:bg-[#a6daff] text-sm font-semibold text-[#05080d] whitespace-nowrap cursor-pointer transition-colors"
            >
              Navigate
            </button>
          </form>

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
        </div>

        {/* Right column: real interactive Google Maps half-globe */}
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
