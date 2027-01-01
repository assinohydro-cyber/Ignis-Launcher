import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Clock,
  Fuel,
  Gauge,
  RefreshCw,
  Thermometer,
  Volume2,
  X,
} from 'lucide-react';
import {
  CAR_PHOTO_SRC,
  DEFAULT_DSP,
  DEFAULT_GLOBE_RENDER,
  DEFAULT_PREFS,
  DEFAULT_RADIO_PRESETS,
  DspSettings,
  GpsSnapshot,
  LauncherPreferences,
  LauncherTab,
  NavProvider,
  RadioPreset,
  StoredTrack,
} from './types/launcher';
import { audioEngine } from './utils/audioEngine';
import {
  deleteStoredTrack,
  getTrackBlob,
  listStoredTracks,
  saveTrackFile,
} from './utils/mp3Store';
import { ActiveRoute } from './utils/navRoutes';
import { LeftMenuRail } from './components/LeftMenuRail';
import { SnowGlobeNav } from './components/SnowGlobeNav';
import { AudioBottomBar } from './components/AudioBottomBar';
import { NavView } from './components/NavView';
import { MusicView } from './components/MusicView';
import { PhoneView, RadioView } from './components/RadioPhoneView';
import { EqView, SettingsView } from './components/EqSettingsView';
import { AppsView } from './components/AppsView';
import { IgnisBootScreen } from './components/IgnisBootScreen';
import { AppsKidsWidget } from './components/AppsKidsWidget';
import { FierySpeedometer } from './components/FierySpeedometer';
import { FuelPriceModal } from './components/FuelPriceModal';
import { ResetJourneyModal } from './components/ResetJourneyModal';
import { MaintenanceView } from './components/MaintenanceView';
import {
  DriveHistoryEntry,
  FuelSettings,
  clearActiveDrive,
  formatSplitTimer,
  loadActiveDrive,
  loadDriveHistory,
  loadFuelSettings,
  saveActiveDrive,
  saveDriveHistory,
  saveFuelSettings,
} from './utils/fuelStore';
import {
  ConnectivityStatus,
  estimateFuelRateLph,
  launchOfflineNavApp,
  openBluetoothScreen,
  openWifiScreen,
  readConnectivityStatus,
} from './utils/carBridge';
import {
  UpdateState,
  checkForLauncherUpdate,
  consumeJustUpdatedNotice,
  createInitialUpdateState,
} from './utils/autoUpdater';
import { compareSemver } from './config/version';

