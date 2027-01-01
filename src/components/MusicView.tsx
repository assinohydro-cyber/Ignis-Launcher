import React, { useEffect, useMemo, useState } from 'react';
import {
  Disc3,
  FolderPlus,
  Pause,
  Play,
  Search,
  SkipBack,
  SkipForward,
  Star,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { StoredTrack } from '../types/launcher';
import { formatBytes, formatDuration } from '../utils/mp3Store';
import { audioEngine } from '../utils/audioEngine';

interface MusicViewProps {
  tracks: StoredTrack[];
  currentTrackId: string | null;
  startupTrackId: string | null;
  autoPlayOnStart: boolean;
  isPlaying: boolean;
  currentTime?: number;
  duration?: number;
  muted?: boolean;
  volume?: number;
  onAddFiles: (files: FileList | File[]) => void;
  onSelectTrack: (track: StoredTrack) => void;
  onSetStartupTrack: (id: string) => void;
  onDeleteTrack: (id: string) => void;
  onToggleAutoPlay: (enabled: boolean) => void;
  onOpenFilePicker: () => void;
  onTogglePlay?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onSeek?: (seconds: number) => void;
  onToggleMute?: () => void;
  onVolumeChange?: (vol: number) => void;
}

export const MusicView: React.FC<MusicViewProps> = ({
  tracks,
  currentTrackId,
  startupTrackId,
  autoPlayOnStart,
  isPlaying,
  currentTime = 0,
  duration = 0,
  muted = false,
  volume = 0.72,
  onAddFiles,
  onSelectTrack,
  onSetStartupTrack,
  onDeleteTrack,
  onToggleAutoPlay,
  onOpenFilePicker,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onToggleMute,
  onVolumeChange,
}) => {
  const [dragging, setDragging] = useState(false);
  const [search, setSearch] = useState('');
  const [spectrum, setSpectrum] = useState<number[]>(() => Array(28).fill(0.08));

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

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onToggleAutoPlay(!autoPlayOnStart)}
            className={`min-h-[42px] px-4 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              autoPlayOnStart
                ? 'bg-[#7ec5e2]/16 text-[#8fd0ff]'
                : 'bg-white/[0.06] text-white/55 hover:text-white'
            }`}
          >
            Auto-start {autoPlayOnStart ? 'On' : 'Off'}
          </button>

          <button
            type="button"
            onClick={onOpenFilePicker}
            className="min-h-[42px] px-4 rounded-xl bg-[#dfe3e8] hover:bg-white text-[#121418] text-xs font-semibold flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors"
          >
            <FolderPlus className="w-4 h-4" />
            <span>Import MP3</span>
          </button>
        </div>
      </div>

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
              Import .mp3, .m4a, .wav, or .flac files stored on this head unit. Your chosen startup
              track saves locally and plays automatically when the car starts.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenFilePicker}
            className="mt-1 min-h-[48px] px-6 rounded-2xl bg-[#dfe3e8] hover:bg-white text-[#121418] text-sm font-semibold transition-colors cursor-pointer"
          >
            Select audio files
          </button>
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
              {filteredTracks.map((track, idx) => {
                const isCurrent = track.id === currentTrackId;
                const isStartup =
                  startupTrackId === track.id || (!startupTrackId && idx === 0);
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
                          {isStartup && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="text-[#e8b670]">Startup</span>
                            </>
                          )}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSetStartupTrack(track.id)}
                        title={isStartup ? 'Car startup track' : 'Set as car startup track'}
                        aria-label={`Set ${track.name} as startup track`}
                        className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                          isStartup
                            ? 'bg-[#e2a458]/18 text-[#e8b670]'
                            : 'bg-transparent hover:bg-white/[0.07] text-white/45 hover:text-white'
                        }`}
                      >
                        <Star className={`w-4 h-4 ${isStartup ? 'fill-current' : ''}`} />
                      </button>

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
