import React, { useEffect, useState } from 'react';
import {
  FolderPlus,
  Play,
  Pause,
  Star,
  Trash2,
  Music2,
  Volume2,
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
  onAddFiles: (files: FileList | File[]) => void;
  onSelectTrack: (track: StoredTrack) => void;
  onSetStartupTrack: (id: string) => void;
  onDeleteTrack: (id: string) => void;
  onToggleAutoPlay: (enabled: boolean) => void;
  onOpenFilePicker: () => void;
}

export const MusicView: React.FC<MusicViewProps> = ({
  tracks,
  currentTrackId,
  startupTrackId,
  autoPlayOnStart,
  isPlaying,
  onAddFiles,
  onSelectTrack,
  onSetStartupTrack,
  onDeleteTrack,
  onToggleAutoPlay,
  onOpenFilePicker,
}) => {
  const [dragging, setDragging] = useState(false);
  const [spectrum, setSpectrum] = useState<number[]>(() => Array(24).fill(0.08));

  useEffect(() => {
    if (!isPlaying) {
      setSpectrum(Array(24).fill(0.08));
      return;
    }
    const id = window.setInterval(() => {
      setSpectrum(audioEngine.getSpectrum(24));
    }, 80);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onAddFiles(e.dataTransfer.files);
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={`h-full w-full overflow-y-auto cockpit-scroll px-5 py-5 lg:px-8 lg:py-6 flex flex-col gap-5 transition-colors ${
        dragging ? 'bg-[#8fd0ff]/[0.05]' : ''
      }`}
    >
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#f4f7fb]">
            Device MP3 Library
          </h1>
          <p className="text-xs text-white/55 mt-1">
            {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'} stored locally on this device ·
            Persists when the car restarts
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onToggleAutoPlay(!autoPlayOnStart)}
            className={`min-h-[44px] px-3.5 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              autoPlayOnStart
                ? 'bg-white/[0.12] text-[#8fd0ff]'
                : 'bg-white/[0.05] text-white/55 hover:text-white'
            }`}
          >
            Auto-play on start: {autoPlayOnStart ? 'On' : 'Off'}
          </button>

          <button
            type="button"
            onClick={onOpenFilePicker}
            className="min-h-[44px] px-4 rounded-xl bg-[#8fd0ff] hover:bg-[#a6daff] text-xs font-semibold text-[#05080d] flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <FolderPlus className="w-4 h-4" />
            <span>Import MP3 files</span>
          </button>
        </div>
      </div>

      {/* Live audio spectrum strip */}
      <div className="h-[58px] w-full flex items-end justify-between gap-1.5 px-1">
        {spectrum.map((v, idx) => (
          <div
            key={idx}
            className="flex-1 rounded-t-full bg-[#8fd0ff]/65 origin-bottom transition-transform duration-75"
            style={{
              height: '46px',
              transform: `scaleY(${Math.max(0.08, v)})`,
            }}
          />
        ))}
      </div>

      {tracks.length === 0 ? (
        <div className="flex-1 min-h-[220px] rounded-2xl border border-dashed border-white/[0.16] flex flex-col items-center justify-center text-center px-6 py-10 gap-3">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.06] flex items-center justify-center text-[#8fd0ff]">
            <Music2 className="w-6 h-6" />
          </div>
          <div className="text-base font-medium text-[#f4f7fb]">
            Add MP3 files from your car storage
          </div>
          <p className="text-xs text-white/50 max-w-md leading-relaxed">
            Choose any .mp3, .m4a, .wav, or .flac files stored on the device. The selected startup
            track saves locally and plays automatically whenever Ignis Launcher starts.
          </p>
          <button
            type="button"
            onClick={onOpenFilePicker}
            className="mt-2 min-h-[46px] px-5 rounded-xl bg-[#f4f7fb] text-[#05080d] text-xs font-semibold hover:bg-white transition-colors cursor-pointer"
          >
            Select MP3 from device
          </button>
        </div>
      ) : (
        <div className="divide-y divide-white/[0.07] border-y border-white/[0.07]">
          {tracks.map((track, idx) => {
            const isCurrent = track.id === currentTrackId;
            const isStartup =
              startupTrackId === track.id || (!startupTrackId && idx === 0);
            return (
              <div
                key={track.id}
                className={`flex items-center justify-between gap-3 py-3 px-2 rounded-lg transition-colors ${
                  isCurrent ? 'bg-white/[0.06]' : 'hover:bg-white/[0.03]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectTrack(track)}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                      isCurrent
                        ? 'bg-[#8fd0ff] text-[#05080d]'
                        : 'bg-white/[0.06] text-white/75'
                    }`}
                  >
                    {isCurrent && isPlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : isCurrent ? (
                      <Volume2 className="w-4 h-4" />
                    ) : (
                      <Play className="w-4 h-4 ml-0.5" />
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#f4f7fb] truncate">
                      {track.name}
                    </div>
                    <div className="text-xs text-white/50 truncate font-mono tabular-nums">
                      {track.artist} · {formatDuration(track.duration)} · {formatBytes(track.size)}
                      {isStartup ? ' · Startup sound' : ''}
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSetStartupTrack(track.id)}
                    title={isStartup ? 'Selected as startup audio' : 'Use as car startup audio'}
                    aria-label="Set as startup MP3"
                    className={`min-h-[42px] px-3 rounded-xl flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      isStartup
                        ? 'bg-[#e2a458]/20 text-[#e2a458]'
                        : 'bg-white/[0.05] text-white/60 hover:text-white'
                    }`}
                  >
                    <Star className={`w-3.5 h-3.5 ${isStartup ? 'fill-current' : ''}`} />
                    <span className="hidden sm:inline">
                      {isStartup ? 'Startup' : 'Set startup'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteTrack(track.id)}
                    title="Remove track"
                    aria-label={`Remove ${track.name}`}
                    className="min-h-[42px] min-w-[42px] rounded-xl bg-white/[0.04] hover:bg-red-500/20 text-white/50 hover:text-red-300 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
