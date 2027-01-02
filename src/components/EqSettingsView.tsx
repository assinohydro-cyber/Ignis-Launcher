import React, { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FolderPlus,
  HardDrive,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  CAR_PHOTO_SRC,
  DEFAULT_GLOBE_RENDER,
  DSP_PRESETS,
  DspSettings,
  GlobeRenderSettings,
  HARDWARE_INFO,
  LauncherPreferences,
  NavProvider,
} from '../types/launcher';
import { StartupAudioMeta, formatBytes, formatDuration } from '../utils/mp3Store';
import {
  ANDROID_MANIFEST_XML,
  AUTO_UPDATER_KT,
  BOOT_RECEIVER_KT,
  BUILD_GRADLE_KTS,
  MAIN_ACTIVITY_KT,
  downloadTextFile,
} from '../utils/androidLauncherKit';
import { APP_CHANNEL, formatVersionLabel } from '../config/version';
import { UpdateState } from '../utils/autoUpdater';
import {
  DeviceAudioFile,
  fetchDeviceAudioFiles,
  getNativeBridge,
  readDeviceAudioAsFile,
  triggerNativeAudioPicker,
} from '../utils/carBridge';

interface EqViewProps {
  dsp: DspSettings;
  onUpdateDsp: (next: DspSettings) => void;
}