const PREFS_KEY = 'camry-210178-prefs-v1';
const DSP_KEY = 'camry-210178-dsp-v1';
const RADIO_KEY = 'camry-210178-radio-v1';

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) };
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<LauncherTab | 'apps'>('home');
  const [prefs, setPrefs] = useState<LauncherPreferences>(() => {
    const loaded = loadJson(PREFS_KEY, DEFAULT_PREFS);
    return {
      ...loaded,
      globeRender: {
        ...DEFAULT_GLOBE_RENDER,
        ...(loaded.globeRender || {}),
      },
    };
  });
  const [dsp, setDsp] = useState<DspSettings>(() => loadJson(DSP_KEY, DEFAULT_DSP));
  const [radioPresets, setRadioPresets] = useState<RadioPreset[]>(() => {
    try {
      const raw = localStorage.getItem(RADIO_KEY);
      if (!raw) return DEFAULT_RADIO_PRESETS;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_RADIO_PRESETS;
    } catch {
      return DEFAULT_RADIO_PRESETS;
    }
  });

  // Live clock + drive session start
  const [now, setNow] = useState(() => new Date());
  const sessionStartRef = useRef<number>(Date.now());

  // GPS + AGPS snapshot
  const [gps, setGps] = useState<GpsSnapshot>({
    lat: 25.2854,
    lng: 51.531,
    heading: 18,
    speedKmh: 0,
    accuracy: null,
    source: 'default',
    error: null,
  });
  const [activeRoute, setActiveRoute] = useState<ActiveRoute | null>(null);
  const [isNavigating, setIsNavigating] = useState(false);
  const [navStarted, setNavStarted] = useState(false);
  const [navProgress, setNavProgress] = useState(0);

  // Local device MP3 state
  const [tracks, setTracks] = useState<StoredTrack[]>([]);
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [bootBanner, setBootBanner] = useState(true);
  const [carGlow, setCarGlow] = useState(true);
  const [driveMode, setDriveMode] = useState<'SPORT' | 'NORMAL' | 'ECO'>('SPORT');
  const [outsideTempC, setOutsideTempC] = useState<number | null>(null);
  const [carFuelRateLph, setCarFuelRateLph] = useState<number | null>(null);
  const [carSpeedKmh, setCarSpeedKmh] = useState<number | null>(null);
  const [driveSec, setDriveSec] = useState<number>(0);
  const [stopSec, setStopSec] = useState<number>(0);
  const [fuelUsedL, setFuelUsedL] = useState<number>(0);
  const [fuelSettings, setFuelSettings] = useState<FuelSettings>(loadFuelSettings);
  const [driveHistory, setDriveHistory] = useState<DriveHistoryEntry[]>(loadDriveHistory);
  const [fuelPriceModalOpen, setFuelPriceModalOpen] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [speedometerOpen, setSpeedometerOpen] = useState(false);
  const [connectivity, setConnectivity] = useState<ConnectivityStatus>(() =>
    readConnectivityStatus()
  );
  const [toast, setToast] = useState<string | null>(null);
  const [carImageFailed, setCarImageFailed] = useState(false);
  const [updateState, setUpdateState] = useState<UpdateState>(createInitialUpdateState);
  const [updatePanelOpen, setUpdatePanelOpen] = useState(false);
  const fuelLongPressRef = useRef<number | null>(null);
  const fuelLongPressTriggeredRef = useRef(false);
  const driveLongPressRef = useRef<number | null>(null);
  const driveLongPressTriggeredRef = useRef(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const initialBootTriedRef = useRef(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  // Persist settings
  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage quota errors
    }
  }, [prefs]);

  useEffect(() => {
    try {
      localStorage.setItem(DSP_KEY, JSON.stringify(dsp));
    } catch {
      // Ignore storage errors
    }
    audioEngine.applyDsp({ ...dsp, volume: muted ? 0 : dsp.volume });
  }, [dsp, muted]);

  useEffect(() => {
    try {
      localStorage.setItem(RADIO_KEY, JSON.stringify(radioPresets));
    } catch {
      // Ignore storage errors
    }
  }, [radioPresets]);

  // Clock tick
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Native car telemetry bridge (outside temp, fuel rate, speed directly from vehicle CAN/OBD — NO internet weather!)
  useEffect(() => {
    window.IgnisCarBridge = {
      updateVehicle: (payload) => {
        if (typeof payload.tempC === 'number' && Number.isFinite(payload.tempC)) {
          setOutsideTempC(payload.tempC);
        }
        if (typeof payload.fuelRateLph === 'number' && Number.isFinite(payload.fuelRateLph)) {
          setCarFuelRateLph(payload.fuelRateLph);
        }
        if (typeof payload.speedKmh === 'number' && Number.isFinite(payload.speedKmh)) {
          setCarSpeedKmh(payload.speedKmh);
        }
      },
      updateConnectivity: (payload) => {
        setConnectivity((prev) => ({
          wifiConnected:
            typeof payload.wifiConnected === 'boolean'
              ? payload.wifiConnected
              : prev.wifiConnected,
          bluetoothConnected:
            typeof payload.bluetoothConnected === 'boolean'
              ? payload.bluetoothConnected
              : prev.bluetoothConnected,
        }));
      },
    };
    return () => {
      delete window.IgnisCarBridge;
    };
  }, []);

  // Poll Android Wi-Fi & Bluetooth status so left-rail icons stay white (connected) or gray (disconnected)
  useEffect(() => {
    const syncConn = () => setConnectivity(readConnectivityStatus());
    syncConn();
    const id = window.setInterval(syncConn, 4000);
    window.addEventListener('online', syncConn);
    window.addEventListener('offline', syncConn);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('online', syncConn);
      window.removeEventListener('offline', syncConn);
    };
  }, []);

  // Archive previous unsaved drive snapshot on app launch if car was turned off after >= 15s
  useEffect(() => {
    const prev = loadActiveDrive();
    if (prev && prev.driveSec + prev.stopSec >= 15) {
      const settings = loadFuelSettings();
      const entry: DriveHistoryEntry = {
        id: `drv-${prev.savedAt}`,
        startedAt: prev.startedAt,
        endedAt: prev.savedAt,
        driveSec: prev.driveSec,
        stopSec: prev.stopSec,
        litersUsed: prev.litersUsed,
        cost: prev.litersUsed * settings.pricePerLiter,
        currency: settings.currency,
        pricePerLiter: settings.pricePerLiter,
        driveMode: 'NORMAL',
      };
      setDriveHistory((list) => {
        const next = [entry, ...list.filter((e) => e.id !== entry.id)];
        saveDriveHistory(next);
        return next;
      });
      clearActiveDrive();
    }
  }, []);

  // Persist fuel price & currency whenever updated
  useEffect(() => {
    saveFuelSettings(fuelSettings);
  }, [fuelSettings]);

  // Live split Drive/Stop timer + petrol consumption integrator (prefers car fuel PID, otherwise Camry 2.5L estimate)
  const liveSpeedKmh = carSpeedKmh !== null ? carSpeedKmh : gps.speedKmh;
  const isMoving = liveSpeedKmh >= 2;
  const liveSpeedRef = useRef(liveSpeedKmh);
  const carFuelRateRef = useRef(carFuelRateLph);
  const driveModeRef = useRef(driveMode);
  const driveSecRef = useRef(driveSec);
  const stopSecRef = useRef(stopSec);
  const fuelUsedRef = useRef(fuelUsedL);
  liveSpeedRef.current = liveSpeedKmh;
  carFuelRateRef.current = carFuelRateLph;
  driveModeRef.current = driveMode;
  driveSecRef.current = driveSec;
  stopSecRef.current = stopSec;
  fuelUsedRef.current = fuelUsedL;

  useEffect(() => {
    let tick = 0;
    const id = window.setInterval(() => {
      tick += 1;
      const moving = liveSpeedRef.current >= 2;
      if (moving) {
        driveSecRef.current += 1;
        setDriveSec(driveSecRef.current);
      } else {
        stopSecRef.current += 1;
        setStopSec(stopSecRef.current);
      }
      const rateLph =
        carFuelRateRef.current !== null
          ? carFuelRateRef.current
          : estimateFuelRateLph(liveSpeedRef.current, driveModeRef.current);
      if (rateLph > 0) {
        fuelUsedRef.current += rateLph / 3600;
        setFuelUsedL(fuelUsedRef.current);
      }
      if (tick % 10 === 0) {
        saveActiveDrive({
          startedAt: sessionStartRef.current,
          driveSec: driveSecRef.current,
          stopSec: stopSecRef.current,
          litersUsed: fuelUsedRef.current,
          savedAt: Date.now(),
        });
      }
    }, 1000);
    const persistSnapshot = () => {
      saveActiveDrive({
        startedAt: sessionStartRef.current,
        driveSec: driveSecRef.current,
        stopSec: stopSecRef.current,
        litersUsed: fuelUsedRef.current,
        savedAt: Date.now(),
      });
    };
    window.addEventListener('pagehide', persistSnapshot);
    window.addEventListener('beforeunload', persistSnapshot);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('pagehide', persistSnapshot);
      window.removeEventListener('beforeunload', persistSnapshot);
      persistSnapshot();
    };
  }, []);

  // Automatic zero-click GitHub release & version updater
  const runUpdateCheck = useCallback(
    async (manual = false) => {
      if (!manual && !prefs.autoUpdateEnabled) return;
      setUpdateState((prev) => ({ ...prev, status: 'checking', error: null }));
      const next = await checkForLauncherUpdate({
        githubRepo: prefs.githubRepo,
        autoApply: prefs.autoUpdateEnabled || manual,
        onApplying: (nextVersion) => {
          showToast(`Updating Ignis Launcher to v${nextVersion}…`);
        },
      });
      setUpdateState(next);
      if (manual && next.status === 'up-to-date') {
        showToast(`Ignis Launcher v${next.currentVersion} is up to date`);
      } else if (manual && next.status === 'offline') {
        showToast('Offline · Will update automatically when online');
      }
    },
    [prefs.autoUpdateEnabled, prefs.githubRepo, showToast]
  );

  // Open top-right Update panel and check version WITHOUT auto-reloading so user can compare versions first
  const handleToggleUpdatePanel = useCallback(async () => {
    if (updatePanelOpen) {
      setUpdatePanelOpen(false);
      return;
    }
    setUpdatePanelOpen(true);
    setUpdateState((prev) => ({ ...prev, status: 'checking', error: null }));
    const next = await checkForLauncherUpdate({
      githubRepo: prefs.githubRepo,
      autoApply: false,
    });
    setUpdateState(next);
  }, [prefs.githubRepo, updatePanelOpen]);

  // Apply update when user clicks the small "Update" button inside the panel
  const handleApplyUpdate = useCallback(async () => {
    const bridge = window.IgnisNativeBridge;
    if (bridge?.checkForUpdatesNow) {
      try {
        bridge.checkForUpdatesNow();
      } catch {
        // Continue with web update check
      }
    }
    setUpdateState((prev) => ({ ...prev, status: 'checking', error: null }));
    const next = await checkForLauncherUpdate({
      githubRepo: prefs.githubRepo,
      autoApply: true,
      onApplying: (nextVersion) => {
        showToast(`Updating Ignis Launcher to v${nextVersion}…`);
      },
    });
    setUpdateState(next);
    if (next.status === 'up-to-date') {
      showToast(`Already on latest version v${next.currentVersion}`);
    } else if (next.status === 'offline') {
      showToast('Offline · Connect Wi-Fi to update');
    }
  }, [prefs.githubRepo, showToast]);

  useEffect(() => {
    const justUpdated = consumeJustUpdatedNotice();
    if (justUpdated) {
      showToast(`Ignis Launcher updated to v${justUpdated}`);
    }
  }, [showToast]);

  useEffect(() => {
    if (!prefs.autoUpdateEnabled) return;
    const bootCheck = window.setTimeout(() => {
      void runUpdateCheck(false);
    }, 6500);
    const interval = window.setInterval(() => {
      void runUpdateCheck(false);
    }, 15 * 60 * 1000);
    const onOnline = () => void runUpdateCheck(false);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void runUpdateCheck(false);
      }
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(bootCheck);
      window.clearInterval(interval);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [prefs.autoUpdateEnabled, runUpdateCheck]);

  // Request live GPS geolocation
  const requestGps = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setGps((prev) => ({ ...prev, error: 'Geolocation not supported on this browser' }));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGps({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          heading: Number.isFinite(pos.coords.heading) ? pos.coords.heading : 0,
          speedKmh:
            pos.coords.speed && pos.coords.speed > 0
              ? Math.round(pos.coords.speed * 3.6)
              : 0,
          accuracy: pos.coords.accuracy,
          source: 'gps',
          error: null,
        });
        showToast('GPS location locked');
      },
      () => {
        setGps((prev) => ({
          ...prev,
          error: 'GPS permission off · Using Doha default map',
        }));
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 15000 }
    );
  }, [showToast]);

  // Gentle passive GPS watch on compatible Android head units
  useEffect(() => {
    if (!('geolocation' in navigator)) return;
    let watchId: number | null = null;
    try {
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          setGps({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            heading: Number.isFinite(pos.coords.heading) ? pos.coords.heading : 0,
            speedKmh:
              pos.coords.speed && pos.coords.speed > 0
                ? Math.round(pos.coords.speed * 3.6)
                : 0,
            accuracy: pos.coords.accuracy,
            source: 'gps',
            error: null,
          });
        },
        () => {
          // Stay silently on Doha default map until user presses Locate
        },
        { enableHighAccuracy: true, maximumAge: 20000, timeout: 10000 }
      );
    } catch {
      // Ignore geolocation restriction
    }
    return () => {
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    };
  }, []);

  // Load and play a stored track from IndexedDB
  const loadAndPlayTrack = useCallback(
    async (trackId: string, shouldPlay = true): Promise<boolean> => {
      const el = audioRef.current;
      if (!el) return false;
      const blob = await getTrackBlob(trackId);
      if (!blob) return false;

      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }

      const url = URL.createObjectURL(blob);
      objectUrlRef.current = url;
      el.src = url;
      el.load();
      setCurrentTrackId(trackId);
      setCurrentTime(0);

      audioEngine.attachElement(el, { ...dsp, volume: muted ? 0 : dsp.volume });

      if (!shouldPlay) return true;

      try {
        await audioEngine.resumeContext();
        await el.play();
        setIsPlaying(true);
        setAutoplayBlocked(false);
        return true;
      } catch {
        setIsPlaying(false);
        setAutoplayBlocked(true);
        return false;
      }
    },
    [dsp, muted]
  );

  // Initial load of persisted device MP3s + auto-start on boot
  useEffect(() => {
    let active = true;
    (async () => {
      const stored = await listStoredTracks();
      if (!active) return;
      setTracks(stored);

      if (stored.length > 0 && !initialBootTriedRef.current) {
        initialBootTriedRef.current = true;
        const targetId =
          prefs.startupTrackId && stored.some((t) => t.id === prefs.startupTrackId)
            ? prefs.startupTrackId
            : stored[0].id;
        await loadAndPlayTrack(targetId, prefs.autoPlayOnStart);
      }
    })();

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cleanup blob URL on unmount
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  const handleImportFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter(
      (f) =>
        f.type.startsWith('audio/') ||
        /\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(f.name)
    );
    if (files.length === 0) {
      showToast('Please select an MP3 or audio file');
      return;
    }

    const added: StoredTrack[] = [];
    for (const file of files) {
      try {
        const meta = await saveTrackFile(file);
        added.push(meta);
      } catch {
        // Skip unreadable file
      }
    }

    if (added.length === 0) return;

    const updated = await listStoredTracks();
    setTracks(updated);

    if (!currentTrackId) {
      await loadAndPlayTrack(added[0].id, true);
      if (!prefs.startupTrackId) {
        setPrefs((p) => ({ ...p, startupTrackId: added[0].id }));
      }
    }

    showToast(
      added.length === 1
        ? `Saved "${added[0].name}" to device`
        : `Saved ${added.length} MP3 tracks to device`
    );
  };

  const currentTrack = tracks.find((t) => t.id === currentTrackId) || null;

  const handleTogglePlay = async () => {
    const el = audioRef.current;
    if (!currentTrack) {
      if (tracks.length > 0) {
        await loadAndPlayTrack(tracks[0].id, true);
      } else {
        await audioEngine.playStartupChime(muted ? 0 : dsp.volume);
        fileInputRef.current?.click();
      }
      return;
    }
    if (!el) return;

    if (el.paused) {
      try {
        audioEngine.attachElement(el, { ...dsp, volume: muted ? 0 : dsp.volume });
        await audioEngine.resumeContext();
        await el.play();
        setIsPlaying(true);
        setAutoplayBlocked(false);
      } catch {
        showToast('Tap again to enable audio');
      }
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const handleSelectTrack = async (track: StoredTrack) => {
    if (track.id === currentTrackId) {
      await handleTogglePlay();
      return;
    }
    await loadAndPlayTrack(track.id, true);
  };

  const handleStepTrack = async (dir: -1 | 1) => {
    if (tracks.length === 0) return;
    const idx = tracks.findIndex((t) => t.id === currentTrackId);
    const nextIdx =
      idx === -1 ? 0 : (idx + dir + tracks.length) % tracks.length;
    await loadAndPlayTrack(tracks[nextIdx].id, true);
  };

  const handleDeleteTrack = async (id: string) => {
    await deleteStoredTrack(id);
    const remaining = await listStoredTracks();
    setTracks(remaining);
    if (currentTrackId === id) {
      audioRef.current?.pause();
      setIsPlaying(false);
      setCurrentTrackId(null);
      setCurrentTime(0);
      setDuration(0);
    }
    if (prefs.startupTrackId === id) {
      setPrefs((p) => ({
        ...p,
        startupTrackId: remaining[0]?.id || null,
      }));
    }
    showToast('Track removed');
  };

  const handleSeek = (time: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = time;
    setCurrentTime(time);
  };

  const handleStartNavigation = useCallback(
    (route: ActiveRoute, openGlobe = false) => {
      setActiveRoute(route);
      setIsNavigating(true);
      setNavStarted(false);
      setNavProgress(0);
      if (openGlobe) {
        setActiveTab('home');
        showToast(`Route to ${route.label} ready · Tap Start Navigation`);
      } else {
        showToast(`Route to ${route.label} ready in globe`);
      }
    },
    [showToast]
  );

  const handleBeginDrivingNavigation = useCallback(() => {
    setIsNavigating(true);
    setNavStarted(true);
    showToast(
      activeRoute
        ? `Navigating to ${activeRoute.label}`
        : 'Navigation started'
    );
  }, [activeRoute, showToast]);

  const handleRouteMetricsChange = useCallback(
    (label: string, distanceKm: number, etaMin: number, destLat?: number, destLng?: number) => {
      setActiveRoute((prev) => {
        if (!prev || prev.label !== label) return prev;
        const sameDist = Math.abs(prev.distanceKm - distanceKm) < 0.05;
        const sameEta = prev.etaMin === etaMin;
        const sameCoords =
          (destLat === undefined || prev.destLat === destLat) &&
          (destLng === undefined || prev.destLng === destLng);
        if (sameDist && sameEta && sameCoords) return prev;
        return {
          ...prev,
          distanceKm,
          etaMin,
          ...(typeof destLat === 'number' ? { destLat } : {}),
          ...(typeof destLng === 'number' ? { destLng } : {}),
        };
      });
    },
    []
  );

  const handleStopNavigation = useCallback(() => {
    setIsNavigating(false);
    setNavStarted(false);
    setNavProgress(0);
    showToast('Navigation stopped');
  }, [showToast]);

  const handleLaunchExternalNav = (provider?: NavProvider, customQuery?: string) => {
    const target = provider || prefs.navProvider;
    const dest = customQuery || activeRoute?.query || activeRoute?.label || null;
    const encoded = dest ? encodeURIComponent(dest) : '';

    if (target === 'waze') {
      const url = dest
        ? `https://waze.com/ul?q=${encoded}&navigate=yes`
        : `https://waze.com/ul?ll=${gps.lat},${gps.lng}&navigate=yes`;
      window.location.href = url;
      showToast('Opening Waze navigation');
      return;
    }

    if (target === 'magic-earth') {
      const mode = launchOfflineNavApp('magic-earth', gps.lat, gps.lng, dest);
      showToast(
        mode === 'native'
          ? 'Opening Magic Earth offline navigation'
          : 'Opening offline maps intent'
      );
      return;
    }

    if (target === 'osmand') {
      const mode = launchOfflineNavApp('osmand', gps.lat, gps.lng, dest);
      showToast(
        mode === 'native'
          ? 'Opening OsmAnd offline navigation'
          : 'Opening OsmAnd / device maps'
      );
      return;
    }

    const gmapsUrl = dest
      ? `https://www.google.com/maps/dir/?api=1&destination=${encoded}`
      : `https://www.google.com/maps/@${gps.lat},${gps.lng},14z`;
    window.open(gmapsUrl, '_blank', 'noopener,noreferrer');
    showToast('Opening Google Maps');
  };

  // Replay car ignition sequence + play stored startup MP3 (or chime)
  const triggerCarStartSequence = async () => {
    setActiveTab('home');
    setBootBanner(true);

    const startupId =
      prefs.startupTrackId && tracks.some((t) => t.id === prefs.startupTrackId)
        ? prefs.startupTrackId
        : tracks[0]?.id;

    if (startupId && prefs.autoPlayOnStart) {
      await loadAndPlayTrack(startupId, true);
    } else if (prefs.playChimeIfNoMp3) {
      await audioEngine.playStartupChime(muted ? 0 : dsp.volume);
    }
  };

  const handleBootComplete = useCallback(() => {
    setBootBanner(false);
  }, []);

  const handleBootInteract = useCallback(() => {
    if (autoplayBlocked && currentTrackId) {
      void loadAndPlayTrack(currentTrackId, true);
    }
  }, [autoplayBlocked, currentTrackId, loadAndPlayTrack]);

  const formattedTime = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const formattedDate = now.toLocaleDateString([], {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const driveMinutes = Math.floor(driveSec / 60);
  const fuelCost = fuelUsedL * fuelSettings.pricePerLiter;

  const handleSaveAndResetDrive = () => {
    const totalSec = driveSec + stopSec;
    if (totalSec >= 5 || fuelUsedL >= 0.01) {
      const entry: DriveHistoryEntry = {
        id: `drv-${Date.now()}`,
        startedAt: sessionStartRef.current,
        endedAt: Date.now(),
        driveSec,
        stopSec,
        litersUsed: fuelUsedL,
        cost: fuelUsedL * fuelSettings.pricePerLiter,
        currency: fuelSettings.currency,
        pricePerLiter: fuelSettings.pricePerLiter,
        driveMode,
      };
      setDriveHistory((list) => {
        const next = [entry, ...list];
        saveDriveHistory(next);
        return next;
      });
      showToast('Drive saved to Maintenance history');
    } else {
      showToast('Drive & petrol counters reset');
    }
    sessionStartRef.current = Date.now();
    driveSecRef.current = 0;
    stopSecRef.current = 0;
    fuelUsedRef.current = 0;
    setDriveSec(0);
    setStopSec(0);
    setFuelUsedL(0);
    clearActiveDrive();
  };

  const handleResetJourneyOnly = () => {
    sessionStartRef.current = Date.now();
    driveSecRef.current = 0;
    stopSecRef.current = 0;
    fuelUsedRef.current = 0;
    setDriveSec(0);
    setStopSec(0);
    setFuelUsedL(0);
    clearActiveDrive();
    showToast('Journey reset to zero');
  };

  const handleDeleteHistoryEntry = (id: string) => {
    setDriveHistory((prev) => {
      const next = prev.filter((e) => e.id !== id);
      saveDriveHistory(next);
      return next;
    });
    showToast('Drive entry deleted');
  };

  const cancelFuelLongPress = () => {
    if (fuelLongPressRef.current !== null) {
      window.clearTimeout(fuelLongPressRef.current);
      fuelLongPressRef.current = null;
    }
  };

  const startFuelLongPress = () => {
    fuelLongPressTriggeredRef.current = false;
    cancelFuelLongPress();
    fuelLongPressRef.current = window.setTimeout(() => {
      fuelLongPressTriggeredRef.current = true;
      setFuelPriceModalOpen(true);
    }, 520);
  };

  const cancelDriveLongPress = () => {
    if (driveLongPressRef.current !== null) {
      window.clearTimeout(driveLongPressRef.current);
      driveLongPressRef.current = null;
    }
  };

  const startDriveLongPress = () => {
    driveLongPressTriggeredRef.current = false;
    cancelDriveLongPress();
    driveLongPressRef.current = window.setTimeout(() => {
      driveLongPressTriggeredRef.current = true;
      setResetModalOpen(true);
    }, 520);
  };

  const handleOpenWifi = () => {
    if (!openWifiScreen()) {
      setActiveTab('settings');
      showToast('Open Wi-Fi settings on Android head unit');
    }
  };

  const handleOpenBluetooth = () => {
    if (!openBluetoothScreen()) {
      setActiveTab('phone');
      showToast('Open Bluetooth settings on Android head unit');
    }
  };

  const cycleDriveMode = () => {
    setDriveMode((prev) =>
      prev === 'SPORT' ? 'NORMAL' : prev === 'NORMAL' ? 'ECO' : 'SPORT'
    );
  };

  const displayCarSrc = prefs.customCarImage || CAR_PHOTO_SRC;

  return (
    <div className="camry-studio-canvas relative w-full h-full overflow-hidden text-[#f0f2f5] flex flex-col md:flex-row">
      {/* Persistent audio element hooked to PT2313 Web Audio DSP */}
      <audio
        ref={audioRef}
        preload="auto"
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onEnded={() => {
          void handleStepTrack(1);
        }}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
      />

      {/* Hidden local device MP3 file picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac,.aac"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            void handleImportFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* Seamless floating icons — zero background strip */}
      <div
        className={`relative flex-1 flex flex-col md:flex-row w-full h-full overflow-hidden ${
          bootBanner ? 'invisible pointer-events-none' : ''
        }`}
      >
        {/* Full-bleed studio floor sheen behind both floating left icons and center stage (no vertical seam) */}
        {activeTab === 'home' && (
          <div
            aria-hidden="true"
            className={`pointer-events-none hidden lg:block camry-floor-band absolute inset-x-0 bottom-0 h-[44%] z-0 transition-opacity duration-500 ${
              carGlow ? 'opacity-100' : 'opacity-40'
            }`}
          />
        )}

      <LeftMenuRail
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onToggleGlow={() => setCarGlow((g) => !g)}
        onTriggerStartSequence={() => void triggerCarStartSequence()}
        onOpenWifi={handleOpenWifi}
        onOpenBluetooth={handleOpenBluetooth}
        wifiConnected={connectivity.wifiConnected}
        bluetoothConnected={connectivity.bluetoothConnected}
        isPlaying={isPlaying}
      />

      {/* Main cockpit area right of left rail */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0 h-full overflow-hidden pb-[64px] md:pb-0">
        {/* Main viewport content */}
        <main className="relative flex-1 min-h-0 overflow-hidden">
          {activeTab === 'home' && (
            <div className="relative h-full w-full px-3 pt-4 pb-6 lg:pr-5 lg:pl-2 lg:py-4 flex flex-col lg:grid lg:grid-cols-12 gap-4 lg:gap-5 overflow-y-auto lg:overflow-hidden cockpit-scroll animate-cockpit-in">

              {/* Browser autoplay gesture helper only shown if browser paused startup MP3 */}
              {autoplayBlocked && currentTrack && (
                <button
                  type="button"
                  onClick={() => void handleTogglePlay()}
                  className="absolute top-3 left-2 z-30 inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#dfe3e8] text-[#15171b] text-xs font-semibold cursor-pointer shadow-lg"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Tap to start {currentTrack.name}</span>
                </button>
              )}

              {/* Center Stage: Drive mode chip + Date/Time top → Camry middle → Drive Time | Outside | Speed bottom */}
              <div className="relative lg:col-span-8 flex flex-col justify-between items-center shrink-0 lg:h-full py-1 lg:py-2 gap-3 lg:gap-0">
                {/* Top row: SPORT left + Date/Time center + UPDATE right (same style, opposite each other) */}
                <div className="relative w-full flex items-center justify-center shrink-0 pt-1">
                  <button
                    type="button"
                    onClick={() => setSpeedometerOpen(true)}
                    title="Open live fiery speedometer"
                    aria-label="Open live fiery speedometer"
                    className="hidden sm:inline-flex items-center gap-1.5 absolute left-2 top-2 px-2 py-1 rounded-full text-[11px] font-medium tracking-[0.14em] uppercase text-white/50 hover:text-[#ffb466] transition-colors cursor-pointer"
                  >
                    <Gauge className="w-3.5 h-3.5" />
                    <span>{driveMode}</span>
                  </button>

                  <div className="flex flex-col items-center justify-center text-center">
                    <div className="text-[11px] lg:text-[12px] font-medium tracking-[0.22em] uppercase text-white/45">
                      {formattedDate}
                    </div>
                    <div className="font-display text-[38px] lg:text-[46px] font-medium leading-[1.08] tracking-[0.04em] text-[#f0f2f5] tabular-nums mt-1">
                      {formattedTime}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleToggleUpdatePanel()}
                    title="Check app version & update"
                    className={`hidden sm:inline-flex items-center gap-1.5 absolute right-2 top-2 px-2 py-1 rounded-full text-[11px] font-medium tracking-[0.14em] uppercase transition-colors cursor-pointer ${
                      updatePanelOpen
                        ? 'text-white'
                        : 'text-white/45 hover:text-white/85'
                    }`}
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        updateState.status === 'checking' ? 'animate-spin' : ''
                      }`}
                    />
                    <span>Update</span>
                  </button>

                  {updatePanelOpen && (() => {
                    const currentVerLabel = `v${updateState.currentVersion}`;
                    const availableVerRaw = updateState.latestVersion || updateState.currentVersion;
                    const availableVerLabel = `v${availableVerRaw}`;
                    const hasNewer =
                      updateState.status === 'updating' ||
                      (updateState.latestVersion !== null &&
                        compareSemver(updateState.latestVersion, updateState.currentVersion) > 0);
                    return (
                      <div
                        role="dialog"
                        aria-label="App version and update"
                        className="absolute right-2 top-11 z-30 w-[236px] rounded-[20px] bg-[#14171d]/96 backdrop-blur-md border border-white/[0.1] shadow-[0_18px_40px_rgba(0,0,0,0.65)] p-3.5 flex flex-col gap-2.5 text-left"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium tracking-[0.08em] uppercase text-white/55">
                            Version Check
                          </span>
                          <button
                            type="button"
                            onClick={() => setUpdatePanelOpen(false)}
                            aria-label="Close update panel"
                            className="w-6 h-6 rounded-full hover:bg-white/[0.08] text-white/50 hover:text-white flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex flex-col gap-1.5 text-[12px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-white/50">Current version</span>
                            <span className="font-mono font-medium text-[#f0f2f5] tabular-nums">
                              {currentVerLabel}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-white/50">New version</span>
                            <span
                              className={`font-mono font-medium tabular-nums ${
                                updateState.status === 'offline'
                                  ? 'text-white/45'
                                  : hasNewer
                                  ? 'text-[#7ec5e2]'
                                  : 'text-[#f0f2f5]'
                              }`}
                            >
                              {updateState.status === 'checking'
                                ? 'Checking…'
                                : updateState.status === 'offline'
                                ? 'Offline'
                                : availableVerLabel}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={updateState.status === 'checking' || updateState.status === 'offline' || !hasNewer}
                          onClick={() => void handleApplyUpdate()}
                          className={`mt-0.5 w-full min-h-[34px] rounded-full text-[11px] font-semibold tracking-[0.06em] uppercase transition-colors flex items-center justify-center gap-1.5 ${
                            hasNewer
                              ? 'bg-[#dfe3e8] hover:bg-white text-[#15171b] cursor-pointer'
                              : 'bg-white/[0.07] text-white/40 cursor-default'
                          }`}
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${
                              updateState.status === 'checking' ? 'animate-spin' : ''
                            }`}
                          />
                          <span>Update</span>
                        </button>
                      </div>
                    );
                  })()}
                </div>

                {/* Middle: Seamless White Toyota Camry photo on matte charcoal horizon */}
                <div className="relative w-full lg:flex-1 flex items-center justify-center min-h-[180px] lg:max-h-[430px] px-1 lg:px-2">
                  {/* Soft ambient overhead key light fading into charcoal */}
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-x-[8%] top-[10%] bottom-[16%] rounded-full transition-opacity duration-500 ${
                      carGlow ? 'opacity-100' : 'opacity-20'
                    }`}
                    style={{
                      background:
                        'radial-gradient(ellipse at 50% 52%, rgba(220,226,235,0.08) 0%, rgba(160,170,185,0.02) 48%, transparent 74%)',
                    }}
                  />

                  {/* Subtle grounded tire shadow ellipse beneath Camry */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-[14%] w-[68%] max-w-[540px] h-[28px] rounded-full"
                    style={{
                      background:
                        'radial-gradient(ellipse at center, rgba(0,0,0,0.62) 0%, rgba(0,0,0,0.22) 52%, transparent 76%)',
                    }}
                  />

                  <button
                    type="button"
                    onClick={() => setCarGlow((g) => !g)}
                    aria-label="Toggle studio light under car"
                    className="relative w-full max-w-[680px] flex items-center justify-center cursor-pointer group focus-visible:outline-none"
                  >
                    {!carImageFailed ? (
                      <img
                        src={displayCarSrc}
                        alt="Toyota Camry Qatar plate 210178"
                        referrerPolicy="no-referrer"
                        onError={() => setCarImageFailed(true)}
                        className="camry-stage-mask w-full max-h-[34vh] lg:max-h-[400px] object-contain select-none transition-transform duration-500 group-active:scale-[0.99]"
                      />
                    ) : (
                      <div className="w-full h-[200px] rounded-3xl bg-white/[0.04] flex flex-col items-center justify-center gap-2 text-white/60">
                        <span className="font-display text-2xl text-[#f0f2f5]">
                          Toyota Camry
                        </span>
                        <span className="font-mono text-xs">Qatar · {prefs.plateText}</span>
                      </div>
                    )}
                  </button>
                </div>

                {/* Bottom row: Split (Drive | Stop) | Split (Liters | Amount) | Outside Temp | Speed */}
                <div className="w-full max-w-[740px] grid grid-cols-2 lg:grid-cols-12 gap-2 sm:gap-2.5 shrink-0 pb-1">
                  {/* Split Cell 1: Drive Time | Stop Time — hold to reset journey */}
                  <button
                    type="button"
                    onPointerDown={startDriveLongPress}
                    onPointerUp={cancelDriveLongPress}
                    onPointerLeave={cancelDriveLongPress}
                    onPointerCancel={cancelDriveLongPress}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setResetModalOpen(true);
                    }}
                    onClick={() => {
                      if (driveLongPressTriggeredRef.current) {
                        driveLongPressTriggeredRef.current = false;
                        return;
                      }
                      showToast('Hold to reset journey');
                    }}
                    title="Auto-switches between Drive & Stop · Hold to reset journey"
                    className="col-span-2 lg:col-span-4 dash-stat-pill hover:bg-white/[0.07] active:scale-[0.98] rounded-[20px] sm:rounded-[22px] px-2.5 py-2.5 flex items-stretch min-w-0 text-left transition-all cursor-pointer select-none"
                  >
                    <div className="flex-1 min-w-0 flex items-center justify-center sm:justify-start gap-1.5 pr-2">
                      <Clock
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isMoving ? 'text-[#7ec5e2]' : 'text-white/40'
                        }`}
                      />
                      <div className="min-w-0">
                        <div
                          className={`font-display text-[13px] sm:text-[14px] font-medium leading-tight tabular-nums whitespace-nowrap ${
                            isMoving ? 'text-[#f0f2f5]' : 'text-white/60'
                          }`}
                        >
                          {formatSplitTimer(driveSec)}
                        </div>
                        <div className="text-[9px] tracking-[0.04em] uppercase text-white/40 whitespace-nowrap mt-0.5">
                          Drive Time
                        </div>
                      </div>
                    </div>

                    <div className="w-px bg-white/[0.12] my-0.5 shrink-0" aria-hidden="true" />

                    <div className="flex-1 min-w-0 flex items-center justify-center sm:justify-start gap-1.5 pl-2.5">
                      <div className="min-w-0">
                        <div
                          className={`font-display text-[13px] sm:text-[14px] font-medium leading-tight tabular-nums whitespace-nowrap ${
                            !isMoving ? 'text-[#ffbe76]' : 'text-white/60'
                          }`}
                        >
                          {formatSplitTimer(stopSec)}
                        </div>
                        <div className="text-[9px] tracking-[0.04em] uppercase text-white/40 whitespace-nowrap mt-0.5">
                          Stop Time
                        </div>
                      </div>
                    </div>
                  </button>

                  {/* Split Cell 2: Petrol Used (L) | Amount (Currency, default QAR) — hold to edit price */}
                  <button
                    type="button"
                    onPointerDown={startFuelLongPress}
                    onPointerUp={cancelFuelLongPress}
                    onPointerLeave={cancelFuelLongPress}
                    onPointerCancel={cancelFuelLongPress}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setFuelPriceModalOpen(true);
                    }}
                    onClick={() => {
                      if (fuelLongPressTriggeredRef.current) {
                        fuelLongPressTriggeredRef.current = false;
                        return;
                      }
                      showToast('Hold to change petrol price & currency');
                    }}
                    title="Hold to change price per liter & currency"
                    className="col-span-2 lg:col-span-4 dash-stat-pill hover:bg-white/[0.07] active:scale-[0.98] rounded-[20px] sm:rounded-[22px] px-2.5 py-2.5 flex items-stretch min-w-0 text-left transition-all cursor-pointer select-none"
                  >
                    <div className="flex-1 min-w-0 flex items-center justify-center sm:justify-start gap-1.5 pr-2">
                      <Fuel className="w-3.5 h-3.5 text-[#ffad5e]/85 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-display text-[13px] sm:text-[14px] font-medium text-[#f0f2f5] leading-tight tabular-nums whitespace-nowrap">
                          {fuelUsedL.toFixed(2)} L
                        </div>
                        <div className="text-[9px] tracking-[0.04em] uppercase text-white/40 whitespace-nowrap mt-0.5">
                          Petrol Used
                        </div>
                      </div>
                    </div>

                    <div className="w-px bg-white/[0.12] my-0.5 shrink-0" aria-hidden="true" />

                    <div className="flex-1 min-w-0 flex items-center justify-center sm:justify-start pl-2.5">
                      <div className="min-w-0">
                        <div className="font-display text-[13px] sm:text-[14px] font-medium text-[#ffbe76] leading-tight tabular-nums whitespace-nowrap">
                          {fuelCost.toFixed(2)}
                        </div>
                        <div className="text-[9px] tracking-[0.04em] uppercase text-white/40 whitespace-nowrap mt-0.5">
                          {fuelSettings.currency}
                        </div>
                      </div>
                    </div>
                  </button>

                  {/* Cell 3: Outside Temp */}
                  <div
                    title="Outside temperature detected by your Camry"
                    className="col-span-1 lg:col-span-2 dash-stat-pill rounded-[20px] sm:rounded-[22px] px-3 py-2.5 flex items-center gap-2 min-w-0 text-left"
                  >
                    <Thermometer className="w-4 h-4 text-white/60 shrink-0" />
                    <div className="min-w-0 w-full">
                      <div className="font-display text-[14px] font-medium text-[#f0f2f5] leading-tight tabular-nums whitespace-nowrap">
                        {outsideTempC !== null ? `${Math.round(outsideTempC)}°C` : '—'}
                      </div>
                      <div className="text-[9px] tracking-[0.04em] uppercase text-white/40 whitespace-nowrap mt-0.5 truncate">
                        Outside Temp
                      </div>
                    </div>
                  </div>

                  {/* Cell 4: Speed */}
                  <button
                    type="button"
                    onClick={() => setSpeedometerOpen(true)}
                    title="Tap to open full-screen fiery speedometer"
                    className="col-span-1 lg:col-span-2 dash-stat-pill hover:bg-white/[0.07] active:scale-[0.98] rounded-[20px] sm:rounded-[22px] px-3 py-2.5 flex items-center gap-2 min-w-0 text-left transition-all cursor-pointer"
                  >
                    <Gauge className="w-4 h-4 text-[#7ec5e2] shrink-0" />
                    <div className="min-w-0 w-full">
                      <div className="font-display text-[14px] font-medium text-[#f0f2f5] leading-tight tabular-nums whitespace-nowrap">
                        {liveSpeedKmh > 0 ? Math.round(liveSpeedKmh) : '—'}
                      </div>
                      <div className="text-[9px] tracking-[0.04em] uppercase text-white/40 whitespace-nowrap mt-0.5">
                        {prefs.unit === 'mph' ? 'MPH' : 'KM/H'}
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Right Column: Top = Navigation Box with 3D Dome inside, Bottom = 6 Most Used Apps Box */}
              <div className="relative lg:col-span-4 flex flex-col gap-3.5 shrink-0 lg:h-full lg:min-h-0">
                {/* Top Box: Navigation card with the 3D Glass Half-Globe Dome inside */}
                <div className="shrink-0 lg:flex-1 lg:min-h-0">
                  <SnowGlobeNav
                    gps={gps}
                    domeEffect={prefs.domeEffect}
                    domeSpeed={prefs.domeSpeed}
                    navProvider={prefs.navProvider}
                    activeRouteLabel={activeRoute?.label || null}
                    activeRoute={activeRoute}
                    isNavigating={isNavigating}
                    navStarted={navStarted}
                    renderSettings={prefs.globeRender}
                    ts7Optimized={prefs.ts7Optimized}
                    liveSpeedKmh={liveSpeedKmh}
                    unit={prefs.unit}
                    onExpandNav={() => setActiveTab('nav')}
                    onLaunchExternalNav={(p) => handleLaunchExternalNav(p)}
                    onStartDriving={handleBeginDrivingNavigation}
                    onStopNavigation={handleStopNavigation}
                    onProgressChange={setNavProgress}
                    onRouteMetricsChange={handleRouteMetricsChange}
                    onExternalDestination={(route) => handleStartNavigation(route, false)}
                    embedded
                  />
                </div>

                {/* Bottom Box: Swipeable Most Used Apps / YouTube Kids mini screen */}
                <AppsKidsWidget
                  currentTrack={currentTrack}
                  isPlaying={isPlaying}
                  onTogglePlay={() => void handleTogglePlay()}
                  onSelectTab={setActiveTab}
                  onToast={showToast}
                />
              </div>
            </div>
          )}

          {activeTab === 'nav' && (
            <NavView
              gps={gps}
              domeEffect={prefs.domeEffect}
              domeSpeed={prefs.domeSpeed}
              navProvider={prefs.navProvider}
              activeRoute={activeRoute}
              isNavigating={isNavigating}
              navStarted={navStarted}
              renderSettings={prefs.globeRender}
              liveSpeedKmh={liveSpeedKmh}
              unit={prefs.unit}
              onStartNavigation={(route) => handleStartNavigation(route, true)}
              onStartDriving={handleBeginDrivingNavigation}
              onStopNavigation={handleStopNavigation}
              onProgressChange={setNavProgress}
              onRouteMetricsChange={handleRouteMetricsChange}
              onSetProvider={(navProvider) => setPrefs((p) => ({ ...p, navProvider }))}
              onRequestGps={requestGps}
              onLaunchExternalNav={handleLaunchExternalNav}
            />
          )}

          {activeTab === 'music' && (
            <MusicView
              tracks={tracks}
              currentTrackId={currentTrackId}
              startupTrackId={prefs.startupTrackId}
              autoPlayOnStart={prefs.autoPlayOnStart}
              isPlaying={isPlaying}
              onAddFiles={(files) => void handleImportFiles(files)}
              onSelectTrack={(track) => void handleSelectTrack(track)}
              onSetStartupTrack={(id) => {
                setPrefs((p) => ({ ...p, startupTrackId: id }));
                showToast('Set as car startup MP3');
              }}
              onDeleteTrack={(id) => void handleDeleteTrack(id)}
              onToggleAutoPlay={(enabled) =>
                setPrefs((p) => ({ ...p, autoPlayOnStart: enabled }))
              }
              onOpenFilePicker={() => fileInputRef.current?.click()}
            />
          )}

          {activeTab === 'radio' && (
            <RadioView
              presets={radioPresets}
              onSavePreset={(preset) => {
                setRadioPresets((prev) => [...prev, preset]);
                showToast(`Saved ${preset.label}`);
              }}
            />
          )}

          {activeTab === 'phone' && <PhoneView />}

          {activeTab === 'eq' && <EqView dsp={dsp} onUpdateDsp={setDsp} />}

          {activeTab === 'settings' && (
            <SettingsView
              prefs={prefs}
              tracks={tracks}
              updateState={updateState}
              onUpdatePrefs={setPrefs}
              onTriggerStartSequence={() => void triggerCarStartSequence()}
              onCheckUpdate={() => void runUpdateCheck(true)}
            />
          )}
          {activeTab === 'apps' && (
            <AppsView
              onSelectTab={(t) => setActiveTab(t)}
              onAddMp3={() => fileInputRef.current?.click()}
              onLaunchExternalNav={(p) => handleLaunchExternalNav(p)}
              trackCount={tracks.length}
            />
          )}

          {activeTab === 'maintenance' && (
            <MaintenanceView
              fuelSettings={fuelSettings}
              history={driveHistory}
              activeDriveSec={driveSec}
              activeStopSec={stopSec}
              activeLiters={fuelUsedL}
              driveMode={driveMode}
              onOpenPriceModal={() => setFuelPriceModalOpen(true)}
              onSaveCurrentDrive={handleSaveAndResetDrive}
              onDeleteHistoryEntry={handleDeleteHistoryEntry}
              onToast={showToast}
            />
          )}
        </main>

        {/* Bottom MP3 bar shown on secondary app screens so Home stays clean like the reference photo */}
        {activeTab !== 'home' && (
          <AudioBottomBar
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            currentTime={currentTime}
            duration={duration}
            volume={dsp.volume}
            muted={muted}
            onTogglePlay={() => void handleTogglePlay()}
            onPrev={() => void handleStepTrack(-1)}
            onNext={() => void handleStepTrack(1)}
            onSeek={handleSeek}
            onVolumeChange={(v) => {
              setMuted(false);
              setDsp((prev) => ({ ...prev, volume: v }));
            }}
            onToggleMute={() => setMuted((m) => !m)}
            onAddFilesClick={() => fileInputRef.current?.click()}
            onOpenMusic={() => setActiveTab('music')}
          />
        )}
      </div>
      </div>

      {/* Full-Screen Fiery Live Speedometer Overlay */}
      {speedometerOpen && !bootBanner && (
        <FierySpeedometer
          speedKmh={liveSpeedKmh}
          unit={prefs.unit}
          driveMinutes={driveMinutes}
          fuelUsedL={fuelUsedL}
          outsideTempC={outsideTempC}
          driveMode={driveMode}
          reducedFx={prefs.ts7Optimized}
          onCycleDriveMode={cycleDriveMode}
          onClose={() => setSpeedometerOpen(false)}
        />
      )}

      {/* Fuel Price & Currency Dialog (long-press Petrol Used cell or click Fuel Price in report) */}
      {fuelPriceModalOpen && (
        <FuelPriceModal
          initialSettings={fuelSettings}
          onSave={(next) => {
            setFuelSettings(next);
            showToast(`Saved ${next.pricePerLiter.toFixed(2)} ${next.currency}/L`);
          }}
          onClose={() => setFuelPriceModalOpen(false)}
        />
      )}

      {/* Reset Journey Dialog (long-press Drive Time | Stop Time cell) */}
      {resetModalOpen && (
        <ResetJourneyModal
          driveSec={driveSec}
          stopSec={stopSec}
          fuelUsedL={fuelUsedL}
          fuelCost={fuelCost}
          currency={fuelSettings.currency}
          onSaveAndReset={handleSaveAndResetDrive}
          onResetOnly={handleResetJourneyOnly}
          onClose={() => setResetModalOpen(false)}
        />
      )}

      {/* Ignis Fire & Sparks Boot Screen (plays on app launch and Start replay) */}
      {bootBanner && (
        <IgnisBootScreen
          onComplete={handleBootComplete}
          onUserInteract={handleBootInteract}
          subtitle={
            currentTrack
              ? `Starting audio · ${currentTrack.name}`
              : null
          }
          durationMs={5200}
          reducedFx={prefs.ts7Optimized}
        />
      )}

      {/* Subtle transient toast */}
      {toast && (
        <div
          role="status"
          className="fixed top-4 right-5 z-40 px-4 py-2.5 rounded-xl bg-[#141a24]/95 border border-white/[0.12] text-xs font-medium text-[#f4f7fb] shadow-2xl pointer-events-none"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
