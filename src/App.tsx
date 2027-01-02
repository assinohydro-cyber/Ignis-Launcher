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
  StartupAudioMeta,
  deleteStartupAudio,
  deleteStoredTrack,
  getStartupAudioBlob,
  getStartupAudioMeta,
  getTrackBlob,
  listStoredTracks,
  saveStartupAudioFile,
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
  FuelDataSource,
  FuelSettings,
  MAX_TELEMETRY_DT_SEC,
  SpeedDataSource,
  TelemetryDebugSnapshot,
  clearActiveDrive,
  formatElapsedMs,
  formatHalfUp,
  loadActiveDrive,
  loadDriveHistory,
  loadFuelSettings,
  sanitizeFuelRateSample,
  saveActiveDrive,
  saveDriveHistory,
  saveFuelSettings,
} from './utils/fuelStore';
import {
  ConnectivityStatus,
  base64ToFile,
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
  // Dedicated standalone auto-start sound (separate from Music library)
  const [startupAudio, setStartupAudio] = useState<StartupAudioMeta | null>(null);
  const [isStartupPlaying, setIsStartupPlaying] = useState(false);
  const [startupAutoplayBlocked, setStartupAutoplayBlocked] = useState(false);
  const [bootBanner, setBootBanner] = useState(true);
  const [carGlow, setCarGlow] = useState(true);
  const [driveMode, setDriveMode] = useState<'SPORT' | 'NORMAL' | 'ECO'>('SPORT');
  const [outsideTempC, setOutsideTempC] = useState<number | null>(null);
  const [carFuelRateLph, setCarFuelRateLph] = useState<number | null>(null);
  const [pid015eSupported, setPid015eSupported] = useState<boolean>(false);
  const [carSpeedKmh, setCarSpeedKmh] = useState<number | null>(null);
  const [carRpm, setCarRpm] = useState<number | null>(null);
  const [carMafGps, setCarMafGps] = useState<number | null>(null);
  const [carStftPct, setCarStftPct] = useState<number | null>(null);
  const [carLtftPct, setCarLtftPct] = useState<number | null>(null);
  const [ignitionOn, setIgnitionOn] = useState<boolean>(true);
  const [driveTimeMs, setDriveTimeMs] = useState<number>(0);
  const [stopTimeMs, setStopTimeMs] = useState<number>(0);
  const [tripFuelLitersExact, setTripFuelLitersExact] = useState<number>(0);
  const [fuelSource, setFuelSource] = useState<FuelDataSource>('estimated');
  const [debugTelemetry, setDebugTelemetry] = useState<TelemetryDebugSnapshot | null>(null);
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
  const startupAudioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const startupFileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const startupObjectUrlRef = useRef<string | null>(null);
  const startupPendingRef = useRef(true);
  const startupAudioMetaRef = useRef<StartupAudioMeta | null>(null);
  startupAudioMetaRef.current = startupAudio;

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

  // Native car telemetry bridge (outside temp, OBD PID 01 5E, MAF, trims, RPM, speed, monotonic clock)
  useEffect(() => {
    window.IgnisCarBridge = {
      updateVehicle: (payload) => {
        if (typeof payload.tempC === 'number' && Number.isFinite(payload.tempC)) {
          setOutsideTempC(payload.tempC);
        }
        if (typeof payload.fuelRateLph === 'number' && Number.isFinite(payload.fuelRateLph)) {
          setCarFuelRateLph(payload.fuelRateLph);
        }
        if (typeof payload.pid015eSupported === 'boolean') {
          setPid015eSupported(payload.pid015eSupported);
        }
        const obdSpd =
          typeof payload.obdSpeedKmh === 'number' && Number.isFinite(payload.obdSpeedKmh)
            ? payload.obdSpeedKmh
            : typeof payload.speedKmh === 'number' && Number.isFinite(payload.speedKmh)
            ? payload.speedKmh
            : null;
        if (obdSpd !== null) {
          setCarSpeedKmh(Math.max(0, obdSpd));
        }
        if (typeof payload.rpm === 'number' && Number.isFinite(payload.rpm)) {
          setCarRpm(Math.max(0, payload.rpm));
        }
        if (typeof payload.mafGps === 'number' && Number.isFinite(payload.mafGps)) {
          setCarMafGps(Math.max(0, payload.mafGps));
        }
        if (typeof payload.stftPct === 'number' && Number.isFinite(payload.stftPct)) {
          setCarStftPct(payload.stftPct);
        }
        if (typeof payload.ltftPct === 'number' && Number.isFinite(payload.ltftPct)) {
          setCarLtftPct(payload.ltftPct);
        }
        if (typeof payload.ignitionOn === 'boolean') {
          setIgnitionOn(payload.ignitionOn);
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
      onCarShutdown: () => {
        finalizeCurrentTripRef.current?.();
      },
      onNativeAudioPicked: (target, name, mimeType, base64Data) => {
        try {
          const file = base64ToFile(base64Data, name, mimeType || 'audio/mpeg');
          if (target === 'startup') {
            void handleImportStartupAudioRef.current?.(file);
          } else {
            void handleImportFilesRef.current?.([file]);
          }
        } catch {
          showToast('Could not read selected audio file');
        }
      },
    };
    return () => {
      delete window.IgnisCarBridge;
    };
  }, [showToast]);

  // Poll car outside temperature directly from native CANBUS/MCU bridge (NO Wi-Fi required)
  useEffect(() => {
    const syncCarTemp = () => {
      const bridge = window.IgnisNativeBridge;
      if (!bridge?.getCarTelemetry) return;
      try {
        const parsed = JSON.parse(bridge.getCarTelemetry()) as { outsideTempC?: number | null };
        if (typeof parsed.outsideTempC === 'number' && Number.isFinite(parsed.outsideTempC)) {
          setOutsideTempC(parsed.outsideTempC);
        }
      } catch {
        // Ignore bridge parse errors
      }
    };
    syncCarTemp();
    const id = window.setInterval(syncCarTemp, 3000);
    return () => window.clearInterval(id);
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

  // Persist fuel price, currency, calc mode, calibration factor & debug flag
  useEffect(() => {
    saveFuelSettings(fuelSettings);
  }, [fuelSettings]);

  // Monotonic clock helper: prefers Android SystemClock.elapsedRealtime() when available
  const getMonotonicNowMs = (): number => {
    try {
      const bridge = (
        window as { IgnisNativeBridge?: { getMonotonicElapsedMs?: () => number } }
      ).IgnisNativeBridge;
      const nativeMs = bridge?.getMonotonicElapsedMs?.();
      if (typeof nativeMs === 'number' && Number.isFinite(nativeMs) && nativeMs >= 0) {
        return nativeMs;
      }
    } catch {
      // Fallback to browser monotonic clock
    }
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : 0;
  };

  // Prefer OBD vehicle speed with GPS speed fallback
  const speedSource: SpeedDataSource =
    carSpeedKmh !== null ? 'obd' : gps.source !== 'default' ? 'gps' : 'none';
  const liveSpeedKmh = carSpeedKmh !== null ? carSpeedKmh : gps.speedKmh;
  const isMoving = liveSpeedKmh >= fuelSettings.movingThresholdKmh;

  const liveSpeedRef = useRef(liveSpeedKmh);
  const speedSourceRef = useRef<SpeedDataSource>(speedSource);
  const carFuelRateRef = useRef(carFuelRateLph);
  const pid015eRef = useRef(pid015eSupported);
  const mafRef = useRef(carMafGps);
  const stftRef = useRef(carStftPct);
  const ltftRef = useRef(carLtftPct);
  const rpmRef = useRef(carRpm);
  const ignitionRef = useRef(ignitionOn);
  const driveModeRef = useRef(driveMode);
  const fuelSettingsRef = useRef(fuelSettings);
  const driveTimeMsRef = useRef(driveTimeMs);
  const stopTimeMsRef = useRef(stopTimeMs);
  const tripFuelExactRef = useRef(tripFuelLitersExact);
  const fuelSourceRef = useRef<FuelDataSource>(fuelSource);
  const tripIdRef = useRef<string>(`trip-${Date.now()}`);
  const lastArchivedTripIdRef = useRef<string | null>(null);
  const finalizeCurrentTripRef = useRef<(() => void) | null>(null);
  const lastMonotonicRef = useRef<number>(getMonotonicNowMs());
  const lastResetMonoRef = useRef<number>(-10000);

  liveSpeedRef.current = liveSpeedKmh;
  speedSourceRef.current = speedSource;
  carFuelRateRef.current = carFuelRateLph;
  pid015eRef.current = pid015eSupported;
  mafRef.current = carMafGps;
  stftRef.current = carStftPct;
  ltftRef.current = carLtftPct;
  rpmRef.current = carRpm;
  ignitionRef.current = ignitionOn;
  driveModeRef.current = driveMode;
  fuelSettingsRef.current = fuelSettings;
  driveTimeMsRef.current = driveTimeMs;
  stopTimeMsRef.current = stopTimeMs;
  tripFuelExactRef.current = tripFuelLitersExact;
  fuelSourceRef.current = fuelSource;

  // On every car start: auto-archive any previous unfinished trip to history, then start fresh from ZERO
  useEffect(() => {
    const prev = loadActiveDrive();
    if (prev && (prev.driveSec + prev.stopSec >= 5 || prev.tripFuelLitersExact >= 0.005)) {
      const settings = fuelSettingsRef.current;
      const entryId = `drv-${prev.tripId}`;
      setDriveHistory((list) => {
        if (list.some((item) => item.id === entryId)) return list;
        const entry: DriveHistoryEntry = {
          id: entryId,
          startedAt: prev.startedAt,
          endedAt: prev.savedAt || Date.now(),
          driveSec: Math.floor(prev.driveTimeMs / 1000),
          stopSec: Math.floor(prev.stopTimeMs / 1000),
          driveTimeMs: prev.driveTimeMs,
          stopTimeMs: prev.stopTimeMs,
          litersUsed: prev.tripFuelLitersExact,
          cost: prev.tripFuelLitersExact * settings.pricePerLiter,
          currency: settings.currency,
          pricePerLiter: settings.pricePerLiter,
          fuelCalibrationFactor: settings.fuelCalibrationFactor,
          fuelSource: prev.fuelSource ?? 'estimated',
          driveMode: driveModeRef.current,
        };
        const next = [entry, ...list];
        saveDriveHistory(next);
        return next;
      });
    }
    clearActiveDrive();
    tripIdRef.current = `trip-${Date.now()}`;
    sessionStartRef.current = Date.now();
    driveTimeMsRef.current = 0;
    stopTimeMsRef.current = 0;
    tripFuelExactRef.current = 0;
    setDriveTimeMs(0);
    setStopTimeMs(0);
    setTripFuelLitersExact(0);
    lastMonotonicRef.current = getMonotonicNowMs();
  }, []);

  // Monotonic Drive/Stop state machine + exact Double fuel integrator
  useEffect(() => {
    const persistSnapshot = () => {
      if (
        driveTimeMsRef.current <= 0 &&
        stopTimeMsRef.current <= 0 &&
        tripFuelExactRef.current <= 0
      ) {
        return;
      }
      saveActiveDrive({
        tripId: tripIdRef.current,
        startedAt: sessionStartRef.current,
        driveTimeMs: driveTimeMsRef.current,
        stopTimeMs: stopTimeMsRef.current,
        tripFuelLitersExact: tripFuelExactRef.current,
        driveSec: Math.floor(driveTimeMsRef.current / 1000),
        stopSec: Math.floor(stopTimeMsRef.current / 1000),
        litersUsed: tripFuelExactRef.current,
        fuelSource: fuelSourceRef.current,
        savedAt: Date.now(),
      });
    };

    const finalizeAndArchiveTrip = () => {
      const curTripId = tripIdRef.current;
      if (lastArchivedTripIdRef.current === curTripId) return;
      const curDriveMs = driveTimeMsRef.current;
      const curStopMs = stopTimeMsRef.current;
      const curLitersExact = tripFuelExactRef.current;
      const curDriveSec = Math.floor(curDriveMs / 1000);
      const curStopSec = Math.floor(curStopMs / 1000);
      if (curDriveSec + curStopSec < 5 && curLitersExact < 0.005) {
        clearActiveDrive();
        return;
      }
      lastArchivedTripIdRef.current = curTripId;
      const settings = fuelSettingsRef.current;
      const entryId = `drv-${curTripId}`;
      const existing = loadDriveHistory();
      if (!existing.some((item) => item.id === entryId)) {
        const entry: DriveHistoryEntry = {
          id: entryId,
          startedAt: sessionStartRef.current,
          endedAt: Date.now(),
          driveSec: curDriveSec,
          stopSec: curStopSec,
          driveTimeMs: curDriveMs,
          stopTimeMs: curStopMs,
          litersUsed: curLitersExact,
          cost: curLitersExact * settings.pricePerLiter,
          currency: settings.currency,
          pricePerLiter: settings.pricePerLiter,
          fuelCalibrationFactor: settings.fuelCalibrationFactor,
          fuelSource: fuelSourceRef.current,
          driveMode: driveModeRef.current,
        };
        const next = [entry, ...existing];
        saveDriveHistory(next);
        setDriveHistory(next);
      }
      clearActiveDrive();
      tripIdRef.current = `trip-${Date.now()}`;
      sessionStartRef.current = Date.now();
      driveTimeMsRef.current = 0;
      stopTimeMsRef.current = 0;
      tripFuelExactRef.current = 0;
      setDriveTimeMs(0);
      setStopTimeMs(0);
      setTripFuelLitersExact(0);
      lastMonotonicRef.current = getMonotonicNowMs();
    };

    finalizeCurrentTripRef.current = finalizeAndArchiveTrip;

    let tick = 0;
    lastMonotonicRef.current = getMonotonicNowMs();

    const id = window.setInterval(() => {
      tick += 1;
      const monoNow = getMonotonicNowMs();
      const rawDtMs = monoNow - lastMonotonicRef.current;
      lastMonotonicRef.current = monoNow;

      // Guard against negative, NaN, or sleep/reconnect wake spikes (> MAX_TELEMETRY_DT_SEC)
      if (!Number.isFinite(rawDtMs) || rawDtMs <= 0) return;
      const dtMs = Math.min(rawDtMs, MAX_TELEMETRY_DT_SEC * 1000);
      const dtSeconds = dtMs / 1000;

      const settings = fuelSettingsRef.current;
      const spd = Number.isFinite(liveSpeedRef.current) ? Math.max(0, liveSpeedRef.current) : 0;
      const rpm = rpmRef.current;
      const moving = spd >= settings.movingThresholdKmh;
      const tripActive =
        driveTimeMsRef.current > 0 || stopTimeMsRef.current > 0 || tripFuelExactRef.current > 0;
      const engineOrTripActive =
        (typeof rpm === 'number' && rpm > 0) || ignitionRef.current || tripActive;

      if (moving) {
        driveTimeMsRef.current += dtMs;
        setDriveTimeMs(driveTimeMsRef.current);
      } else if (engineOrTripActive) {
        stopTimeMsRef.current += dtMs;
        setStopTimeMs(stopTimeMsRef.current);
      }

      const { baseRateLph, source } = sanitizeFuelRateSample(
        settings.fuelCalcMode,
        carFuelRateRef.current,
        pid015eRef.current,
        mafRef.current,
        stftRef.current,
        ltftRef.current,
        rpm,
        spd,
        driveModeRef.current
      );
      const effectiveRateLph =
        Number.isFinite(baseRateLph) && baseRateLph >= 0
          ? baseRateLph * settings.fuelCalibrationFactor
          : 0;

      if (engineOrTripActive && effectiveRateLph > 0) {
        const deltaLiters = effectiveRateLph * (dtSeconds / 3600);
        if (Number.isFinite(deltaLiters) && deltaLiters > 0) {
          tripFuelExactRef.current += deltaLiters;
          setTripFuelLitersExact(tripFuelExactRef.current);
        }
      }

      if (source !== fuelSourceRef.current) {
        fuelSourceRef.current = source;
        setFuelSource(source);
      }

      if (settings.debugTelemetryEnabled) {
        setDebugTelemetry({
          dtSeconds,
          speedKmh: spd,
          speedSource: speedSourceRef.current,
          rpm,
          mafGps: mafRef.current,
          stftPct: stftRef.current,
          ltftPct: ltftRef.current,
          obdFuelRateLph: carFuelRateRef.current,
          pid015eSupported: pid015eRef.current,
          effectiveRateLph,
          fuelSource: source,
          calibrationFactor: settings.fuelCalibrationFactor,
          tripFuelLitersExact: tripFuelExactRef.current,
          tripCostQarExact: tripFuelExactRef.current * settings.pricePerLiter,
          driveTimeMs: driveTimeMsRef.current,
          stopTimeMs: stopTimeMsRef.current,
          isMoving: moving,
          ignitionOn: engineOrTripActive,
        });
      }

      if (tick % 5 === 0) {
        persistSnapshot();
      }
    }, 1000);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        persistSnapshot();
      } else {
        // Prevent wake jump from inflating timers or fuel on resume
        lastMonotonicRef.current = getMonotonicNowMs();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', finalizeAndArchiveTrip);
    window.addEventListener('beforeunload', finalizeAndArchiveTrip);
    return () => {
      finalizeCurrentTripRef.current = null;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', finalizeAndArchiveTrip);
      window.removeEventListener('beforeunload', finalizeAndArchiveTrip);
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

  // Play standalone auto-start MP3 (separate from Music library)
  const playStandaloneStartupAudio = useCallback(
    async (allowChimeFallback = true): Promise<boolean> => {
      const el = startupAudioRef.current;
      const meta = startupAudioMetaRef.current;
      if (meta && el) {
        const blob = await getStartupAudioBlob();
        if (blob) {
          if (startupObjectUrlRef.current) {
            URL.revokeObjectURL(startupObjectUrlRef.current);
            startupObjectUrlRef.current = null;
          }
          const url = URL.createObjectURL(blob);
          startupObjectUrlRef.current = url;
          el.src = url;
          el.volume = muted ? 0 : Math.min(1, Math.max(0, dsp.volume));
          el.load();
          try {
            await audioEngine.resumeContext();
            await el.play();
            setIsStartupPlaying(true);
            setStartupAutoplayBlocked(false);
            return true;
          } catch {
            setIsStartupPlaying(false);
            setStartupAutoplayBlocked(true);
            return false;
          }
        }
      }

      if (typeof window !== 'undefined' && window.IgnisNativeBridge?.onBootComplete) {
        try {
          window.IgnisNativeBridge.onBootComplete(Boolean(prefs.autoPlayOnStart));
          return true;
        } catch {
          // Fall through to chime fallback
        }
      }

      if (allowChimeFallback && prefs.playChimeIfNoMp3) {
        await audioEngine.playStartupChime(muted ? 0 : dsp.volume);
        return true;
      }
      return false;
    },
    [dsp.volume, muted, prefs.autoPlayOnStart, prefs.playChimeIfNoMp3]
  );

  // Sync volume/mute on standalone startup audio element
  useEffect(() => {
    const el = startupAudioRef.current;
    if (el) {
      el.volume = muted ? 0 : Math.min(1, Math.max(0, dsp.volume));
    }
  }, [dsp.volume, muted]);

  // Initial load of persisted device MP3s & standalone startup audio (DO NOT play during boot screen)
  useEffect(() => {
    let active = true;
    (async () => {
      const [stored, savedStartup] = await Promise.all([
        listStoredTracks(),
        getStartupAudioMeta(),
      ]);
      if (!active) return;
      setTracks(stored);
      setStartupAudio(savedStartup);
      startupAudioMetaRef.current = savedStartup;
    })();

    return () => {
      active = false;
    };
  }, []);

  // Cleanup blob URLs on unmount
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      if (startupObjectUrlRef.current) URL.revokeObjectURL(startupObjectUrlRef.current);
    };
  }, []);

  const handleImportStartupAudio = async (file?: File | null) => {
    if (!file) return;
    const isAudio =
      file.type.startsWith('audio/') ||
      /\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(file.name);
    if (!isAudio) {
      showToast('Please select an MP3 or audio file');
      return;
    }
    try {
      const meta = await saveStartupAudioFile(file);
      setStartupAudio(meta);
      startupAudioMetaRef.current = meta;
      setStartupAutoplayBlocked(false);
      showToast(`Saved auto-start sound "${meta.name}"`);
    } catch {
      showToast('Could not save auto-start audio file');
    }
  };

  const handleClearStartupAudio = async () => {
    if (startupAudioRef.current) {
      startupAudioRef.current.pause();
      startupAudioRef.current.removeAttribute('src');
    }
    if (startupObjectUrlRef.current) {
      URL.revokeObjectURL(startupObjectUrlRef.current);
      startupObjectUrlRef.current = null;
    }
    await deleteStartupAudio().catch(() => {});
    setStartupAudio(null);
    startupAudioMetaRef.current = null;
    setIsStartupPlaying(false);
    setStartupAutoplayBlocked(false);
    showToast('Auto-start sound removed');
  };

  const handlePreviewStartupAudio = async () => {
    const el = startupAudioRef.current;
    if (!el || !startupAudio) return;
    if (!el.paused) {
      el.pause();
      setIsStartupPlaying(false);
      return;
    }
    await playStandaloneStartupAudio(false);
  };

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

    if (added.length === 0) {
      showToast('Could not import selected audio file');
      return;
    }

    const updated = await listStoredTracks();
    setTracks(updated);

    if (!currentTrackId) {
      await loadAndPlayTrack(added[0].id, false);
    }

    showToast(
      added.length === 1
        ? `Saved "${added[0].name}" to Music`
        : `Saved ${added.length} MP3 tracks to Music`
    );
  };

  const handleImportFilesRef = useRef<((fileList: FileList | File[]) => Promise<void>) | null>(null);
  const handleImportStartupAudioRef = useRef<((file?: File | null) => Promise<void>) | null>(null);
  handleImportFilesRef.current = handleImportFiles;
  handleImportStartupAudioRef.current = handleImportStartupAudio;

  const currentTrack = tracks.find((t) => t.id === currentTrackId) || null;

  const handleTogglePlay = async () => {
    const el = audioRef.current;
    if (!currentTrack) {
      if (tracks.length > 0) {
        await loadAndPlayTrack(tracks[0].id, true);
      } else {
        // Keep file picker click synchronous to preserve browser/WebView user gesture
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
      }
    },
    []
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

  // Replay car ignition sequence — sound plays ONLY AFTER the boot screen completes on main menu reveal
  const triggerCarStartSequence = async () => {
    if (startupAudioRef.current && !startupAudioRef.current.paused) {
      startupAudioRef.current.pause();
      startupAudioRef.current.currentTime = 0;
      setIsStartupPlaying(false);
    }
    setStartupAutoplayBlocked(false);
    startupPendingRef.current = true;
    setActiveTab('home');
    setBootBanner(true);
  };

  const handleBootComplete = useCallback(() => {
    setBootBanner(false);
    if (!startupPendingRef.current) return;
    startupPendingRef.current = false;

    if (prefs.autoPlayOnStart) {
      void playStandaloneStartupAudio(true);
    } else if (typeof window !== 'undefined' && window.IgnisNativeBridge?.onBootComplete) {
      try {
        window.IgnisNativeBridge.onBootComplete(false);
      } catch {
        // Ignore bridge errors
      }
    }
  }, [playStandaloneStartupAudio, prefs.autoPlayOnStart]);

  const handleBootInteract = useCallback(() => {
    // Only unlock AudioContext during boot screen; never play sound until boot finishes
    void audioEngine.resumeContext();
  }, []);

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
  const driveSec = Math.floor(driveTimeMs / 1000);
  const stopSec = Math.floor(stopTimeMs / 1000);
  const driveMinutes = Math.floor(driveSec / 60);
  // Exact Double cost formula: NEVER multiply already-rounded UI liters!
  const tripCostQarExact = tripFuelLitersExact * fuelSettings.pricePerLiter;

  const performTripReset = (saveToHistory: boolean) => {
    const monoNow = getMonotonicNowMs();
    // Duplicate reset guard: ignore accidental double-tap within 800ms
    if (monoNow - lastResetMonoRef.current < 800) return;
    lastResetMonoRef.current = monoNow;

    const curDriveMs = driveTimeMsRef.current;
    const curStopMs = stopTimeMsRef.current;
    const curLitersExact = tripFuelExactRef.current;
    const curDriveSec = Math.floor(curDriveMs / 1000);
    const curStopSec = Math.floor(curStopMs / 1000);

    if (saveToHistory && (curDriveSec + curStopSec >= 5 || curLitersExact >= 0.005)) {
      const exactCost = curLitersExact * fuelSettings.pricePerLiter;
      const entry: DriveHistoryEntry = {
        id: `drv-${tripIdRef.current}-${Date.now()}`,
        startedAt: sessionStartRef.current,
        endedAt: Date.now(),
        driveSec: curDriveSec,
        stopSec: curStopSec,
        driveTimeMs: curDriveMs,
        stopTimeMs: curStopMs,
        litersUsed: curLitersExact,
        cost: exactCost,
        currency: fuelSettings.currency,
        pricePerLiter: fuelSettings.pricePerLiter,
        fuelCalibrationFactor: fuelSettings.fuelCalibrationFactor,
        fuelSource: fuelSourceRef.current,
        driveMode,
      };
      setDriveHistory((list) => {
        const next = [entry, ...list];
        saveDriveHistory(next);
        return next;
      });
      showToast('Drive saved to Maintenance history');
    } else if (saveToHistory) {
      showToast('Drive & petrol counters reset');
    } else {
      showToast('Journey reset to zero');
    }

    tripIdRef.current = `trip-${Date.now()}`;
    sessionStartRef.current = Date.now();
    lastMonotonicRef.current = monoNow;
    driveTimeMsRef.current = 0;
    stopTimeMsRef.current = 0;
    tripFuelExactRef.current = 0;
    setDriveTimeMs(0);
    setStopTimeMs(0);
    setTripFuelLitersExact(0);
    clearActiveDrive();
  };

  const handleSaveAndResetDrive = () => performTripReset(true);
  const handleResetJourneyOnly = () => performTripReset(false);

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
      {/* Persistent audio element hooked to PT2313 Web Audio DSP (Music Library) */}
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

      {/* Dedicated standalone audio element for Auto-Start sound (separate from Music) */}
      <audio
        ref={startupAudioRef}
        preload="auto"
        onPlay={() => setIsStartupPlaying(true)}
        onPause={() => setIsStartupPlaying(false)}
        onEnded={() => setIsStartupPlaying(false)}
      />

      {/* Visually-hidden (sr-only, NOT display:none) MP3 pickers for Android WebView compatibility */}
      <input
        id="ignis-music-file-input"
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac,.aac"
        multiple
        className="sr-only"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleImportFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      <input
        id="ignis-startup-file-input"
        ref={startupFileInputRef}
        type="file"
        accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac,.aac"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0] || null;
          if (file) {
            void handleImportStartupAudio(file);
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

              {/* Browser autoplay gesture helper only shown if browser paused startup audio after boot */}
              {startupAutoplayBlocked && startupAudio && (
                <button
                  type="button"
                  onClick={() => void playStandaloneStartupAudio(false)}
                  className="absolute top-3 left-2 z-30 inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#dfe3e8] text-[#15171b] text-xs font-semibold cursor-pointer shadow-lg"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Tap to play {startupAudio.name}</span>
                </button>
              )}
              {!startupAutoplayBlocked && autoplayBlocked && currentTrack && (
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
                  {/* Ultra-subtle black vignette preserving the Camry's natural showroom reflection */}
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-x-[8%] top-[10%] bottom-[16%] rounded-full transition-opacity duration-500 ${
                      carGlow ? 'opacity-100' : 'opacity-20'
                    }`}
                    style={{
                      background:
                        'radial-gradient(ellipse at 50% 52%, rgba(220,226,235,0.03) 0%, transparent 66%)',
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
                  {/* Split Cell 1: Drive Time | Stop Time — single tap opens Reset Journey popup */}
                  <button
                    type="button"
                    onClick={() => setResetModalOpen(true)}
                    title="Auto-resets every car start · Tap to view or reset journey"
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
                          {formatElapsedMs(driveTimeMs)}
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
                          {formatElapsedMs(stopTimeMs)}
                        </div>
                        <div className="text-[9px] tracking-[0.04em] uppercase text-white/40 whitespace-nowrap mt-0.5">
                          Stop Time
                        </div>
                      </div>
                    </div>
                  </button>

                  {/* Split Cell 2: Petrol Used (L) | Amount (Currency, default QAR) — single tap opens price dialog */}
                  <button
                    type="button"
                    onClick={() => setFuelPriceModalOpen(true)}
                    title="Tap to change price per liter, mode & calibration"
                    className="col-span-2 lg:col-span-4 dash-stat-pill hover:bg-white/[0.07] active:scale-[0.98] rounded-[20px] sm:rounded-[22px] px-2.5 py-2.5 flex items-stretch min-w-0 text-left transition-all cursor-pointer select-none"
                  >
                    <div className="flex-1 min-w-0 flex items-center justify-center sm:justify-start gap-1.5 pr-2">
                      <Fuel className="w-3.5 h-3.5 text-[#ffad5e]/85 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-display text-[13px] sm:text-[14px] font-medium text-[#f0f2f5] leading-tight tabular-nums whitespace-nowrap">
                          {formatHalfUp(tripFuelLitersExact, 2)} L
                        </div>
                        <div className="text-[9px] tracking-[0.04em] uppercase text-white/40 whitespace-nowrap mt-0.5 flex items-center gap-1">
                          <span>Petrol</span>
                          <span
                            className={
                              fuelSource === 'obd_pid'
                                ? 'text-emerald-300/90'
                                : 'text-[#ffad5e]/80'
                            }
                          >
                            · {fuelSource === 'obd_pid' ? 'ECU' : 'Est.'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="w-px bg-white/[0.12] my-0.5 shrink-0" aria-hidden="true" />

                    <div className="flex-1 min-w-0 flex items-center justify-center sm:justify-start pl-2.5">
                      <div className="min-w-0">
                        <div className="font-display text-[13px] sm:text-[14px] font-medium text-[#ffbe76] leading-tight tabular-nums whitespace-nowrap">
                          {formatHalfUp(tripCostQarExact, 2)}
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
              isPlaying={isPlaying}
              currentTime={currentTime}
              duration={duration}
              muted={muted}
              volume={dsp.volume}
              fileInputId="ignis-music-file-input"
              onAddFiles={(files) => void handleImportFiles(files)}
              onSelectTrack={(track) => void handleSelectTrack(track)}
              onDeleteTrack={(id) => void handleDeleteTrack(id)}
              onTogglePlay={() => void handleTogglePlay()}
              onPrev={() => void handleStepTrack(-1)}
              onNext={() => void handleStepTrack(1)}
              onSeek={handleSeek}
              onToggleMute={() => setMuted((m) => !m)}
              onVolumeChange={(v) => {
                setMuted(false);
                setDsp((prev) => ({ ...prev, volume: v }));
              }}
              onToast={showToast}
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
              startupAudio={startupAudio}
              isStartupPreviewPlaying={isStartupPlaying}
              updateState={updateState}
              onUpdatePrefs={setPrefs}
              onClearStartupAudio={() => void handleClearStartupAudio()}
              onImportStartupFile={(file) => void handleImportStartupAudio(file)}
              onPreviewStartupAudio={() => void handlePreviewStartupAudio()}
              onTriggerStartSequence={() => void triggerCarStartSequence()}
              onCheckUpdate={() => void runUpdateCheck(true)}
              onToast={showToast}
            />
          )}
          {activeTab === 'apps' && (
            <AppsView
              onSelectTab={(t) => setActiveTab(t)}
              onAddMp3={() => fileInputRef.current?.click()}
              onLaunchExternalNav={(p) => handleLaunchExternalNav(p)}
              trackCount={tracks.length}
              onToast={showToast}
            />
          )}

          {activeTab === 'maintenance' && (
            <MaintenanceView
              fuelSettings={fuelSettings}
              history={driveHistory}
              activeDriveSec={driveSec}
              activeStopSec={stopSec}
              activeLiters={tripFuelLitersExact}
              fuelSource={fuelSource}
              driveMode={driveMode}
              onOpenPriceModal={() => setFuelPriceModalOpen(true)}
              onSaveCurrentDrive={handleSaveAndResetDrive}
              onDeleteHistoryEntry={handleDeleteHistoryEntry}
              onToast={showToast}
            />
          )}
        </main>

        {/* Bottom MP3 bar shown on secondary app screens (except Music which has full player controls) */}
        {activeTab !== 'home' && activeTab !== 'music' && (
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
          fuelUsedL={tripFuelLitersExact}
          outsideTempC={outsideTempC}
          driveMode={driveMode}
          reducedFx={prefs.ts7Optimized}
          onCycleDriveMode={cycleDriveMode}
          onClose={() => setSpeedometerOpen(false)}
        />
      )}

      {/* Fuel Price & Calibration Dialog */}
      {fuelPriceModalOpen && (
        <FuelPriceModal
          initialSettings={fuelSettings}
          onSave={(next) => {
            setFuelSettings(next);
            showToast(
              `Saved ${formatHalfUp(next.pricePerLiter, 2)} ${next.currency}/L · ${next.fuelCalibrationFactor.toFixed(2)}×`
            );
          }}
          onClose={() => setFuelPriceModalOpen(false)}
        />
      )}

      {/* Reset Journey Dialog */}
      {resetModalOpen && (
        <ResetJourneyModal
          driveSec={driveSec}
          stopSec={stopSec}
          fuelUsedL={tripFuelLitersExact}
          fuelCost={tripCostQarExact}
          currency={fuelSettings.currency}
          onSaveAndReset={handleSaveAndResetDrive}
          onResetOnly={handleResetJourneyOnly}
          onClose={() => setResetModalOpen(false)}
        />
      )}

      {/* Optional Debug Telemetry Overlay (enabled inside Fuel Price & Calibration dialog) */}
      {fuelSettings.debugTelemetryEnabled && debugTelemetry && !bootBanner && (
        <div
          aria-label="Debug telemetry readout"
          className="fixed bottom-3 left-3 z-[8500] rounded-2xl bg-[#0d1118]/92 backdrop-blur-md border border-white/[0.14] px-3.5 py-2.5 text-[10px] font-mono text-white/80 tabular-nums shadow-2xl max-w-[300px] space-y-1 pointer-events-auto"
        >
          <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] pb-1">
            <span className="text-[#7ec5e2] font-semibold">Telemetry Debug</span>
            <button
              type="button"
              onClick={() =>
                setFuelSettings((prev) => ({ ...prev, debugTelemetryEnabled: false }))
              }
              className="text-white/50 hover:text-white cursor-pointer"
            >
              Hide
            </button>
          </div>
          <div>dt: {debugTelemetry.dtSeconds.toFixed(3)} s · cal: {debugTelemetry.calibrationFactor.toFixed(2)}×</div>
          <div>
            speed: {debugTelemetry.speedKmh.toFixed(1)} km/h ({debugTelemetry.speedSource.toUpperCase()}) ·{' '}
            {debugTelemetry.isMoving ? 'MOVE' : 'IDLE'}
          </div>
          <div>
            RPM: {debugTelemetry.rpm !== null ? Math.round(debugTelemetry.rpm) : '—'} · MAF:{' '}
            {debugTelemetry.mafGps !== null ? `${debugTelemetry.mafGps.toFixed(2)} g/s` : '—'}
          </div>
          <div>
            PID 01 5E: {debugTelemetry.pid015eSupported ? 'YES' : 'NO'} · src:{' '}
            {debugTelemetry.fuelSource} ({debugTelemetry.effectiveRateLph.toFixed(3)} L/h)
          </div>
          <div className="text-[#ffbe76]">
            L exact: {debugTelemetry.tripFuelLitersExact.toFixed(6)}
          </div>
          <div className="text-[#6ee7b7]">
            {fuelSettings.currency} exact: {debugTelemetry.tripCostQarExact.toFixed(6)}
          </div>
        </div>
      )}

      {/* Ignis Fire & Sparks Boot Screen (plays on app launch and Start replay) */}
      {bootBanner && (
        <IgnisBootScreen
          onComplete={handleBootComplete}
          onUserInteract={handleBootInteract}
          subtitle={null}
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
