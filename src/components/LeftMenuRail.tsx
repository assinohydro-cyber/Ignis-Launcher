import React from 'react';
import {
  Bluetooth,
  Compass,
  Flame,
  Home,
  LayoutGrid,
  Music2,
  Phone,
  Power,
  Sun,
  Wifi,
} from 'lucide-react';
import { LauncherTab } from '../types/launcher';

interface LeftMenuRailProps {
  activeTab: LauncherTab | 'apps';
  onSelectTab: (tab: LauncherTab | 'apps') => void;
  onToggleGlow: () => void;
  onTriggerStartSequence: () => void;
  onOpenSpeedometer: () => void;
  onOpenWifi: () => void;
  onOpenBluetooth: () => void;
  wifiConnected: boolean;
  bluetoothConnected: boolean;
  isPlaying: boolean;
}

const MENU_ITEMS: Array<{
  id: Exclude<LauncherTab | 'apps', 'home' | 'radio' | 'eq' | 'settings'>;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'nav', label: 'Navigation', Icon: Compass },
  { id: 'music', label: 'Music', Icon: Music2 },
  { id: 'phone', label: 'Phone', Icon: Phone },
  { id: 'apps', label: 'Apps', Icon: LayoutGrid },
];

export const LeftMenuRail: React.FC<LeftMenuRailProps> = ({
  activeTab,
  onSelectTab,
  onToggleGlow,
  onTriggerStartSequence,
  onOpenSpeedometer,
  onOpenWifi,
  onOpenBluetooth,
  wifiConnected,
  bluetoothConnected,
  isPlaying,
}) => {
  const handleItemClick = (id: 'nav' | 'music' | 'phone' | 'apps') => {
    if (activeTab === id) {
      onSelectTab('home');
      return;
    }
    onSelectTab(id);
  };

  return (
    <>
      {/* Borderless left rail: clicking empty strip opens full-screen fiery speedometer */}
      <aside
        aria-label="Car menu"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onOpenSpeedometer();
          }
        }}
        title="Tap strip to open live fiery speedometer"
        className="hidden md:flex flex-col justify-between items-center w-[90px] lg:w-[96px] shrink-0 h-full bg-transparent py-4 px-2 select-none z-20 cursor-pointer"
      >
        {/* Top spacer for exact vertical centering of Wi-Fi/BT + menu */}
        <div
          onClick={onOpenSpeedometer}
          className="w-full flex-1 flex items-start justify-center pt-1"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenSpeedometer();
            }}
            title="Open live fiery speedometer"
            aria-label="Open live fiery speedometer"
            className="w-[34px] h-[34px] rounded-full hover:bg-white/[0.08] text-[#ff9338]/75 hover:text-[#ffb763] flex items-center justify-center transition-colors cursor-pointer"
          >
            <Flame className="w-[16px] h-[16px]" />
          </button>
        </div>

        {/* Exact vertical middle: Horizontal Wi-Fi & Bluetooth icons above centered vertical Menu */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex flex-col items-center gap-3 w-full cursor-default"
        >
          {/* Smaller horizontal Wi-Fi & Bluetooth status icons */}
          <div className="flex items-center justify-center gap-2 w-full pb-1">
            <button
              type="button"
              onClick={onOpenWifi}
              title={wifiConnected ? 'Wi-Fi connected · Open Wi-Fi' : 'Wi-Fi disconnected · Open Wi-Fi'}
              aria-label={wifiConnected ? 'Wi-Fi connected' : 'Wi-Fi disconnected'}
              className={`w-[32px] h-[32px] rounded-full flex items-center justify-center transition-colors cursor-pointer hover:bg-white/[0.09] active:scale-95 ${
                wifiConnected ? 'text-white' : 'text-white/35'
              }`}
            >
              <Wifi className="w-[15px] h-[15px]" />
            </button>

            <button
              type="button"
              onClick={onOpenBluetooth}
              title={
                bluetoothConnected
                  ? 'Bluetooth connected · Open Bluetooth'
                  : 'Bluetooth disconnected · Open Bluetooth'
              }
              aria-label={bluetoothConnected ? 'Bluetooth connected' : 'Bluetooth disconnected'}
              className={`w-[32px] h-[32px] rounded-full flex items-center justify-center transition-colors cursor-pointer hover:bg-white/[0.09] active:scale-95 ${
                bluetoothConnected ? 'text-white' : 'text-white/35'
              }`}
            >
              <Bluetooth className="w-[15px] h-[15px]" />
            </button>
          </div>

          {/* Centered vertical Navigation, Music, Phone, Apps */}
          <div className="flex flex-col items-center gap-3 w-full">
            {MENU_ITEMS.map(({ id, label, Icon }) => {
              const active = activeTab === id || (id === 'nav' && activeTab === 'home');
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleItemClick(id)}
                  className={`relative w-full min-h-[60px] rounded-2xl flex flex-col items-center justify-center gap-1.5 transition-all duration-150 cursor-pointer active:scale-[0.96] ${
                    active ? 'text-[#f0f2f5]' : 'text-white/55 hover:text-white/90'
                  }`}
                >
                  <div
                    className={`w-[42px] h-[42px] rounded-full flex items-center justify-center transition-colors ${
                      active
                        ? 'bg-[#dfe3e8] text-[#17191d] shadow-[0_4px_16px_rgba(0,0,0,0.34)]'
                        : 'bg-transparent hover:bg-white/[0.07]'
                    }`}
                  >
                    <Icon className="w-[19px] h-[19px]" />
                  </div>
                  <span className="text-[11px] font-medium tracking-[0.01em] leading-none whitespace-nowrap">
                    {label}
                  </span>
                  {id === 'music' && isPlaying && !active && (
                    <span className="text-[9px] font-mono text-[#7cc8eb] leading-none">
                      Playing
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom utility spacer (also clickable for fiery speedometer) */}
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              onOpenSpeedometer();
            }
          }}
          className="flex-1 flex flex-col items-center justify-end gap-2 w-full pb-1"
        >
          {activeTab !== 'home' && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectTab('home');
              }}
              title="Back to Home screen"
              aria-label="Back to Home screen"
              className="min-w-[40px] h-[34px] px-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-white/80 hover:text-white flex items-center justify-center gap-1 transition-colors cursor-pointer"
            >
              <Home className="w-[15px] h-[15px]" />
            </button>
          )}
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex items-center justify-center gap-1.5 w-full"
          >
            <button
              type="button"
              onClick={onToggleGlow}
              title="Toggle studio lighting"
              aria-label="Toggle studio lighting"
              className="w-[34px] h-[34px] rounded-full hover:bg-white/[0.07] text-white/35 hover:text-white/80 flex items-center justify-center transition-colors cursor-pointer"
            >
              <Sun className="w-[16px] h-[16px]" />
            </button>
            <button
              type="button"
              onClick={onTriggerStartSequence}
              title="Replay car startup sequence"
              aria-label="Replay car startup sequence"
              className="w-[34px] h-[34px] rounded-full hover:bg-white/[0.07] text-white/35 hover:text-white/80 flex items-center justify-center transition-colors cursor-pointer"
            >
              <Power className="w-[15px] h-[15px]" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Portrait Compact Bottom Navigation Bar */}
      <nav
        aria-label="Car menu"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-[64px] bg-[#101114] border-t border-white/[0.08] grid grid-cols-4 items-center px-1"
      >
        {MENU_ITEMS.map(({ id, label, Icon }) => {
          const active = activeTab === id || (id === 'nav' && activeTab === 'home');
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleItemClick(id)}
              className={`min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                active ? 'text-[#f0f2f5]' : 'text-white/50'
              }`}
            >
              <Icon className="w-[20px] h-[20px]" />
              <span className="text-[10px] font-medium leading-none">{label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
