import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  ExternalLink,
  Link2,
  Music2,
  Pause,
  Phone,
  Play,
  Plus,
  Radio,
  Settings,
  SlidersHorizontal,
  Tv,
  X,
} from 'lucide-react';
import { LauncherTab, StoredTrack } from '../types/launcher';

interface KidsVideoPreset {
  id: string;
  label: string;
  kind: 'video' | 'playlist';
  videoId: string;
  custom?: boolean;
}

const CUSTOM_KIDS_KEY = 'ignis-yt-kids-custom-v1';

// Real, verified official kid-safe YouTube video IDs
const DEFAULT_KIDS_VIDEOS: KidsVideoPreset[] = [
  { id: 'bluey-school', label: 'Bluey · School', kind: 'video', videoId: 'n3mWrMectwA' },
  { id: 'bluey-fairies', label: 'Bluey · Fairies', kind: 'video', videoId: 'qUdFEfTPnJE' },
  { id: 'bluey-movies', label: 'Bluey · Movies', kind: 'video', videoId: 'b7TBaxt098M' },
  { id: 'bluey-cubby', label: 'Bluey · Cubby', kind: 'video', videoId: 'bqtUbBtZhN8' },
  { id: 'super-simple', label: 'Super Simple', kind: 'video', videoId: 'jZnBNf0GJyU' },
];

function parseYouTubeUrl(raw: string): { kind: 'video' | 'playlist'; videoId: string } | null {
  const input = raw.trim();
  if (!input) return null;

  // Bare 11-char video ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(input)) {
    return { kind: 'video', videoId: input };
  }

  try {
    const withProto = /^https?:\/\//i.test(input) ? input : `https://${input}`;
    const url = new URL(withProto);
    const host = url.hostname.replace(/^www\./i, '').toLowerCase();

    if (host === 'youtu.be') {
      const id = url.pathname.replace(/^\//, '').split('/')[0];
      if (id && /^[a-zA-Z0-9_-]{11}$/.test(id)) {
        return { kind: 'video', videoId: id };
      }
    }

    if (host.includes('youtube.com') || host.includes('youtubekids.com') || host.includes('youtube-nocookie.com')) {
      const listId = url.searchParams.get('list');
      const vId = url.searchParams.get('v');
      if (vId && /^[a-zA-Z0-9_-]{11}$/.test(vId)) {
        return { kind: 'video', videoId: vId };
      }
      if (listId && /^[a-zA-Z0-9_-]{10,}$/.test(listId)) {
        return { kind: 'playlist', videoId: listId };
      }
      const embedMatch = url.pathname.match(/\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]{11})/);
      if (embedMatch?.[1]) {
        return { kind: 'video', videoId: embedMatch[1] };
      }
    }
  } catch {
    return null;
  }

  return null;
}