export const EqView: React.FC<EqViewProps> = ({ dsp, onUpdateDsp }) => {
  const applyPreset = (name: Exclude<DspSettings['preset'], 'Custom'>) => {
    const vals = DSP_PRESETS[name];
    onUpdateDsp({ ...dsp, ...vals, preset: name });
  };

  return (
    <div className="h-full w-full overflow-y-auto cockpit-scroll px-5 py-5 lg:px-8 lg:py-6 flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#f4f7fb]">
            Audio Processor
          </h1>
          <p className="text-xs text-white/55 mt-1">
            PT2313 sound profile · Real-time Web Audio EQ applied to device MP3 playback
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            onUpdateDsp({
              ...dsp,
              bass: 0,
              mid: 0,
              treble: 0,
              balance: 0,
              fader: 0,
              loudness: false,
              preset: 'Flat',
            })
          }
          className="min-h-[42px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-[#f4f7fb] flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset</span>
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(DSP_PRESETS) as Array<Exclude<DspSettings['preset'], 'Custom'>>).map(
          (preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => applyPreset(preset)}
              className={`min-h-[42px] px-4 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                dsp.preset === preset
                  ? 'bg-[#8fd0ff] text-[#05080d]'
                  : 'bg-white/[0.06] text-white/75 hover:text-white'
              }`}
            >
              {preset}
            </button>
          )
        )}

        <button
          type="button"
          onClick={() => onUpdateDsp({ ...dsp, loudness: !dsp.loudness })}
          className={`min-h-[42px] px-4 rounded-xl text-xs font-medium ml-auto transition-colors cursor-pointer ${
            dsp.loudness
              ? 'bg-[#e2a458]/20 text-[#e2a458]'
              : 'bg-white/[0.06] text-white/60 hover:text-white'
          }`}
        >
          Loudness: {dsp.loudness ? 'On' : 'Off'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start pt-2">
        {/* Tone sliders */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          {[
            { label: 'Bass · 100 Hz', key: 'bass' as const, min: -14, max: 14, unit: 'dB' },
            { label: 'Mid · 1 kHz', key: 'mid' as const, min: -12, max: 12, unit: 'dB' },
            { label: 'Treble · 10 kHz', key: 'treble' as const, min: -14, max: 14, unit: 'dB' },
          ].map(({ label, key, min, max, unit }) => (
            <div key={key} className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-sm">
                <span className="text-white/80 font-medium">{label}</span>
                <span className="font-mono text-xs text-[#8fd0ff] tabular-nums">
                  {dsp[key] > 0 ? `+${dsp[key]}` : dsp[key]} {unit}
                </span>
              </div>
              <input
                type="range"
                min={min}
                max={max}
                step={1}
                value={dsp[key]}
                onChange={(e) =>
                  onUpdateDsp({ ...dsp, [key]: Number(e.target.value), preset: 'Custom' })
                }
                className="car-slider w-full"
              />
            </div>
          ))}

          <div className="flex flex-col gap-2 pt-2 border-t border-white/[0.07]">
            <div className="flex items-center justify-between text-sm">
              <span className="text-white/80 font-medium flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-[#8fd0ff]" />
                Master volume
              </span>
              <span className="font-mono text-xs text-white/75 tabular-nums">
                {Math.round(dsp.volume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={dsp.volume}
              onChange={(e) => onUpdateDsp({ ...dsp, volume: Number(e.target.value) })}
              className="car-slider w-full"
            />
          </div>
        </div>

        {/* Cabin Balance / Fader */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          <div className="text-xs font-medium text-white/50">
            Cabin soundstage (L/R balance active)
          </div>
          <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-5 flex flex-col gap-4">
            <div className="flex justify-between text-xs text-white/55">
              <span>Left</span>
              <span className="font-mono tabular-nums">
                {dsp.balance === 0
                  ? 'Center'
                  : dsp.balance < 0
                  ? `L ${Math.abs(Math.round(dsp.balance * 100))}%`
                  : `R ${Math.round(dsp.balance * 100)}%`}
              </span>
              <span>Right</span>
            </div>
            <input
              type="range"
              min={-1}
              max={1}
              step={0.05}
              value={dsp.balance}
              onChange={(e) => onUpdateDsp({ ...dsp, balance: Number(e.target.value) })}
              className="car-slider w-full"
            />

            <div className="flex justify-between text-xs text-white/55 pt-3 border-t border-white/[0.07]">
              <span>Rear</span>
              <span className="font-mono tabular-nums">
                {dsp.fader === 0
                  ? 'Center'
                  : dsp.fader < 0
                  ? `Rear ${Math.abs(Math.round(dsp.fader * 100))}%`
                  : `Front ${Math.round(dsp.fader * 100)}%`}
              </span>
              <span>Front</span>
            </div>
            <input
              type="range"
              min={-1}
              max={1}
              step={0.05}
              value={dsp.fader}
              onChange={(e) => onUpdateDsp({ ...dsp, fader: Number(e.target.value) })}
              className="car-slider w-full"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

interface SettingsViewProps {
  prefs: LauncherPreferences;
  startupAudio: StartupAudioMeta | null;
  isStartupPreviewPlaying?: boolean;
  startupFileInputId?: string;
  updateState: UpdateState;
  onUpdatePrefs: (next: LauncherPreferences) => void;
  onClearStartupAudio: () => void;
  onImportStartupFile?: (file: File) => void;
  onPreviewStartupAudio: () => void;
  onTriggerStartSequence: () => void;
  onCheckUpdate: () => void;
  onToast?: (msg: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  prefs,
  startupAudio,
  isStartupPreviewPlaying = false,
  updateState,
  onUpdatePrefs,
  onClearStartupAudio,
  onImportStartupFile,
  onPreviewStartupAudio,
  onTriggerStartSequence,
  onCheckUpdate,
  onToast,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showDevicePicker, setShowDevicePicker] = useState(false);
  const [deviceFiles, setDeviceFiles] = useState<DeviceAudioFile[]>([]);
  const [pickingId, setPickingId] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const hasNativePicker = Boolean(getNativeBridge()?.pickAudioFileNative);
  const hasDeviceScanner = Boolean(getNativeBridge()?.listDeviceAudioFiles);

  const handleOpenDevicePicker = () => {
    const res = fetchDeviceAudioFiles();
    setDeviceFiles(res.files);
    setShowDevicePicker(true);
    if (res.files.length === 0) {
      onToast?.('No MP3 files found in device Music or Download folders');
    }
  };

  const handlePickDeviceStartupFile = (item: DeviceAudioFile) => {
    setPickingId(item.id);
    window.setTimeout(() => {
      const file = readDeviceAudioAsFile(item);
      setPickingId(null);
      if (file) {
        onImportStartupFile?.(file);
        setShowDevicePicker(false);
      } else {
        onToast?.(`Could not read "${item.name}"`);
      }
    }, 20);
  };

  const handleStartupNativeClick = (e: React.MouseEvent) => {
    if (hasNativePicker) {
      const ok = triggerNativeAudioPicker('startup');
      if (ok) {
        e.preventDefault();
        return;
      }
    }
  };

  const handleStartupDirectChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportStartupFile?.(file);
    }
    e.target.value = '';
  };

  const copySnippet = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  const handleCarPhotoChange = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdatePrefs({ ...prefs, customCarImage: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const kitFiles = [
    { id: 'gradle', filename: 'build.gradle.kts', content: BUILD_GRADLE_KTS, desc: 'ARMv7 armeabi-v7a ABI & SDK 26–33 for SC7731E' },
    { id: 'manifest', filename: 'AndroidManifest.xml', content: ANDROID_MANIFEST_XML, desc: 'Default HOME launcher & Topway TS7 ACC_ON receiver' },
    { id: 'main', filename: 'MainActivity.kt', content: MAIN_ACTIVITY_KT, desc: 'Immersive 1280×720 fullscreen & /sdcard/Music/startup.mp3' },
    { id: 'boot', filename: 'BootReceiver.kt', content: BOOT_RECEIVER_KT, desc: 'Auto-launches on BOOT_COMPLETED & TS7 ACC_ON' },
    { id: 'updater', filename: 'AutoUpdater.kt', content: AUTO_UPDATER_KT, desc: 'Automatic GitHub Releases APK downloader & updater' },
  ];

  const updateStatusLabel =
    updateState.status === 'checking'
      ? 'Checking GitHub for updates…'
      : updateState.status === 'updating'
      ? `Applying v${updateState.latestVersion || ''} automatically…`
      : updateState.status === 'offline'
      ? 'Offline · Will check automatically when connected'
      : updateState.status === 'error'
      ? updateState.error || 'Could not reach update server'
      : updateState.status === 'up-to-date'
      ? `Up to date${updateState.source ? ` (${updateState.source})` : ''}`
      : 'Automatic background check ready';

  return (
    <div className="h-full w-full overflow-y-auto cockpit-scroll px-5 py-5 lg:px-8 lg:py-6 flex flex-col gap-7">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#f4f7fb]">
            System & Boot Launcher
          </h1>
          <p className="text-xs text-white/55 mt-1">
            Startup MP3 automation, snow-globe preferences, and TS7 Android APK kit
          </p>
        </div>

        <button
          type="button"
          onClick={onTriggerStartSequence}
          className="min-h-[42px] px-4 rounded-xl bg-[#8fd0ff] hover:bg-[#a6daff] text-xs font-semibold text-[#05080d] cursor-pointer whitespace-nowrap"
        >
          Test car start
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Startup & Display Preferences */}
        <section className="flex flex-col gap-4">
          <h2 className="text-sm font-semibold text-[#f4f7fb]">Startup & Audio</h2>
          <div className="divide-y divide-white/[0.07] border-y border-white/[0.07]">
            <label className="flex items-center justify-between gap-4 py-3.5 cursor-pointer">
              <div>
                <div className="text-sm text-[#f4f7fb]">Auto-play start sound</div>
                <div className="text-xs text-white/45">
                  Plays right after the boot screen when the main menu opens
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.autoPlayOnStart}
                onChange={(e) =>
                  onUpdatePrefs({ ...prefs, autoPlayOnStart: e.target.checked })
                }
                className="w-5 h-5 accent-[#8fd0ff]"
              />
            </label>

            <label className="flex items-center justify-between gap-4 py-3.5 cursor-pointer">
              <div>
                <div className="text-sm text-[#f4f7fb]">Welcome chime fallback</div>
                <div className="text-xs text-white/45">Plays soft chord if no MP3 is imported yet</div>
              </div>
              <input
                type="checkbox"
                checked={prefs.playChimeIfNoMp3}
                onChange={(e) =>
                  onUpdatePrefs({ ...prefs, playChimeIfNoMp3: e.target.checked })
                }
                className="w-5 h-5 accent-[#8fd0ff]"
              />
            </label>

            <label className="flex items-center justify-between gap-4 py-3.5 cursor-pointer">
              <div>
                <div className="text-sm text-[#f4f7fb]">TS7 SC7731E Optimize</div>
                <div className="text-xs text-white/45">
                  Tuned for ARMv7 1280×720 GPU (lightweight DoF off, keeps 3D dome smooth)
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.ts7Optimized}
                onChange={(e) => {
                  const next = e.target.checked;
                  onUpdatePrefs({
                    ...prefs,
                    ts7Optimized: next,
                    globeRender: {
                      ...(prefs.globeRender || DEFAULT_GLOBE_RENDER),
                      depthOfField: !next,
                    },
                  });
                }}
                className="w-5 h-5 accent-[#8fd0ff]"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
              <div className="min-w-0">
                <div className="text-sm text-[#f4f7fb]">Auto-start sound</div>
                <div className="text-xs text-white/45">
                  Separate MP3 played on main menu (after boot screen, not in Music)
                </div>
              </div>

              {!startupAudio ? (
                <div className="flex items-center gap-2">
                  {hasDeviceScanner && (
                    <button
                      type="button"
                      onClick={handleOpenDevicePicker}
                      className="min-h-[40px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.12] text-xs font-medium text-[#f4f7fb] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <HardDrive className="w-3.5 h-3.5 text-[#8fd0ff]" />
                      <span>Browse</span>
                    </button>
                  )}
                  <div className="relative min-h-[40px] px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.14] text-xs font-medium text-[#f4f7fb] inline-flex items-center gap-2 cursor-pointer whitespace-nowrap select-none transition-colors overflow-hidden">
                    <FolderPlus className="w-3.5 h-3.5 text-[#8fd0ff] pointer-events-none" />
                    <span className="pointer-events-none">None imported</span>
                    <input
                      type="file"
                      accept="audio/*"
                      aria-label="Select auto-start sound MP3"
                      onClick={handleStartupNativeClick}
                      onChange={handleStartupDirectChange}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                    />
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 min-w-0 max-w-full">
                  <div className="min-w-0 text-right hidden sm:block max-w-[170px]">
                    <div className="text-xs font-medium text-[#f4f7fb] truncate">
                      {startupAudio.name}
                    </div>
                    <div className="text-[10px] font-mono text-white/45 tabular-nums truncate">
                      {startupAudio.duration > 0
                        ? `${formatDuration(startupAudio.duration)} · `
                        : ''}
                      {formatBytes(startupAudio.size)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onPreviewStartupAudio}
                    title={isStartupPreviewPlaying ? 'Stop preview' : 'Preview start sound'}
                    aria-label={isStartupPreviewPlaying ? 'Stop preview' : 'Preview start sound'}
                    className="w-10 h-10 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-[#8fd0ff] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                  >
                    {isStartupPreviewPlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current translate-x-0.5" />
                    )}
                  </button>
                  {hasDeviceScanner && (
                    <button
                      type="button"
                      onClick={handleOpenDevicePicker}
                      title="Browse device storage"
                      className="w-10 h-10 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-[#8fd0ff] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                    >
                      <HardDrive className="w-4 h-4" />
                    </button>
                  )}
                  <div className="relative min-h-[40px] px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.12] text-xs font-medium text-[#f4f7fb] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap select-none transition-colors shrink-0 overflow-hidden">
                    <Upload className="w-3.5 h-3.5 text-[#8fd0ff] pointer-events-none" />
                    <span className="pointer-events-none">Change</span>
                    <input
                      type="file"
                      accept="audio/*"
                      aria-label="Change auto-start sound MP3"
                      onClick={handleStartupNativeClick}
                      onChange={handleStartupDirectChange}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={onClearStartupAudio}
                    title="Remove start sound"
                    aria-label="Remove start sound"
                    className="w-10 h-10 rounded-xl bg-white/[0.05] hover:bg-red-500/20 text-white/55 hover:text-red-300 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {showDevicePicker && (
              <div className="py-3 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#8fd0ff]">
                    Select startup audio from device ({deviceFiles.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowDevicePicker(false)}
                    className="text-white/50 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="max-h-[180px] overflow-y-auto cockpit-scroll divide-y divide-white/[0.06] rounded-xl bg-white/[0.03] px-3">
                  {deviceFiles.length === 0 ? (
                    <div className="py-4 text-center text-xs text-white/45">
                      No audio files found in Music or Download folders.
                    </div>
                  ) : (
                    deviceFiles.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        disabled={pickingId === item.id}
                        onClick={() => handlePickDeviceStartupFile(item)}
                        className="w-full py-2 flex items-center justify-between gap-2 text-left hover:bg-white/[0.04] cursor-pointer"
                      >
                        <span className="text-xs text-[#f4f7fb] truncate">{item.name}</span>
                        <span className="text-[10px] font-mono text-[#8fd0ff] shrink-0">
                          {pickingId === item.id ? 'Saving…' : 'Use'}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <h2 className="text-sm font-semibold text-[#f4f7fb] pt-2">
            Half-Globe 3D Rendering
          </h2>
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['inverseKinematics', 'Inverse kinematics'],
                  ['gpuInstancing', 'GPU instancing'],
                  ['pbrMaterials', 'PBR materials'],
                  ['volumetricLighting', 'Volumetric lighting'],
                  ['magnusEffect', 'Magnus effect'],
                  ['depthOfField', 'Depth of field'],
                ] as Array<[keyof GlobeRenderSettings, string]>
              ).map(([key, label]) => {
                const current = prefs.globeRender || DEFAULT_GLOBE_RENDER;
                const enabled = current[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() =>
                      onUpdatePrefs({
                        ...prefs,
                        globeRender: { ...current, [key]: !enabled },
                      })
                    }
                    className={`min-h-[42px] px-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      enabled
                        ? 'bg-[#8fd0ff]/16 border-[#8fd0ff]/45 text-[#f4f7fb]'
                        : 'bg-white/[0.04] border-white/[0.08] text-white/50 hover:text-white/80'
                    }`}
                  >
                    <span className="truncate">{label}</span>
                    <span className="font-mono text-[10px] shrink-0">
                      {enabled ? 'On' : 'Off'}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-white/80">Navigation app</span>
              <div className="flex items-center bg-white/[0.05] rounded-xl p-1 gap-1">
                {(
                  [
                    ['google-maps', 'Google Maps'],
                    ['waze', 'Waze'],
                    ['magic-earth', 'Magic Earth'],
                    ['osmand', 'OsmAnd'],
                  ] as Array<[NavProvider, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onUpdatePrefs({ ...prefs, navProvider: id })}
                    className={`min-h-[36px] px-2.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                      prefs.navProvider === id
                        ? 'bg-[#8fd0ff] text-[#05080d]'
                        : 'text-white/60 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-white/80">Vehicle photo</span>
              <div className="flex items-center gap-2">
                <input
                  id="ignis-vehicle-photo-input"
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    handleCarPhotoChange(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <label
                  htmlFor="ignis-vehicle-photo-input"
                  role="button"
                  tabIndex={0}
                  className="min-h-[38px] px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] text-xs font-medium text-[#f4f7fb] inline-flex items-center gap-1.5 cursor-pointer select-none"
                >
                  <Upload className="w-3.5 h-3.5 text-[#8fd0ff]" />
                  <span>Change</span>
                </label>
                {prefs.customCarImage && (
                  <button
                    type="button"
                    onClick={() => onUpdatePrefs({ ...prefs, customCarImage: null })}
                    className="min-h-[38px] px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-xs text-white/65 cursor-pointer"
                  >
                    Default Camry
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Right column: Car Photo -> Head-Unit Hardware Profile -> Version & Automatic Updates -> Android APK kit */}
        <section className="flex flex-col gap-5">
          {/* Vehicle photo card matching main screen */}
          <div className="rounded-2xl bg-[#030304] border border-white/[0.08] overflow-hidden flex items-center justify-center px-3 py-2">
            <img
              src={prefs.customCarImage || CAR_PHOTO_SRC}
              alt={prefs.vehicleLabel || 'Vehicle preview'}
              className="w-full max-h-[170px] object-contain camry-stage-mask select-none"
            />
          </div>

          <div>
            <h2 className="text-sm font-semibold text-[#f4f7fb] mb-2">
              Head-Unit Hardware Profile
            </h2>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs border-y border-white/[0.07] py-3.5">
              <div>
                <div className="text-white/45">Internal storage</div>
                <div className="text-[#f4f7fb] font-mono tabular-nums">{HARDWARE_INFO.storage}</div>
              </div>
              <div>
                <div className="text-white/45">RAM</div>
                <div className="text-[#f4f7fb] font-mono tabular-nums">{HARDWARE_INFO.ram}</div>
              </div>
              <div>
                <div className="text-white/45">Positioning</div>
                <div className="text-[#f4f7fb]">{HARDWARE_INFO.positioning}</div>
              </div>
              <div>
                <div className="text-white/45">CPU / ABI</div>
                <div className="text-[#f4f7fb] truncate">{HARDWARE_INFO.cpu}</div>
              </div>
              <div>
                <div className="text-white/45">Sound processor</div>
                <div className="text-[#f4f7fb] font-mono">{HARDWARE_INFO.soundProcessor}</div>
              </div>
              <div>
                <div className="text-white/45">Radio module</div>
                <div className="text-[#f4f7fb]">{HARDWARE_INFO.radio}</div>
              </div>
              <div>
                <div className="text-white/45">Bluetooth information</div>
                <div className="text-[#f4f7fb]">{HARDWARE_INFO.bluetooth}</div>
              </div>
              <div>
                <div className="text-white/45">CAN version</div>
                <div className="text-[#f4f7fb]">{HARDWARE_INFO.canVersion}</div>
              </div>
              <div className="col-span-2">
                <div className="text-white/45">Baseband version</div>
                <div className="text-[#f4f7fb] font-mono text-[11px] break-all">
                  {HARDWARE_INFO.baseband}
                </div>
              </div>
              <div className="col-span-2">
                <div className="text-white/45">MCU version</div>
                <div className="text-[#f4f7fb] font-mono text-[11px]">{HARDWARE_INFO.mcu}</div>
              </div>
              <div>
                <div className="text-white/45">System version</div>
                <div className="text-[#f4f7fb] font-mono text-[11px] truncate">
                  {HARDWARE_INFO.systemVersion}
                </div>
              </div>
              <div>
                <div className="text-white/45">Screen resolution</div>
                <div className="text-[#f4f7fb] font-mono tabular-nums">
                  {HARDWARE_INFO.resolution}
                </div>
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-3 mb-2">
              <h2 className="text-sm font-semibold text-[#f4f7fb]">
                Version & Automatic Updates
              </h2>
              <span className="font-mono text-[11px] text-[#8fd0ff] tabular-nums">
                {formatVersionLabel(updateState.currentVersion, updateState.currentBuild)} · {APP_CHANNEL}
              </span>
            </div>

            <div className="flex flex-col gap-3 border-y border-white/[0.07] py-3.5 text-xs">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <div className="text-sm text-[#f4f7fb]">Auto-update from GitHub</div>
                  <div className="text-[11px] text-white/45 mt-0.5">{updateStatusLabel}</div>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.autoUpdateEnabled}
                  onChange={(e) =>
                    onUpdatePrefs({ ...prefs, autoUpdateEnabled: e.target.checked })
                  }
                  className="w-5 h-5 accent-[#8fd0ff] cursor-pointer shrink-0"
                />
              </label>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={prefs.githubRepo}
                  onChange={(e) =>
                    onUpdatePrefs({ ...prefs, githubRepo: e.target.value })
                  }
                  placeholder="owner/ignis-launcher (optional)"
                  aria-label="GitHub repository"
                  className="flex-1 min-h-[38px] px-3 rounded-xl bg-white/[0.05] border border-white/[0.08] text-xs font-mono text-[#f4f7fb] placeholder:text-white/30"
                />
                <button
                  type="button"
                  onClick={onCheckUpdate}
                  disabled={updateState.status === 'checking' || updateState.status === 'updating'}
                  className="min-h-[38px] px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] disabled:opacity-50 text-xs font-medium text-[#f4f7fb] whitespace-nowrap cursor-pointer"
                >
                  {updateState.status === 'checking' ? 'Checking…' : 'Check now'}
                </button>
              </div>

              {updateState.lastCheckedAt && (
                <div className="text-[11px] text-white/40 flex items-center justify-between gap-2">
                  <span>
                    Last checked{' '}
                    {new Date(updateState.lastCheckedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  {updateState.releaseNotes && (
                    <span className="truncate max-w-[230px]">{updateState.releaseNotes}</span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-[#f4f7fb] mb-1">
              Android Boot-Launcher Kit
            </h2>
            <p className="text-xs text-white/50 mb-3 leading-relaxed">
              Package this screen as your TS7 default Home app with ACC_ON auto-start and local
              <span className="font-mono text-white/75"> /sdcard/Music/startup.mp3</span> playback.
            </p>
            <div className="divide-y divide-white/[0.07] border-y border-white/[0.07]">
              {kitFiles.map((file) => (
                <div
                  key={file.id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-mono text-[#f4f7fb] truncate">
                      {file.filename}
                    </div>
                    <div className="text-[11px] text-white/45 truncate">{file.desc}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => copySnippet(file.id, file.content)}
                      className="min-h-[36px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs text-white/80 flex items-center gap-1 cursor-pointer"
                    >
                      {copiedId === file.id ? (
                        <Check className="w-3.5 h-3.5 text-[#8fd0ff]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedId === file.id ? 'Copied' : 'Copy'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadTextFile(file.filename, file.content)}
                      aria-label={`Download ${file.filename}`}
                      className="min-h-[36px] min-w-[36px] rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-white/80 flex items-center justify-center cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
