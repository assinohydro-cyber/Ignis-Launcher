import React, { useEffect, useMemo, useState } from 'react';
import {
  Disc3,
  FolderPlus,
  HardDrive,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { StoredTrack } from '../types/launcher';
import { formatBytes, formatDuration } from '../utils/mp3Store';
import { audioEngine } from '../utils/audioEngine';
import {
  DeviceAudioFile,
  fetchDeviceAudioFiles,
  getNativeBridge,
  readDeviceAudioAsFile,
  triggerNativeAudioPicker,
} from '../utils/carBridge';

interface MusicViewProps {
  tracks: StoredTrack[];
  currentTrackId: string | null;
  isPlaying: boolean;
  currentTime?: number;
  duration?: number;
  muted?: boolean;
  volume?: number;
  fileInputId?: string;
  onAddFiles: (files: FileList | File[]) => void;
  onSelectTrack: (track: StoredTrack) => void;
  onDeleteTrack: (id: string) => void;
  onTogglePlay?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onSeek?: (seconds: number) => void;
  onToggleMute?: () => void;
  onVolumeChange?: (vol: number) => void;
  onToast?: (msg: string) => void;
}

export const MusicView: React.FC<MusicViewProps> = ({
  tracks,
  currentTrackId,
  isPlaying,
  currentTime = 0,
  duration = 0,
  muted = false,
  volume = 0.72,
  onAddFiles,
  onSelectTrack,
  onDeleteTrack,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onToggleMute,
  onVolumeChange,
  onToast,
}) => {
  const [dragging, setDragging] = useState(false);
  const [search, setSearch] = useState('');
  const [spectrum, setSpectrum] = useState<number[]>(() => Array(28).fill(0.08));
  const [showDeviceDrawer, setShowDeviceDrawer] = useState(false);
  const [deviceFiles, setDeviceFiles] = useState<DeviceAudioFile[]>([]);
  const [importingId, setImportingId] = useState<string | null>(null);
  const hasNativePicker = Boolean(getNativeBridge()?.pickAudioFileNative);
  const hasDeviceScanner = Boolean(getNativeBridge()?.listDeviceAudioFiles);

  const currentTrack = useMemo(
    () => tracks.find((t) => t.id === currentTrackId) || tracks[0] || null,
    [tracks, currentTrackId]
  );

  const filteredTracks = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q)
    );
  }, [tracks, search]);

  useEffect(() => {
    if (!isPlaying) {
      setSpectrum(Array(28).fill(0.08));
      return;
    }
    const id = window.setInterval(() => {
      setSpectrum(audioEngine.getSpectrum(28));
    }, 75);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  const handleScanDeviceStorage = () => {
    const res = fetchDeviceAudioFiles();
    setDeviceFiles(res.files);
    setShowDeviceDrawer(true);
    if (res.files.length === 0) {
      onToast?.('No MP3 files found in device Music or Download folders');
    }
  };

  const handleImportDeviceFile = (item: DeviceAudioFile) => {
    setImportingId(item.id);
    window.setTimeout(() => {
      const file = readDeviceAudioAsFile(item);
      setImportingId(null);
      if (file) {
        onAddFiles([file]);
      } else {
        onToast?.(`Could not read "${item.name}"`);
      }
    }, 20);
  };

  const handleNativePickClick = (e: React.MouseEvent) => {
    if (hasNativePicker) {
      const ok = triggerNativeAudioPicker('music');
      if (ok) {
        e.preventDefault();
        return;
      }
    }
  };

  const handleDirectInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onAddFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onAddFiles(e.dataTransfer.files);
    }
  };

  const safeDuration = Math.max(duration || currentTrack?.duration || 0, 0);
  const progressPct =
    safeDuration > 0 ? Math.min(100, Math.max(0, (currentTime / safeDuration) * 100)) : 0;

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={`h-full w-full overflow-hidden px-5 py-4 lg:px-7 lg:py-5 flex flex-col gap-4 transition-colors ${
        dragging ? 'bg-[#7ec5e2]/[0.06]' : ''
      }`}
    >
      {/* Top minimal header */}
      <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-baseline gap-3 min-w-0">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#f4f7fb]">
            Music
          </h1>
          <span className="text-xs text-white/45 font-mono tabular-nums truncate">
            {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'}
            <span aria-hidden="true"> · </span>
            Local MP3 storage
          </span>
        </div>

        <div className="flex items-center gap-2">
          {hasDeviceScanner && (
            <button
              type="button"
              onClick={handleScanDeviceStorage}
              className="min-h-[42px] px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.12] text-[#f4f7fb] text-xs font-medium flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors"
            >
              <HardDrive className="w-4 h-4 text-[#8fd0ff]" />
              <span>Device Storage</span>
            </button>
          )}

          {/* Direct overlaid file input so taps always hit the native input without htmlFor/sr-only quirks */}
          <div className="relative inline-flex items-center justify-center min-h-[42px] px-4 rounded-xl bg-[#dfe3e8] hover:bg-white text-[#121418] text-xs font-semibold gap-2 cursor-pointer whitespace-nowrap transition-colors select-none overflow-hidden">
            <FolderPlus className="w-4 h-4 pointer-events-none" />
            <span className="pointer-events-none">Import MP3</span>
            <input
              type="file"
              accept="audio/*"
              multiple
              aria-label="Import MP3 audio files"
              onClick={handleNativePickClick}
              onChange={handleDirectInputChange}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
            />
          </div>
        </div>
      </div>

      {/* Inline native device storage browser when opened on the Android head unit */}
      {showDeviceDrawer && (
        <div className="rounded-2xl bg-[#10141c]/95 border border-white/[0.12] p-4 flex flex-col gap-3 max-h-[260px] shrink-0">
          <div className="flex items-center justify-between gap-3">
            <div className="text-xs font-semibold text-[#f4f7fb] flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-[#8fd0ff]" />
              <span>Head-Unit Audio Files ({deviceFiles.length})</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleScanDeviceStorage}
                className="min-h-[32px] px-2.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-xs text-white/80 flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Rescan</span>
              </button>
              <button
                type="button"
                onClick={() => setShowDeviceDrawer(false)}
                aria-label="Close device storage list"
                className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-white/70 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="overflow-y-auto cockpit-scroll divide-y divide-white/[0.06]">
            {deviceFiles.length === 0 ? (
              <div className="py-5 text-center text-xs text-white/50">
                No MP3, M4A, WAV, or FLAC files detected in local storage. Copy songs into the
                head unit&apos;s Music or Download folder and tap Rescan.
              </div>
            ) : (
              deviceFiles.map((item) => (
                <div key={item.id} className="py-2 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#f4f7fb] truncate">{item.name}</div>
                    <div className="text-[10px] font-mono text-white/45 truncate">
                      {item.folder ? `${item.folder} · ` : ''}
                      {item.durationSec > 0 ? `${formatDuration(item.durationSec)} · ` : ''}
                      {formatBytes(item.size)}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={importingId === item.id}
                    onClick={() => handleImportDeviceFile(item)}
                    className="min-h-[34px] px-3 rounded-lg bg-[#8fd0ff]/20 hover:bg-[#8fd0ff]/35 disabled:opacity-50 text-[#8fd0ff] text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{importingId === item.id ? 'Adding…' : 'Add'}</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Main 2-column car audio stage */}
      {tracks.length === 0 ? (
        <div className="flex-1 min-h-0 rounded-[28px] bg-white/[0.03] border border-dashed border-white/[0.14] flex flex-col items-center justify-center text-center px-6 py-10 gap-4">
          <div className="w-16 h-16 rounded-full bg-white/[0.06] text-[#8fd0ff] flex items-center justify-center">
            <Disc3 className="w-8 h-8" />
          </div>
          <div className="space-y-1.5 max-w-md">
            <div className="font-display text-xl font-medium text-[#f4f7fb]">
              Your car library is empty
            </div>
            <p className="text-xs text-white/50 leading-relaxed">
              Import .mp3, .m4a, .wav, or .flac files stored on this head unit to build your music
              library. To pick an auto-start sound, open Settings.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 mt-1">
            <div className="relative min-h-[48px] px-6 rounded-2xl bg-[#dfe3e8] hover:bg-white text-[#121418] text-sm font-semibold inline-flex items-center justify-center transition-colors cursor-pointer select-none overflow-hidden">
              <span className="pointer-events-none">Select audio files</span>
              <input
                type="file"
                accept="audio/*"
                multiple
                aria-label="Select audio files from storage"
                onClick={handleNativePickClick}
                onChange={handleDirectInputChange}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
              />
            </div>

            {hasDeviceScanner && (
              <button
                type="button"
                onClick={handleScanDeviceStorage}
                className="min-h-[48px] px-5 rounded-2xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.12] text-[#f4f7fb] text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <HardDrive className="w-4 h-4 text-[#8fd0ff]" />
                <span>Scan Device Storage</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-5 overflow-y-auto lg:overflow-hidden cockpit-scroll pb-2">
          {/* Left Hero Stage: Now Playing */}
          <section className="lg:col-span-5 rounded-[28px] bg-gradient-to-b from-white/[0.065] to-white/[0.025] border border-white/[0.08] p-5 lg:p-6 flex flex-col justify-between gap-4 min-h-0">
            {/* Vinyl / frosted glass disc + track title */}
            <div className="flex flex-col items-center text-center gap-3.5 min-w-0">
              <div className="relative w-[132px] h-[132px] lg:w-[152px] lg:h-[152px] rounded-full flex items-center justify-center shrink-0">
                <div
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full transition-opacity duration-500"
                  style={{
                    opacity: isPlaying ? 0.85 : 0.28,
                    background:
                      'radial-gradient(circle, rgba(126,197,226,0.28) 0%, rgba(126,197,226,0.06) 58%, transparent 74%)',
                  }}
                />
                <div
                  className={`relative w-[112px] h-[112px] lg:w-[128px] lg:h-[128px] rounded-full flex items-center justify-center border border-white/[0.14] shadow-[0_18px_42px_rgba(0,0,0,0.58)] ${
                    isPlaying ? 'animate-[spin_10s_linear_infinite]' : ''
                  }`}
                  style={{
                    background:
                      'repeating-radial-gradient(circle at center, #1c222b 0px, #1c222b 2px, #11151b 3px, #11151b 6px)',
                  }}
                >
                  <div className="w-[46px] h-[46px] rounded-full bg-gradient-to-br from-[#8fd0ff] via-[#3c8dad] to-[#193b52] border border-white/25 flex items-center justify-center shadow-inner">
                    <div className="w-3.5 h-3.5 rounded-full bg-[#0e1116]" />
                  </div>
                </div>
              </div>

              <div className="w-full min-w-0 space-y-1">
                <h2 className="font-display text-lg lg:text-xl font-semibold text-[#f4f7fb] truncate">
                  {currentTrack?.name || 'No track selected'}
                </h2>
                <div className="text-xs text-white/50 truncate">
                  <span>{currentTrack?.artist || 'Local Audio'}</span>
                  {currentTrack && (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums">{formatBytes(currentTrack.size)}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Live audio spectrum */}
            <div
              aria-hidden="true"
              className="h-[34px] w-full flex items-end justify-center gap-[3px] px-2"
            >
              {spectrum.map((v, idx) => (
                <div
                  key={idx}
                  className="flex-1 max-w-[6px] rounded-full bg-gradient-to-t from-[#3c8dad]/60 to-[#9ee0ff] origin-bottom transition-transform duration-75"
                  style={{
                    height: '30px',
                    opacity: isPlaying ? 0.92 : 0.25,
                    transform: `scaleY(${Math.max(0.12, v)})`,
                  }}
                />
              ))}
            </div>

            {/* Progress scrubber */}
            <div className="space-y-1.5">
              <div className="relative h-6 flex items-center">
                <div className="w-full h-1.5 rounded-full bg-white/[0.1] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#5cb2d6] to-[#a6e3ff]"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={safeDuration || 100}
                  step={0.1}
                  value={Math.min(currentTime, safeDuration || 100)}
                  onChange={(e) => onSeek?.(Number(e.target.value))}
                  aria-label="Seek track position"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-white/45">
                <span>{formatDuration(currentTime)}</span>
                <span>{formatDuration(safeDuration)}</span>
              </div>
            </div>

            {/* Large driving-safe transport controls */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  muted
                    ? 'bg-red-500/18 text-red-300'
                    : 'bg-white/[0.06] hover:bg-white/[0.12] text-white/75 hover:text-white'
                }`}
              >
                {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              </button>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onPrev}
                  aria-label="Previous track"
                  className="w-12 h-12 rounded-full bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 text-[#f4f7fb] flex items-center justify-center transition-all cursor-pointer"
                >
                  <SkipBack className="w-5 h-5 fill-current" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (onTogglePlay) onTogglePlay();
                    else if (currentTrack) onSelectTrack(currentTrack);
                  }}
                  aria-label={isPlaying ? 'Pause music' : 'Play music'}
                  className="w-[62px] h-[62px] rounded-full bg-[#dfe3e8] hover:bg-white active:scale-95 text-[#111418] flex items-center justify-center shadow-[0_10px_28px_rgba(0,0,0,0.45)] transition-all cursor-pointer"
                >
                  {isPlaying ? (
                    <Pause className="w-6 h-6 fill-current" />
                  ) : (
                    <Play className="w-6 h-6 fill-current translate-x-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={onNext}
                  aria-label="Next track"
                  className="w-12 h-12 rounded-full bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 text-[#f4f7fb] flex items-center justify-center transition-all cursor-pointer"
                >
                  <SkipForward className="w-5 h-5 fill-current" />
                </button>
              </div>

              {onVolumeChange ? (
                <div className="hidden sm:flex items-center w-[74px]">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={muted ? 0 : volume}
                    onChange={(e) => onVolumeChange(Number(e.target.value))}
                    aria-label="Volume"
                    className="w-full accent-[#8fd0ff] cursor-pointer h-1"
                  />
                </div>
              ) : (
                <div className="w-11" />
              )}
            </div>
          </section>

          {/* Right Library Panel */}
          <section className="lg:col-span-7 flex flex-col min-h-0 gap-3">
            <div className="flex items-center justify-between gap-3 shrink-0 px-1">
              <span className="text-xs font-medium text-white/50">
                Library queue
              </span>
              {tracks.length > 3 && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-white/40 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter tracks..."
                    className="h-[36px] w-[180px] pl-8 pr-7 rounded-xl bg-white/[0.06] border border-white/[0.08] text-xs text-[#f4f7fb] placeholder:text-white/40 focus:outline-none focus:border-[#8fd0ff]/60"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      aria-label="Clear filter"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-white/45 hover:text-white cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto cockpit-scroll divide-y divide-white/[0.06] border-t border-white/[0.06] pr-1">
              {filteredTracks.map((track) => {
                const isCurrent = track.id === currentTrackId;
                return (
                  <div
                    key={track.id}
                    className={`flex items-center justify-between gap-3 py-2.5 px-2.5 rounded-xl transition-colors ${
                      isCurrent ? 'bg-white/[0.07]' : 'hover:bg-white/[0.035]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectTrack(track)}
                      className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div
                        className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                          isCurrent
                            ? 'bg-[#dfe3e8] text-[#111418]'
                            : 'bg-white/[0.06] text-white/70'
                        }`}
                      >
                        {isCurrent && isPlaying ? (
                          <Pause className="w-4 h-4 fill-current" />
                        ) : (
                          <Play className="w-4 h-4 fill-current translate-x-0.5" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-sm font-medium truncate ${
                            isCurrent ? 'text-[#f4f7fb]' : 'text-[#f4f7fb]/88'
                          }`}
                        >
                          {track.name}
                        </div>
                        <div className="text-xs text-white/45 truncate mt-0.5">
                          <span>{track.artist}</span>
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono tabular-nums">
                            {formatDuration(track.duration)}
                          </span>
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onDeleteTrack(track.id)}
                        title="Remove track"
                        aria-label={`Remove ${track.name}`}
                        className="w-10 h-10 rounded-xl bg-transparent hover:bg-red-500/18 text-white/40 hover:text-red-300 flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}

              {filteredTracks.length === 0 && (
                <div className="py-10 text-center text-xs text-white/45">
                  No tracks matching &ldquo;{search}&rdquo;
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