function buildEmbedUrl(item: KidsVideoPreset): string {
  if (item.kind === 'playlist') {
    return `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(
      item.videoId
    )}&rel=0&modestbranding=1&playsinline=1`;
  }
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
    item.videoId
  )}?rel=0&modestbranding=1&playsinline=1`;
}

function loadCustomVideos(): KidsVideoPreset[] {
  try {
    const raw = localStorage.getItem(CUSTOM_KIDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

interface AppsKidsWidgetProps {
  currentTrack: StoredTrack | null;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onSelectTab: (tab: LauncherTab | 'apps') => void;
  onToast?: (msg: string) => void;
}

export const AppsKidsWidget: React.FC<AppsKidsWidgetProps> = ({
  currentTrack,
  isPlaying,
  onTogglePlay,
  onSelectTab,
  onToast,
}) => {
  const [page, setPage] = useState<'apps' | 'kids'>('apps');
  const [customVideos, setCustomVideos] = useState<KidsVideoPreset[]>(loadCustomVideos);
  const allVideos = [...customVideos, ...DEFAULT_KIDS_VIDEOS];
  const [selectedId, setSelectedId] = useState<string>(DEFAULT_KIDS_VIDEOS[0].id);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkDraft, setLinkDraft] = useState('');
  const [dragOffset, setDragOffset] = useState(0);

  const swipeRef = useRef<{ active: boolean; startX: number; startY: number }>({
    active: false,
    startX: 0,
    startY: 0,
  });

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_KIDS_KEY, JSON.stringify(customVideos));
    } catch {
      // Ignore storage errors
    }
  }, [customVideos]);

  const activeVideo = allVideos.find((v) => v.id === selectedId) || allVideos[0];

  const togglePage = () => {
    setPage((prev) => (prev === 'apps' ? 'kids' : 'apps'));
    setShowLinkInput(false);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Do not hijack taps inside text input
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT') return;
    swipeRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!swipeRef.current.active) return;
    const dx = e.clientX - swipeRef.current.startX;
    const dy = e.clientY - swipeRef.current.startY;
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 10) {
      setDragOffset(Math.max(-44, Math.min(44, dx * 0.45)));
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!swipeRef.current.active) return;
    const dx = e.clientX - swipeRef.current.startX;
    const dy = e.clientY - swipeRef.current.startY;
    swipeRef.current.active = false;
    setDragOffset(0);

    // Swipe either left OR right flips cleanly between Most Used Apps and YouTube Kids
    if (Math.abs(dx) >= 44 && Math.abs(dx) > Math.abs(dy) * 1.15) {
      togglePage();
    }
  };

  const handleAddLink = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseYouTubeUrl(linkDraft);
    if (!parsed) {
      onToast?.('Paste a valid YouTube or YouTube Kids link');
      return;
    }
    const newId = `custom-${Date.now()}`;
    const item: KidsVideoPreset = {
      id: newId,
      label: parsed.kind === 'playlist' ? 'Kids Playlist' : `Saved ${customVideos.length + 1}`,
      kind: parsed.kind,
      videoId: parsed.videoId,
      custom: true,
    };
    setCustomVideos((prev) => [item, ...prev].slice(0, 6));
    setSelectedId(newId);
    setLinkDraft('');
    setShowLinkInput(false);
    onToast?.('Playing video inside YouTube Kids box');
  };

  const handleRemoveCustom = (id: string) => {
    setCustomVideos((prev) => prev.filter((v) => v.id !== id));
    if (selectedId === id) {
      setSelectedId(DEFAULT_KIDS_VIDEOS[0].id);
    }
  };

  const openFullYouTubeKids = () => {
    window.open('https://www.youtubekids.com/', '_blank', 'noopener,noreferrer');
  };

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={() => {
        swipeRef.current.active = false;
        setDragOffset(0);
      }}
      style={{
        touchAction: 'pan-y',
        transform: dragOffset ? `translateX(${dragOffset}px)` : undefined,
        transition: dragOffset ? 'none' : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
      }}
      className="dash-glass-panel shrink-0 rounded-[26px] p-3 flex flex-col justify-between h-[230px] overflow-hidden select-none"
    >
      {page === 'apps' ? (
        <div className="flex flex-col gap-2 flex-1 min-h-0">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 px-1 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[11px] font-medium tracking-[0.06em] uppercase text-white/45 truncate">
                Most Used Apps
              </span>
            </div>

            {currentTrack ? (
              <button
                type="button"
                onClick={onTogglePlay}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#7ec5e2] hover:text-[#b4e2f5] cursor-pointer truncate max-w-[140px]"
              >
                {isPlaying ? (
                  <Pause className="w-3 h-3 fill-current shrink-0" />
                ) : (
                  <Play className="w-3 h-3 fill-current shrink-0" />
                )}
                <span className="truncate">{currentTrack.name}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onSelectTab('apps')}
                className="text-[11px] text-white/40 hover:text-white/80 transition-colors cursor-pointer whitespace-nowrap"
              >
                All apps
              </button>
            )}
          </div>

          {/* 6 Most Used Apps Grid */}
          <div className="grid grid-cols-3 gap-2 flex-1 min-h-0">
            <button
              type="button"
              onClick={() => onSelectTab('music')}
              className="rounded-[15px] bg-white/[0.045] hover:bg-white/[0.09] active:scale-[0.97] px-2 py-2 flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer"
            >
              <div
                className={`w-[36px] h-[36px] rounded-[11px] flex items-center justify-center shadow-[0_6px_14px_rgba(32,90,118,0.34)] ${
                  isPlaying
                    ? 'bg-gradient-to-br from-[#52b8d8] to-[#266988] text-white'
                    : 'bg-gradient-to-br from-[#3c96b8] to-[#235873] text-white'
                }`}
              >
                <Music2 className="w-[17px] h-[17px]" />
              </div>
              <span className="text-[11px] font-medium text-[#f0f2f5] leading-none">
                Music
              </span>
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('nav')}
              className="rounded-[15px] bg-white/[0.045] hover:bg-white/[0.09] active:scale-[0.97] px-2 py-2 flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer"
            >
              <div className="w-[36px] h-[36px] rounded-[11px] bg-white/[0.1] text-[#f0f2f5] flex items-center justify-center">
                <Compass className="w-[17px] h-[17px]" />
              </div>
              <span className="text-[11px] font-medium text-[#f0f2f5] leading-none">
                Maps
              </span>
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('phone')}
              className="rounded-[15px] bg-white/[0.045] hover:bg-white/[0.09] active:scale-[0.97] px-2 py-2 flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer"
            >
              <div className="w-[36px] h-[36px] rounded-[11px] bg-white/[0.1] text-[#f0f2f5] flex items-center justify-center">
                <Phone className="w-[17px] h-[17px]" />
              </div>
              <span className="text-[11px] font-medium text-[#f0f2f5] leading-none">
                Phone
              </span>
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('radio')}
              className="rounded-[15px] bg-white/[0.045] hover:bg-white/[0.09] active:scale-[0.97] px-2 py-2 flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer"
            >
              <div className="w-[36px] h-[36px] rounded-[11px] bg-white/[0.1] text-[#f0f2f5] flex items-center justify-center">
                <Radio className="w-[17px] h-[17px]" />
              </div>
              <span className="text-[11px] font-medium text-[#f0f2f5] leading-none">
                Radio
              </span>
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('eq')}
              className="rounded-[15px] bg-white/[0.045] hover:bg-white/[0.09] active:scale-[0.97] px-2 py-2 flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer"
            >
              <div className="w-[36px] h-[36px] rounded-[11px] bg-white/[0.1] text-[#f0f2f5] flex items-center justify-center">
                <SlidersHorizontal className="w-[17px] h-[17px]" />
              </div>
              <span className="text-[11px] font-medium text-[#f0f2f5] leading-none">
                Audio EQ
              </span>
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('settings')}
              className="rounded-[15px] bg-white/[0.045] hover:bg-white/[0.09] active:scale-[0.97] px-2 py-2 flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer"
            >
              <div className="w-[36px] h-[36px] rounded-[11px] bg-white/[0.1] text-[#f0f2f5] flex items-center justify-center">
                <Settings className="w-[17px] h-[17px]" />
              </div>
              <span className="text-[11px] font-medium text-[#f0f2f5] leading-none">
                System
              </span>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-1.5 flex-1 min-h-0">
          {/* Swipe-friendly YouTube Kids Header */}
          <div className="flex items-center justify-between gap-2 px-1 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-5 h-5 rounded-md bg-[#ff2a2a] flex items-center justify-center shrink-0">
                <Tv className="w-3 h-3 text-white" />
              </div>
              <span className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#f0f2f5] truncate">
                YouTube Kids
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowLinkInput((s) => !s)}
                title="Paste YouTube or YouTube Kids link"
                aria-label="Paste YouTube link"
                className={`min-h-[24px] px-2 rounded-full text-[10px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                  showLinkInput
                    ? 'bg-[#8fd0ff] text-[#05080d]'
                    : 'bg-white/[0.08] text-white/75 hover:bg-white/[0.16]'
                }`}
              >
                <Link2 className="w-2.5 h-2.5" />
                <span>Link</span>
              </button>

              <button
                type="button"
                onClick={openFullYouTubeKids}
                title="Open full YouTube Kids"
                aria-label="Open full YouTube Kids"
                className="min-h-[24px] min-w-[24px] rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white/75 flex items-center justify-center transition-colors cursor-pointer"
              >
                <ExternalLink className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* Embedded Mini Screen Player */}
          <div className="relative flex-1 min-h-0 w-full rounded-[14px] overflow-hidden bg-black border border-white/[0.08]">
            <iframe
              key={`${activeVideo.kind}-${activeVideo.videoId}`}
              src={buildEmbedUrl(activeVideo)}
              title={`YouTube Kids - ${activeVideo.label}`}
              className="w-full h-full border-0"
              referrerPolicy="strict-origin-when-cross-origin"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
            />
          </div>

          {/* Quick Video Switcher OR Paste Link Input */}
          {showLinkInput ? (
            <form onSubmit={handleAddLink} className="flex items-center gap-1.5 shrink-0">
              <input
                type="text"
                value={linkDraft}
                onChange={(e) => setLinkDraft(e.target.value)}
                placeholder="Paste YouTube / YT Kids link..."
                className="flex-1 h-[26px] px-2.5 rounded-full bg-white/[0.08] border border-white/[0.12] text-[11px] text-[#f0f2f5] placeholder:text-white/40 focus:outline-none focus:border-[#8fd0ff]/60 min-w-0"
              />
              <button
                type="submit"
                aria-label="Play link"
                className="h-[26px] px-2.5 rounded-full bg-[#8fd0ff] text-[#05080d] text-[10px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Plus className="w-3 h-3" />
                <span>Play</span>
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0 py-0.5">
              {allVideos.map((vid) => {
                const active = vid.id === activeVideo.id;
                return (
                  <div
                    key={vid.id}
                    className={`inline-flex items-center rounded-full shrink-0 transition-colors ${
                      active
                        ? 'bg-[#ff2a2a] text-white'
                        : 'bg-white/[0.07] text-white/70 hover:bg-white/[0.14]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(vid.id)}
                      className="px-2.5 py-1 text-[10px] font-medium whitespace-nowrap cursor-pointer"
                    >
                      {vid.label}
                    </button>
                    {vid.custom && (
                      <button
                        type="button"
                        onClick={() => handleRemoveCustom(vid.id)}
                        aria-label={`Remove ${vid.label}`}
                        className="pr-2 pl-0.5 py-1 opacity-75 hover:opacity-100 cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Bottom Swipe Strip (always outside iframe so swiping left/right or tapping always returns to Apps!) */}
      <div className="flex items-center justify-between pt-1.5 px-1 shrink-0">
        <button
          type="button"
          onClick={togglePage}
          aria-label="Swipe to switch between Apps and YouTube Kids"
          className="inline-flex items-center gap-1 text-[10px] text-white/40 hover:text-white/80 transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-3 h-3" />
          <span>{page === 'apps' ? 'YouTube Kids' : 'Apps'}</span>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPage('apps')}
            aria-label="Show Most Used Apps"
            className={`h-1.5 rounded-full transition-all cursor-pointer ${
              page === 'apps' ? 'w-4 bg-[#8fd0ff]' : 'w-1.5 bg-white/25'
            }`}
          />
          <button
            type="button"
            onClick={() => setPage('kids')}
            aria-label="Show YouTube Kids mini screen"
            className={`h-1.5 rounded-full transition-all cursor-pointer ${
              page === 'kids' ? 'w-4 bg-[#ff3b3b]' : 'w-1.5 bg-white/25'
            }`}
          />
        </div>

        <button
          type="button"
          onClick={togglePage}
          aria-label="Swipe right or left"
          className="inline-flex items-center gap-1 text-[10px] text-white/40 hover:text-white/80 transition-colors cursor-pointer"
        >
          <span>{page === 'apps' ? 'Swipe' : 'Apps'}</span>
          <ChevronRight className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
};
