import React, { useState } from 'react';
import {
  ArrowUp,
  CornerUpLeft,
  CornerUpRight,
  ExternalLink,
  Flag,
  LocateFixed,
  Navigation,
  Search,
  Square,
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
  getActiveStep,
} from '../utils/navRoutes';
import { SnowGlobeNav } from './SnowGlobeNav';

interface NavViewProps {
  gps: GpsSnapshot;
  domeEffect: DomeEffect;
  domeSpeed: 'gentle' | 'lively';
  navProvider: NavProvider;
  activeRoute: ActiveRoute | null;
  isNavigating: boolean;
  navProgress: number;
  renderSettings: GlobeRenderSettings;
  onStartNavigation: (route: ActiveRoute) => void;
  onStopNavigation: () => void;
  onProgressChange: (progress: number) => void;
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
  navProgress,
  renderSettings,
  onStartNavigation,
  onStopNavigation,
  onProgressChange,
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

  const step = activeRoute ? getActiveStep(activeRoute, navProgress) : null;
  const remainingKm = activeRoute
    ? Math.max(0.1, Number((activeRoute.distanceKm * (1 - navProgress)).toFixed(1)))
    : 0;
  const remainingMin = activeRoute
    ? Math.max(1, Math.round(activeRoute.etaMin * (1 - navProgress)))
    : 0;

  const renderTurnIcon = (turn: string) => {
    if (turn === 'right') return <CornerUpRight className="w-5 h-5" />;
    if (turn === 'left') return <CornerUpLeft className="w-5 h-5" />;
    if (turn === 'arrive') return <Flag className="w-5 h-5" />;
    return <ArrowUp className="w-5 h-5" />;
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
              : gps.error || 'Choose any location to display its live 3D route inside the globe'}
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
        {/* Left column: destination search + active guidance + quick route list */}
        <div className="lg:col-span-6 flex flex-col gap-4">
          <form onSubmit={handleSearch} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search any location to navigate in 3D..."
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

          {/* Live in-globe turn-by-turn guidance strip */}
          {isNavigating && activeRoute && step && (
            <div className="rounded-2xl bg-white/[0.05] border border-[#8fd0ff]/35 p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-[#8fd0ff] text-[#05080d] flex items-center justify-center shrink-0">
                    {renderTurnIcon(step.turn)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#f4f7fb] truncate">
                      {step.instruction} · {step.road}
                    </div>
                    <div className="text-xs text-white/60 font-mono tabular-nums truncate">
                      {activeRoute.label} · {remainingKm} km · {remainingMin} min left
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onLaunchExternalNav(navProvider, activeRoute.query)}
                    title={`Open in ${navProvider}`}
                    aria-label="Open in external navigation app"
                    className="min-h-[38px] min-w-[38px] rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-white/80 flex items-center justify-center cursor-pointer"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onStopNavigation}
                    className="min-h-[38px] px-3 rounded-xl bg-[#e2a458] hover:bg-[#ebb169] text-[#05080d] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>Stop</span>
                  </button>
                </div>
              </div>

              <div className="h-1.5 w-full rounded-full bg-white/[0.09] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#8fd0ff] transition-all duration-150"
                  style={{ width: `${Math.min(100, Math.round(navProgress * 100))}%` }}
                />
              </div>
            </div>
          )}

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
                      <span>{isSelected && isNavigating ? 'Active' : 'Run 3D'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right column: live 3D half-globe displaying the active chosen route */}
        <div className="lg:col-span-6 flex items-center justify-center py-2">
          <SnowGlobeNav
            gps={gps}
            domeEffect={domeEffect}
            domeSpeed={domeSpeed}
            navProvider={navProvider}
            activeRouteLabel={activeRoute?.label || null}
            activeRoute={activeRoute}
            isNavigating={isNavigating}
            renderSettings={renderSettings}
            onExpandNav={() => onLaunchExternalNav(navProvider, activeRoute?.query)}
            onLaunchExternalNav={(p) =>
              onLaunchExternalNav(p || navProvider, activeRoute?.query)
            }
            onStopNavigation={onStopNavigation}
            onProgressChange={onProgressChange}
            onExternalDestination={onStartNavigation}
          />
        </div>
      </div>
    </div>
  );
};
