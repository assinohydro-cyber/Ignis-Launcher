export type LauncherTab =
  | 'home'
  | 'nav'
  | 'music'
  | 'radio'
  | 'phone'
  | 'eq'
  | 'maintenance'
  | 'settings';

export type DomeEffect = 'clear' | 'volumetric' | 'optical';

export type NavProvider = 'google-maps' | 'waze' | 'osmand' | 'magic-earth';

export interface GlobeRenderSettings {
  inverseKinematics: boolean;
  gpuInstancing: boolean;
  pbrMaterials: boolean;
  volumetricLighting: boolean;
  magnusEffect: boolean;
  depthOfField: boolean;
}

export interface StoredTrack {
  id: string;
  name: string;
  artist: string;
  size: number;
  type: string;
  duration: number;
  addedAt: number;
  blob?: Blob;
}

export interface DspSettings {
  bass: number; // -14 to +14 dB (PT2313 style)
  mid: number; // -12 to +12 dB
  treble: number; // -14 to +14 dB
  balance: number; // -1 to +1 (L/R)
  fader: number; // -1 to +1 (Rear/Front - visual/Android bridge)
  loudness: boolean;
  volume: number; // 0 to 1
  preset: 'Flat' | 'Bass' | 'Vocal' | 'Rock' | 'Majlis' | 'Custom';
}

export interface RadioPreset {
  id: string;
  band: 'FM1' | 'FM2' | 'AM';
  freq: number;
  label: string;
}

export interface LauncherPreferences {
  autoPlayOnStart: boolean;
  startupTrackId: string | null;
  playChimeIfNoMp3: boolean;
  showWelcomeOnStart: boolean;
  domeEffect: DomeEffect;
  domeSpeed: 'gentle' | 'lively';
  navProvider: NavProvider;
  carLightMode: 'off' | 'drl' | 'studio';
  unit: 'kmh' | 'mph';
  plateText: string;
  vehicleLabel: string;
  customCarImage: string | null;
  globeRender: GlobeRenderSettings;
  ts7Optimized: boolean;
  autoUpdateEnabled: boolean;
  githubRepo: string;
}

export interface GpsSnapshot {
  lat: number;
  lng: number;
  heading: number | null;
  speedKmh: number;
  accuracy: number | null;
  source: 'gps' | 'default';
  error: string | null;
}

export const CAR_PHOTO_SRC = './assets/aistudio/1798566291170_23195c35.jpg';

export const HARDWARE_INFO = {
  resolution: '1280×720',
  storage: '32.0GB',
  ram: '4.0GB',
  positioning: 'GPS + AGPS',
  cpu: 'ARMv7 Processor rev 5 (v7l)',
  abi: 'armeabi-v7a (32-bit)',
  soundProcessor: 'PT2313',
  radio: 'integrated',
  bluetooth: 'Bluetooth 5.0 BLE Host',
  baseband: 'FM_BASE_17C_W18.39.6_P15|sc7731e_modem|08-30-2019 15:25:05',
  mcu: 'Ts7.4.6-100-10-A3A39D-220311',
  systemVersion: 'V12.1.1_20230309.144559_THEME1',
  canVersion: 'Unknown',
};

export const DEFAULT_DSP: DspSettings = {
  bass: 3,
  mid: 0,
  treble: 2,
  balance: 0,
  fader: 0,
  loudness: true,
  volume: 0.72,
  preset: 'Custom',
};

export const DSP_PRESETS: Record<
  Exclude<DspSettings['preset'], 'Custom'>,
  Pick<DspSettings, 'bass' | 'mid' | 'treble' | 'loudness'>
> = {
  Flat: { bass: 0, mid: 0, treble: 0, loudness: false },
  Bass: { bass: 8, mid: -1, treble: 2, loudness: true },
  Vocal: { bass: -1, mid: 4, treble: 3, loudness: false },
  Rock: { bass: 5, mid: 1, treble: 6, loudness: true },
  Majlis: { bass: 4, mid: 3, treble: 2, loudness: true },
};

export const DEFAULT_GLOBE_RENDER: GlobeRenderSettings = {
  inverseKinematics: true,
  gpuInstancing: true,
  pbrMaterials: true,
  volumetricLighting: true,
  magnusEffect: true,
  depthOfField: true,
};

export const DEFAULT_PREFS: LauncherPreferences = {
  autoPlayOnStart: true,
  startupTrackId: null,
  playChimeIfNoMp3: true,
  showWelcomeOnStart: true,
  domeEffect: 'volumetric',
  domeSpeed: 'gentle',
  navProvider: 'google-maps',
  carLightMode: 'studio',
  unit: 'kmh',
  plateText: '210178',
  vehicleLabel: 'Toyota Camry · Qatar',
  customCarImage: null,
  globeRender: DEFAULT_GLOBE_RENDER,
  ts7Optimized: false,
  autoUpdateEnabled: true,
  githubRepo: '',
};

export const DEFAULT_RADIO_PRESETS: RadioPreset[] = [
  { id: 'fm1-1', band: 'FM1', freq: 97.5, label: 'Qatar FM' },
  { id: 'fm1-2', band: 'FM1', freq: 94.0, label: 'Quran Radio' },
  { id: 'fm1-3', band: 'FM1', freq: 100.8, label: 'Sout Al Khaleej' },
  { id: 'fm1-4', band: 'FM1', freq: 91.7, label: 'QBS English' },
  { id: 'fm1-5', band: 'FM1', freq: 103.4, label: 'Oryx FM' },
  { id: 'fm1-6', band: 'FM1', freq: 107.0, label: 'Al Rayyan' },
  { id: 'fm2-1', band: 'FM2', freq: 88.2, label: 'FM 88.2' },
  { id: 'fm2-2', band: 'FM2', freq: 92.6, label: 'FM 92.6' },
  { id: 'fm2-3', band: 'FM2', freq: 96.4, label: 'FM 96.4' },
  { id: 'fm2-4', band: 'FM2', freq: 102.2, label: 'FM 102.2' },
  { id: 'am-1', band: 'AM', freq: 675, label: 'AM 675' },
  { id: 'am-2', band: 'AM', freq: 999, label: 'AM 999' },
];
