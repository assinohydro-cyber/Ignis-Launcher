import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Link2,
  Minimize2,
  Music2,
  Pause,
  Phone,
  PictureInPicture2,
  Play,
  Plus,
  Radio,
  Settings,
  SlidersHorizontal,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import { LauncherTab, StoredTrack } from '../types/launcher';
import { launchYouTubeKidsApp } from '../utils/carBridge';

export type FavAppId =
  | 'music'
  | 'nav'
  | 'phone'
  | 'radio'
  | 'eq'
  | 'settings'
  | 'youtube-kids';

interface FavAppDef {
  id: FavAppId;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
}

const APP_CATALOG: FavAppDef[] = [
  {
    id: 'music',
    label: 'Music',
    Icon: Music2,
    accentClass: 'bg-gradient-to-br from-[#3c96b8] to-[#235873] text-white',
  },
  {
    id: 'nav',
    label: 'Maps',
    Icon: Compass,
    accentClass: 'bg-white/[0.12] text-[#f0f2f5]',
  },
  {
    id: 'phone',
    label: 'Phone',
    Icon: Phone,
    accentClass: 'bg-white/[0.12] text-[#f0f2f5]',
  },
  {
    id: 'radio',
    label: 'Radio',
    Icon: Radio,
    accentClass: 'bg-white/[0.12] text-[#f0f2f5]',
  },
  {
    id: 'eq',
    label: 'Audio EQ',
    Icon: SlidersHorizontal,
    accentClass: 'bg-white/[0.12] text-[#f0f2f5]',
  },
  {
    id: 'settings',
    label: 'System',
    Icon: Settings,
    accentClass: 'bg-white/[0.12] text-[#f0f2f5]',
  },
  {
    id: 'youtube-kids',
    label: 'YT Kids',
    Icon: Tv,
    accentClass: 'bg-[#ff2a2a] text-white',
  },
];

const FAV_SLOTS_KEY = 'ignis-favorite-apps-v1';
const CUSTOM_KIDS_KEY = 'ignis-yt-kids-custom-v1';
const DEFAULT_FAV_SLOTS: Array<FavAppId | null> = ['music', 'nav', 'phone'];

interface KidsVideoPreset {
  id: string;
  label: string;
  kind: 'video' | 'playlist';
  videoId: string;
  custom?: boolean;
}

// Verified official kid-safe YouTube video IDs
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

    if (
      host.includes('youtube.com') ||
      host.includes('youtubekids.com') ||
      host.includes('youtube-nocookie.com')
    ) {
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

// Chromeless inline embed (no controls, no CC, no fullscreen button, JS API enabled for Play/Pause only)
function buildMinimalEmbedUrl(item: KidsVideoPreset, autoStart: boolean): string {
  const common = `controls=0&disablekb=1&enablejsapi=1&cc_load_policy=0&iv_load_policy=3&rel=0&modestbranding=1&fs=0&playsinline=1&autoplay=${
    autoStart ? 1 : 0
  }`;
  if (item.kind === 'playlist') {
    return `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(
      item.videoId
    )}&${common}`;
  }
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
    item.videoId
  )}?${common}`;
}

// Full-screen expanded YouTube player embed
function buildFullEmbedUrl(item: KidsVideoPreset): string {
  const common = 'controls=1&fs=1&autoplay=1&rel=0&modestbranding=1&playsinline=1&iv_load_policy=3';
  if (item.kind === 'playlist') {
    return `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(
      item.videoId
    )}&${common}`;
  }
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
    item.videoId
  )}?${common}`;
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

