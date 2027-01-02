import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Grid2x2,
  RefreshCw,
  Search,
  Settings,
  Smartphone,
  X,
} from 'lucide-react';
import { LauncherTab, NavProvider } from '../types/launcher';
import {
  InstalledSystemApp,
  fetchInstalledSystemApps,
  launchInstalledApp,
} from '../utils/carBridge';

interface AppsViewProps {
  onSelectTab: (tab: LauncherTab) => void;
  onAddMp3: () => void;
  onLaunchExternalNav: (provider: NavProvider) => void;
  trackCount: number;
  onToast?: (msg: string) => void;
}

const APP_ACCENTS = [
  'from-[#2563eb] to-[#1e3a8a]',
  'from-[#0891b2] to-[#164e63]',
  'from-[#059669] to-[#064e3b]',
  'from-[#d97706] to-[#78350f]',
  'from-[#475569] to-[#1e293b]',
  'from-[#dc2626] to-[#7f1d1d]',
];

function accentForPackage(pkg: string): string {
  let hash = 0;
  for (let i = 0; i < pkg.length; i++) {
    hash = (hash * 31 + pkg.charCodeAt(i)) >>> 0;
  }
  return APP_ACCENTS[hash % APP_ACCENTS.length];
}

export const AppsView: React.FC<AppsViewProps> = ({
  onSelectTab,
  onToast,
}) => {
  const [apps, setApps] = useState<InstalledSystemApp[]>([]);
  const [nativeAvailable, setNativeAvailable] = useState(false);
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const loadApps = useCallback(() => {
    setRefreshing(true);
    const res = fetchInstalledSystemApps();
    setApps(res.apps);
    setNativeAvailable(res.nativeAvailable);
    window.setTimeout(() => setRefreshing(false), 180);
  }, []);

  useEffect(() => {
    loadApps();
    // Retry briefly in case Android WebView injects IgnisNativeBridge right after mount
    const t1 = window.setTimeout(loadApps, 400);
    const t2 = window.setTimeout(loadApps, 1200);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [loadApps]);

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return apps;
    return apps.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.packageName.toLowerCase().includes(q)
    );
  }, [apps, search]);

  const handleLaunch = (app: InstalledSystemApp) => {
    const ok = launchInstalledApp(app.packageName);
    if (!ok) {
      onToast?.(`Could not open ${app.label}`);
    }
  };

  return (
    <div className="h-full w-full overflow-y-auto cockpit-scroll px-5 py-5 lg:px-8 lg:py-6 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#f4f7fb]">
            System Apps
          </h1>
          <p className="text-xs text-white/55 mt-1 font-mono tabular-nums">
            {nativeAvailable
              ? `${apps.length} installed Android ${apps.length === 1 ? 'app' : 'apps'}`
              : 'Requires installed Ignis Launcher APK (not browser/WebAPK mode)'}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {nativeAvailable && apps.length > 0 && (
            <div className="relative">
              <Search className="w-4 h-4 text-white/40 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search apps..."
                className="h-[44px] w-[200px] sm:w-[240px] pl-9 pr-8 rounded-xl bg-white/[0.06] border border-white/[0.09] text-sm text-[#f4f7fb] placeholder:text-white/40 focus:outline-none focus:border-[#8fd0ff]/60"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/45 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={loadApps}
            className="min-h-[44px] px-3.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] text-xs font-medium text-[#f4f7fb] flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('settings')}
            className="min-h-[44px] px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.11] text-xs font-medium text-white/75 hover:text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <Settings className="w-4 h-4" />
            <span>Launcher Settings</span>
          </button>
        </div>
      </div>

      {!nativeAvailable ? (
        <div className="flex-1 min-h-[260px] flex flex-col items-center justify-center text-center px-6 py-10 gap-3">
          <div className="w-14 h-14 rounded-2xl bg-white/[0.06] text-[#8fd0ff] flex items-center justify-center">
            <Smartphone className="w-7 h-7" />
          </div>
          <div className="font-display text-lg font-medium text-[#f4f7fb]">
            Install the Ignis Launcher APK for System Apps
          </div>
          <p className="text-xs text-white/55 max-w-md leading-relaxed">
            This screen is currently running in browser / WebAPK mode, which Android blocks from
            reading installed apps and head-unit storage directly. Open the latest installed Ignis
            Launcher APK build (v1.0.27) on your car screen to load every installed system app,
            browse local MP3 storage, and read car temperature automatically.
          </p>
          <button
            type="button"
            onClick={() => onSelectTab('settings')}
            className="mt-2 min-h-[44px] px-5 rounded-xl bg-[#dfe3e8] hover:bg-white text-[#121418] text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4" />
            <span>Open Launcher Settings</span>
          </button>
        </div>
      ) : filteredApps.length === 0 ? (
        <div className="flex-1 min-h-[220px] flex flex-col items-center justify-center text-center gap-2.5 text-white/55">
          <Grid2x2 className="w-8 h-8 text-white/30" />
          <div className="text-sm font-medium text-white/80">
            {search ? `No apps matching "${search}"` : 'No launchable Android apps found'}
          </div>
          <p className="text-xs text-white/45 max-w-sm">
            Tap Refresh to re-scan your head unit, or install the latest APK build with full
            app-list permissions.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-x-4 gap-y-5 pb-6">
          {filteredApps.map((app) => {
            const initial = app.label.trim().charAt(0).toUpperCase() || '?';
            return (
              <button
                key={app.packageName}
                type="button"
                onClick={() => handleLaunch(app)}
                title={app.label}
                className="group flex flex-col items-center gap-2.5 p-2 rounded-2xl hover:bg-white/[0.06] active:scale-[0.95] transition-all cursor-pointer min-h-[104px]"
              >
                {app.iconBase64 ? (
                  <img
                    src={`data:image/png;base64,${app.iconBase64}`}
                    alt={app.label}
                    className="w-[58px] h-[58px] rounded-[16px] object-cover shadow-[0_8px_20px_rgba(0,0,0,0.42)] group-hover:scale-105 transition-transform"
                  />
                ) : (
                  <div
                    className={`w-[58px] h-[58px] rounded-[16px] bg-gradient-to-br ${accentForPackage(
                      app.packageName
                    )} text-white font-display text-xl font-semibold flex items-center justify-center shadow-[0_8px_20px_rgba(0,0,0,0.42)] group-hover:scale-105 transition-transform`}
                  >
                    {initial}
                  </div>
                )}
                <span className="text-[12px] font-medium text-[#f0f2f5]/90 leading-snug text-center line-clamp-2 max-w-full">
                  {app.label}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
