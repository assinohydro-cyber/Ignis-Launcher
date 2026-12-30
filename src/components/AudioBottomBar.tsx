import React, { useEffect, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  FolderPlus,
} from 'lucide-react';
import { StoredTrack } from '../types/launcher';
import { audioEngine } from '../utils/audioEngine';
import { formatDuration } from '../utils/mp3Store';

interface AudioBottomBarProps {
  currentTrack: StoredTrack | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onAddFilesClick: () => void;
  onOpenMusic: () => void;
}

export const AudioBottomBar: React.FC<AudioBottomBarProps> = ({
  currentTrack,
  isPlaying,
  currentTime,
  duration,
  volume,
  muted,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onAddFilesClick,
  onOpenMusic,
}) => {
  const [bars, setBars] = useState<number[]>(() => Array(10).fill(0.12));

  useEffect(() => {
    if (!isPlaying) {
      setBars(Array(10).fill(0.12));
      return;
    }
    const id = window.setInterval(() => {
      setBars(audioEngine.getSpectrum(10));
    }, 90);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  const effectiveDuration = duration > 0 ? duration : currentTrack?.duration || 0;

  return (
    <div className="w-full h-[76px] shrink-0 border-t border-white/[0.08] bg-[#06080c]/92 backdrop-blur-md px-4 lg:px-6 flex items-center justify-between gap-4">
      {/* Track summary */}
      <button
        type="button"
        onClick={onOpenMusic}
        className="flex items-center gap-3 min-w-0 flex-1 max-w-[300px] text-left cursor-pointer group"
      >
        <div className="w-10 h-10 rounded-xl bg-white/[0.06] flex items-end justify-center gap-[2px] pb-2.5 px-1.5 shrink-0">
          {bars.slice(0, 5).map((val, i) => (
            <span
              key={i}
              className="w-[3px] rounded-full bg-[#8fd0ff] transition-transform duration-100 origin-bottom"
              style={{
                height: '18px',
                transform: `scaleY(${Math.max(0.16, val)})`,
              }}
            />
          ))}
        </div>
        <div className="min-w-0">
          <div className="text-sm font-medium text-[#f4f7fb] truncate group-hover:text-[#8fd0ff] transition-colors">
            {currentTrack ? currentTrack.name : 'No MP3 loaded yet'}
          </div>
          <div className="text-[11px] text-white/50 truncate">
            {currentTrack
              ? `${currentTrack.artist} · ${formatDuration(currentTime)} / ${formatDuration(
                  effectiveDuration
                )}`
              : 'Add device MP3 for car startup'}
          </div>
        </div>
      </button>

      {/* Transport controls + timeline scrubber */}
      <div className="flex flex-col items-center justify-center flex-1 max-w-[420px] gap-1.5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onPrev}
            aria-label="Previous track"
            className="min-w-[40px] min-h-[40px] rounded-full hover:bg-white/[0.08] text-white/75 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <SkipBack className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
            className="min-w-[44px] min-h-[44px] rounded-full bg-[#f4f7fb] hover:bg-white text-[#05070b] flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
          >
            {isPlaying ? (
              <Pause className="w-5 h-5 fill-current" />
            ) : (
              <Play className="w-5 h-5 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            aria-label="Next track"
            className="min-w-[40px] min-h-[40px] rounded-full hover:bg-white/[0.08] text-white/75 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <SkipForward className="w-4 h-4" />
          </button>
        </div>

        <input
          type="range"
          min={0}
          max={Math.max(1, effectiveDuration)}
          step={0.1}
          value={Math.min(currentTime, Math.max(1, effectiveDuration))}
          onChange={(e) => onSeek(Number(e.target.value))}
          disabled={!currentTrack}
          aria-label="Track position"
          className="car-slider w-full disabled:opacity-35"
        />
      </div>

      {/* Right actions: Add MP3 + Volume */}
      <div className="hidden sm:flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={onAddFilesClick}
          className="min-h-[40px] px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] text-xs font-medium text-[#f4f7fb] flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
        >
          <FolderPlus className="w-3.5 h-3.5 text-[#8fd0ff]" />
          <span>Add MP3</span>
        </button>

        <div className="flex items-center gap-2 w-[112px]">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="text-white/70 hover:text-white transition-colors cursor-pointer"
          >
            {muted || volume === 0 ? (
              <VolumeX className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={muted ? 0 : volume}
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            aria-label="Master volume"
            className="car-slider w-full"
          />
        </div>
      </div>
    </div>
  );
};