function loadFavSlots(): Array<FavAppId | null> {
  try {
    const raw = localStorage.getItem(FAV_SLOTS_KEY);
    if (!raw) return DEFAULT_FAV_SLOTS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_FAV_SLOTS;
    const validIds = new Set(APP_CATALOG.map((a) => a.id));
    return [0, 1, 2].map((i) => {
      const val = parsed[i];
      return typeof val === 'string' && validIds.has(val as FavAppId)
        ? (val as FavAppId)
        : null;
    });
  } catch {
    return DEFAULT_FAV_SLOTS;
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
  const [favSlots, setFavSlots] = useState<Array<FavAppId | null>>(loadFavSlots);
  const [deleteSlotIndex, setDeleteSlotIndex] = useState<number | null>(null);
  const [pickerSlotIndex, setPickerSlotIndex] = useState<number | null>(null);

  const [customVideos, setCustomVideos] = useState<KidsVideoPreset[]>(loadCustomVideos);
  const allVideos = [...customVideos, ...DEFAULT_KIDS_VIDEOS];
  const [selectedId, setSelectedId] = useState<string>(DEFAULT_KIDS_VIDEOS[0].id);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkDraft, setLinkDraft] = useState('');
  const [dragOffset, setDragOffset] = useState(0);

  // Minimal YouTube Kids Play/Pause-only state
  const [kidsStarted, setKidsStarted] = useState(false);
  const [kidsPlaying, setKidsPlaying] = useState(false);
  const [isKidsExpanded, setIsKidsExpanded] = useState(false);

  const swipeRef = useRef<{ active: boolean; startX: number; startY: number }>({
    active: false,
    startX: 0,
    startY: 0,
  });
  const cardRef = useRef<HTMLDivElement | null>(null);
  const miniScreenRef = useRef<HTMLDivElement | null>(null);
  const kidsIframeRef = useRef<HTMLIFrameElement | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const kidsHoldTimerRef = useRef<number | null>(null);
  const kidsHoldTriggeredRef = useRef(false);

  useEffect(() => {
    try {
      localStorage.setItem(FAV_SLOTS_KEY, JSON.stringify(favSlots));
    } catch {
      // Ignore storage errors
    }
  }, [favSlots]);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_KIDS_KEY, JSON.stringify(customVideos));
    } catch {
      // Ignore storage errors
    }
  }, [customVideos]);

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const cancelKidsHold = () => {
    if (kidsHoldTimerRef.current !== null) {
      window.clearTimeout(kidsHoldTimerRef.current);
      kidsHoldTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cancelLongPress();
      cancelKidsHold();
    };
  }, []);

  const activeVideo = allVideos.find((v) => v.id === selectedId) || allVideos[0];

  const sendYouTubeCommand = (func: 'playVideo' | 'pauseVideo') => {
    try {
      kidsIframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func, args: '' }),
        '*'
      );
    } catch {
      // Ignore cross-origin postMessage errors
    }
  };

  const handleToggleKidsPlay = () => {
    if (!kidsStarted) {
      setKidsStarted(true);
      setKidsPlaying(true);
      return;
    }
    if (kidsPlaying) {
      sendYouTubeCommand('pauseVideo');
      setKidsPlaying(false);
    } else {
      sendYouTubeCommand('playVideo');
      setKidsPlaying(true);
    }
  };

  const startKidsHold = () => {
    kidsHoldTriggeredRef.current = false;
    cancelKidsHold();
    kidsHoldTimerRef.current = window.setTimeout(() => {
      kidsHoldTriggeredRef.current = true;
      if (kidsPlaying) {
        sendYouTubeCommand('pauseVideo');
        setKidsPlaying(false);
      }
      setIsKidsExpanded(true);
    }, 520);
  };

  const handleKidsOverlayClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (kidsHoldTriggeredRef.current) {
      kidsHoldTriggeredRef.current = false;
      return;
    }
    handleToggleKidsPlay();
  };

  const togglePage = () => {
    setPage((prev) => {
      const next = prev === 'apps' ? 'kids' : 'apps';
      if (next === 'apps' && kidsPlaying) {
        sendYouTubeCommand('pauseVideo');
        setKidsPlaying(false);
      }
      return next;
    });
    setShowLinkInput(false);
    setDeleteSlotIndex(null);
    setPickerSlotIndex(null);
  };

  const getMiniBounds = () => {
    const el = miniScreenRef.current || cardRef.current;
    if (!el || typeof window === 'undefined') return undefined;
    const rect = el.getBoundingClientRect();
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    return {
      leftRatio: rect.left / vw,
      topRatio: rect.top / vh,
      rightRatio: rect.right / vw,
      bottomRatio: rect.bottom / vh,
    };
  };

  const handleOpenYouTubeKidsApp = () => {
    const mode = launchYouTubeKidsApp(getMiniBounds());
    if (mode === 'freeform') {
      onToast?.('Opening YouTube Kids app');
    } else if (mode === 'native') {
      onToast?.('Opening YouTube Kids app');
    } else if (mode === 'intent') {
      onToast?.('Launching YouTube Kids app…');
    } else {
      onToast?.('Enable Freeform windows on Android to open YouTube Kids directly');
    }
  };

  const handleLaunchFavorite = (appId: FavAppId) => {
    if (appId === 'youtube-kids') {
      handleOpenYouTubeKidsApp();
      return;
    }
    onSelectTab(appId);
  };

  const startSlotPress = (idx: number) => {
    longPressTriggeredRef.current = false;
    cancelLongPress();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      setDeleteSlotIndex(idx);
      setPickerSlotIndex(null);
    }, 520);
  };

  const handleSlotClick = (idx: number, appId: FavAppId) => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    if (deleteSlotIndex === idx) return;
    setDeleteSlotIndex(null);
    handleLaunchFavorite(appId);
  };

  const handleDeleteSlot = (idx: number) => {
    setFavSlots((prev) => prev.map((val, i) => (i === idx ? null : val)));
    setDeleteSlotIndex(null);
    onToast?.('Favorite removed · Tap + to add another app');
  };

  const handleAssignSlot = (idx: number, appId: FavAppId) => {
    setFavSlots((prev) => prev.map((val, i) => (i === idx ? appId : val)));
    setPickerSlotIndex(null);
    const label = APP_CATALOG.find((a) => a.id === appId)?.label || 'App';
    onToast?.(`${label} pinned to favorites`);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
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
    if (Math.hypot(dx, dy) > 10) {
      cancelLongPress();
      cancelKidsHold();
    }
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 10) {
      setDragOffset(Math.max(-44, Math.min(44, dx * 0.45)));
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    cancelLongPress();
    cancelKidsHold();
    if (!swipeRef.current.active) return;
    const dx = e.clientX - swipeRef.current.startX;
    const dy = e.clientY - swipeRef.current.startY;
    swipeRef.current.active = false;
    setDragOffset(0);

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
    setKidsStarted(true);
    setKidsPlaying(true);
    onToast?.('Video added to YouTube Kids player');
  };

  const handleRemoveCustom = (id: string) => {
    setCustomVideos((prev) => prev.filter((v) => v.id !== id));
    if (selectedId === id) {
      setSelectedId(DEFAULT_KIDS_VIDEOS[0].id);
    }
  };

  return (
    <>
      <div
        ref={cardRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={() => {
          cancelLongPress();
          cancelKidsHold();
          swipeRef.current.active = false;
          setDragOffset(0);
        }}
        style={{
          touchAction: 'pan-y',
          transform: dragOffset ? `translateX(${dragOffset}px)` : undefined,
          transition: dragOffset ? 'none' : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        className={`dash-glass-panel shrink-0 rounded-[26px] flex flex-col justify-between h-[214px] overflow-hidden select-none ${
          page === 'kids' ? 'p-1.5' : 'p-3'
        }`}
      >
        {page === 'apps' ? (
          <div className="flex flex-col gap-2 flex-1 min-h-0">
            {/* Header */}
            <div className="flex items-center justify-between gap-2 px-1 shrink-0">
              <span className="text-[11px] font-medium tracking-[0.06em] uppercase text-white/45 truncate">
                {pickerSlotIndex !== null
                  ? 'Choose Favorite App'
                  : deleteSlotIndex !== null
                  ? 'Remove Favorite'
                  : 'Favorite Apps'}
              </span>

              {pickerSlotIndex !== null ? (
                <button
                  type="button"
                  onClick={() => setPickerSlotIndex(null)}
                  className="text-[11px] text-white/55 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>
              ) : deleteSlotIndex !== null ? (
                <button
                  type="button"
                  onClick={() => setDeleteSlotIndex(null)}
                  className="text-[11px] text-white/55 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  Done
                </button>
              ) : currentTrack ? (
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

            {/* Inline picker when tapping an empty + favorite slot */}
            {pickerSlotIndex !== null ? (
              <div className="grid grid-cols-4 gap-1.5 flex-1 min-h-0 content-center">
                {APP_CATALOG.map((app) => {
                  const AppIcon = app.Icon;
                  const alreadyPinned = favSlots.includes(app.id);
                  return (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => handleAssignSlot(pickerSlotIndex, app.id)}
                      className={`rounded-[13px] px-1.5 py-2 flex flex-col items-center justify-center gap-1 transition-all cursor-pointer active:scale-95 ${
                        alreadyPinned
                          ? 'bg-white/[0.03] opacity-55 hover:opacity-100 hover:bg-white/[0.08]'
                          : 'bg-white/[0.06] hover:bg-white/[0.12]'
                      }`}
                    >
                      <div
                        className={`w-[30px] h-[30px] rounded-[9px] flex items-center justify-center ${app.accentClass}`}
                      >
                        <AppIcon className="w-[15px] h-[15px]" />
                      </div>
                      <span className="text-[10px] font-medium text-[#f0f2f5] leading-none truncate max-w-full">
                        {app.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              /* 3 Pinned Favorite App Slots (long-press to Delete -> turns back into +) */
              <div className="grid grid-cols-3 gap-2.5 flex-1 min-h-0">
                {favSlots.map((slotId, idx) => {
                  const app = slotId ? APP_CATALOG.find((a) => a.id === slotId) : null;

                  if (!app) {
                    return (
                      <button
                        key={`empty-${idx}`}
                        type="button"
                        onClick={() => {
                          setDeleteSlotIndex(null);
                          setPickerSlotIndex(idx);
                        }}
                        aria-label={`Add favorite app to slot ${idx + 1}`}
                        className="rounded-[18px] bg-white/[0.03] hover:bg-white/[0.08] border border-dashed border-white/[0.16] active:scale-[0.97] flex flex-col items-center justify-center gap-2 transition-all cursor-pointer"
                      >
                        <div className="w-[44px] h-[44px] rounded-[14px] bg-white/[0.07] text-white/70 flex items-center justify-center">
                          <Plus className="w-5 h-5" />
                        </div>
                        <span className="text-[11px] font-medium text-white/45 leading-none">
                          Add App
                        </span>
                      </button>
                    );
                  }

                  const AppIcon = app.Icon;
                  const isDeleting = deleteSlotIndex === idx;

                  return (
                    <div key={`${app.id}-${idx}`} className="relative h-full min-h-0">
                      <button
                        type="button"
                        onPointerDown={() => startSlotPress(idx)}
                        onPointerUp={cancelLongPress}
                        onPointerLeave={cancelLongPress}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setDeleteSlotIndex(idx);
                        }}
                        onClick={() => handleSlotClick(idx, app.id)}
                        title={`${app.label} · Hold to delete`}
                        className={`w-full h-full rounded-[18px] px-2 py-3 flex flex-col items-center justify-center gap-2.5 transition-all cursor-pointer active:scale-[0.97] ${
                          isDeleting
                            ? 'bg-red-500/15 border border-red-400/50'
                            : 'bg-white/[0.048] hover:bg-white/[0.09]'
                        }`}
                      >
                        <div
                          className={`w-[46px] h-[46px] rounded-[14px] flex items-center justify-center shadow-[0_6px_14px_rgba(0,0,0,0.3)] ${
                            app.id === 'music' && isPlaying
                              ? 'bg-gradient-to-br from-[#52b8d8] to-[#266988] text-white'
                              : app.accentClass
                          }`}
                        >
                          <AppIcon className="w-[21px] h-[21px]" />
                        </div>
                        <span className="text-[12px] font-medium text-[#f0f2f5] leading-none truncate max-w-full">
                          {app.label}
                        </span>
                      </button>

                      {isDeleting && (
                        <div className="absolute inset-0 rounded-[18px] bg-[#120b0d]/92 backdrop-blur-sm flex flex-col items-center justify-center gap-2 p-2 z-10">
                          <button
                            type="button"
                            onClick={() => handleDeleteSlot(idx)}
                            className="w-full min-h-[34px] rounded-xl bg-red-500 hover:bg-red-400 text-white text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteSlotIndex(null)}
                            className="text-[10px] text-white/60 hover:text-white cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* Minimal YouTube Kids mini-player: ONLY Play / Pause button.
             Long-press the screen OR the Play/Pause button to expand full screen. */
          <div
            ref={miniScreenRef}
            className="relative flex-1 min-h-0 w-full rounded-[20px] overflow-hidden bg-black"
          >
            {!isKidsExpanded && (
              <iframe
                ref={kidsIframeRef}
                key={`${activeVideo.kind}-${activeVideo.videoId}-${kidsStarted ? 'started' : 'idle'}`}
                src={buildMinimalEmbedUrl(activeVideo, kidsStarted)}
                title="Video Player"
                className="w-full h-full border-0 pointer-events-none scale-[1.03]"
                referrerPolicy="strict-origin-when-cross-origin"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope"
              />
            )}

            {/* Full-surface transparent touch shield blocks all YouTube UI/CC/links.
                Tap = Play/Pause, Hold (~520ms) = Zoom / Full screen */}
            <div
              role="button"
              tabIndex={0}
              aria-label={kidsPlaying ? 'Pause video (hold for full screen)' : 'Play video (hold for full screen)'}
              onPointerDown={() => startKidsHold()}
              onPointerUp={() => cancelKidsHold()}
              onPointerLeave={() => cancelKidsHold()}
              onContextMenu={(e) => {
                e.preventDefault();
                if (kidsPlaying) {
                  sendYouTubeCommand('pauseVideo');
                  setKidsPlaying(false);
                }
                setIsKidsExpanded(true);
              }}
              onClick={handleKidsOverlayClick}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleToggleKidsPlay();
                }
              }}
              className="absolute inset-0 z-10 flex items-center justify-center cursor-pointer bg-black/10"
            >
              <button
                type="button"
                aria-label={kidsPlaying ? 'Pause' : 'Play'}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  startKidsHold();
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  cancelKidsHold();
                }}
                onPointerLeave={() => cancelKidsHold()}
                onClick={handleKidsOverlayClick}
                className="w-16 h-16 rounded-full bg-black/55 hover:bg-black/70 active:scale-95 backdrop-blur-md border border-white/25 text-white flex items-center justify-center shadow-[0_8px_28px_rgba(0,0,0,0.5)] transition-all cursor-pointer"
              >
                {kidsPlaying ? (
                  <Pause className="w-7 h-7 fill-current" />
                ) : (
                  <Play className="w-7 h-7 fill-current translate-x-0.5" />
                )}
              </button>
            </div>
          </div>
        )}

        {/* Bottom Swipe Strip */}
        {page === 'apps' ? (
          <div className="flex items-center justify-between pt-1 px-1 shrink-0">
            <button
              type="button"
              onClick={togglePage}
              aria-label="Swipe to switch between Favorites and YouTube Kids"
              className="inline-flex items-center gap-1 text-[10px] text-white/40 hover:text-white/80 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-3 h-3" />
              <span>YT Kids</span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPage('apps')}
                aria-label="Show Favorite Apps"
                className="h-1.5 w-4 rounded-full bg-[#8fd0ff] transition-all cursor-pointer"
              />
              <button
                type="button"
                onClick={() => setPage('kids')}
                aria-label="Show YouTube Kids mini screen"
                className="h-1.5 w-1.5 rounded-full bg-white/25 transition-all cursor-pointer"
              />
            </div>

            <button
              type="button"
              onClick={togglePage}
              aria-label="Swipe right or left"
              className="inline-flex items-center gap-1 text-[10px] text-white/40 hover:text-white/80 transition-colors cursor-pointer"
            >
              <span>Hold to edit</span>
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-center pt-1.5 pb-0.5 shrink-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage('apps')}
                aria-label="Show Favorite Apps"
                className="h-1.5 w-1.5 rounded-full bg-white/30 hover:bg-white/60 transition-all cursor-pointer"
              />
              <button
                type="button"
                onClick={() => setPage('kids')}
                aria-label="Video player"
                className="h-1.5 w-4 rounded-full bg-white/75 transition-all cursor-pointer"
              />
            </div>
          </div>
        )}
      </div>

      {/* Expanded Full-Screen YouTube Kids Modal (triggered by long-pressing the mini screen or Play button) */}
      {isKidsExpanded &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[9999] bg-[#04060a]/96 backdrop-blur-md flex flex-col p-4 sm:p-5 gap-3">
            <div className="flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[#ff2a2a] flex items-center justify-center shrink-0">
                  <Tv className="w-4 h-4 text-white" />
                </div>
                <span className="font-display text-base font-semibold text-white truncate">
                  YouTube Kids · {activeVideo.label}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowLinkInput((s) => !s)}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                    showLinkInput
                      ? 'bg-[#8fd0ff] text-[#05080d]'
                      : 'bg-white/[0.09] text-white/85 hover:bg-white/[0.16]'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Paste Link</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenYouTubeKidsApp}
                  className="min-h-[38px] px-3 rounded-xl bg-[#ff2a2a] hover:bg-[#ff4242] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <PictureInPicture2 className="w-3.5 h-3.5" />
                  <span>Open YouTube Kids</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsKidsExpanded(false)}
                  aria-label="Minimize video player"
                  className="min-h-[38px] px-3 rounded-xl bg-white/[0.1] hover:bg-white/[0.18] text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Minimize2 className="w-4 h-4" />
                  <span>Minimize</span>
                </button>
              </div>
            </div>

            {showLinkInput && (
              <form onSubmit={handleAddLink} className="flex items-center gap-2 shrink-0">
                <input
                  type="text"
                  value={linkDraft}
                  onChange={(e) => setLinkDraft(e.target.value)}
                  placeholder="Paste YouTube or YouTube Kids link..."
                  className="flex-1 h-[42px] px-4 rounded-xl bg-white/[0.08] border border-white/[0.14] text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-[#8fd0ff]/60"
                />
                <button
                  type="submit"
                  className="h-[42px] px-4 rounded-xl bg-[#8fd0ff] hover:bg-[#a8dcff] text-[#05080d] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Play</span>
                </button>
              </form>
            )}

            <div className="relative flex-1 min-h-0 rounded-2xl overflow-hidden bg-black border border-white/[0.1]">
              <iframe
                key={`full-${activeVideo.kind}-${activeVideo.videoId}`}
                src={buildFullEmbedUrl(activeVideo)}
                title={`YouTube Kids Full Player - ${activeVideo.label}`}
                className="w-full h-full border-0"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; fullscreen; picture-in-picture"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0 pb-0.5">
              {allVideos.map((vid) => {
                const active = vid.id === activeVideo.id;
                return (
                  <div
                    key={vid.id}
                    className={`inline-flex items-center rounded-full shrink-0 transition-colors ${
                      active
                        ? 'bg-[#ff2a2a] text-white'
                        : 'bg-white/[0.08] text-white/75 hover:bg-white/[0.16]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(vid.id)}
                      className="px-3.5 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer"
                    >
                      {vid.label}
                    </button>
                    {vid.custom && (
                      <button
                        type="button"
                        onClick={() => handleRemoveCustom(vid.id)}
                        aria-label={`Remove ${vid.label}`}
                        className="pr-2.5 pl-0.5 py-1.5 opacity-75 hover:opacity-100 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
