import React from 'react';
import {
  Bluetooth,
  Compass,
  Home,
  LayoutGrid,
  Music2,
  Phone,
  Power,
  Settings,
  Wifi,
  Wrench,
} from 'lucide-react';
import { LauncherTab } from '../types/launcher';

interface LeftMenuRailProps {
  activeTab: LauncherTab | 'apps';
  onSelectTab: (tab: LauncherTab | 'apps') => void;
  onTriggerStartSequence: () => void;
  onOpenWifi: () => void;
  onOpenBluetooth: () => void;
  wifiConnected: boolean;
  bluetoothConnected: boolean;
  isPlaying: boolean;
}

const MENU_ITEMS: Array<{
  id: 'nav' | 'music' | 'phone' | 'maintenance' | 'apps';
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'nav', label: 'Navigation', Icon: Compass },
  { id: 'music', label: 'Music', Icon: Music2 },
  { id: 'phone', label: 'Phone', Icon: Phone },
  { id: 'maintenance', label: 'Maintenance', Icon: Wrench },
  { id: 'apps', label: 'Apps', Icon: LayoutGrid },
];

export const LeftMenuRail: React.FC<LeftMenuRailProps> = ({
  activeTab,
  onSelectTab,
  onTriggerStartSequence,
  onOpenWifi,
  onOpenBluetooth,
  wifiConnected,
  bluetoothConnected,
  isPlaying,
}) => {
  const handleItemClick = (id: 'nav' | 'music' | 'phone' | 'maintenance' | 'apps') => {
    if (activeTab === id) {
      onSelectTab('home');
      return;
    }
    onSelectTab(id);
  };

  return (
    <>
      {/* Seamless floating icons — zero background strip or border */}
      <aside
        aria-label="Car menu"
        className="hidden md:flex flex-col justify-between items-center w-[98px] lg:w-[112px] shrink-0 h-full bg-transparent border-0 shadow-none py-3.5 px-2 select-none z-20"
      >
        {/* Top row: Horizontal Wi-Fi & Bluetooth status icons */}
        <div className="w-full flex-1 flex items-start justify-center pt-1">
          <div className="flex items-center justify-center gap-2 w-full">
            <button
              type="button"
              onClick={onOpenWifi}
              title={wifiConnected ? 'Wi-Fi connected · Open Wi-Fi' : 'Wi-Fi disconnected · Open Wi-Fi'}
              aria-label={wifiConnected ? 'Wi-Fi connected' : 'Wi-Fi disconnected'}
              className={`w-[38px] h-[38px] rounded-full flex items-center justify-center transition-colors cursor-pointer hover:bg-white/[0.09] active:scale-95 ${
                wifiConnected ? 'text-white' : 'text-white/35'
              }`}
            >
              <Wifi className="w-[19px] h-[19px]" />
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
              className={`w-[38px] h-[38px] rounded-full flex items-center justify-center transition-colors cursor-pointer hover:bg-white/[0.09] active:scale-95 ${
                bluetoothConnected ? 'text-white' : 'text-white/35'
              }`}
            >
              <Bluetooth className="w-[19px] h-[19px]" />
            </button>
          </div>
        </div>

        {/* Exact vertical middle: Larger floating Navigation, Music, Phone, Maintenance, Apps */}
        <div className="flex flex-col items-center gap-3 w-full">
          {MENU_ITEMS.map(({ id, label, Icon }) => {
            const active = activeTab === id || (id === 'nav' && activeTab === 'home');
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleItemClick(id)}
                className={`relative w-full min-h-[64px] rounded-2xl flex flex-col items-center justify-center gap-1.5 transition-all duration-150 cursor-pointer active:scale-[0.96] ${
                  active ? 'text-[#f0f2f5]' : 'text-white/58 hover:text-white/95'
                }`}
              >
                <div
                  className={`w-[50px] h-[50px] rounded-full flex items-center justify-center transition-all ${
                    active
                      ? 'bg-[#dfe3e8] text-[#17191d] shadow-[0_6px_22px_rgba(0,0,0,0.44)]'
                      : 'bg-transparent hover:bg-white/[0.08]'
                  }`}
                >
                  <Icon className="w-[24px] h-[24px]" />
                </div>
                <span className="text-[12px] font-medium tracking-[0.01em] leading-none whitespace-nowrap">
                  {label}
                </span>
                {id === 'music' && isPlaying && !active && (
                  <span className="text-[10px] font-mono text-[#7cc8eb] leading-none">
                    Playing
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Bottom utility icons floating directly on canvas */}
        <div className="flex-1 flex flex-col items-center justify-end gap-2 w-full pb-1">
          {activeTab !== 'home' && (
            <button
              type="button"
              onClick={() => onSelectTab('home')}
              title="Back to Home screen"
              aria-label="Back to Home screen"
              className="min-w-[44px] h-[38px] px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-white/80 hover:text-white flex items-center justify-center gap-1 transition-colors cursor-pointer"
            >
              <Home className="w-[18px] h-[18px]" />
            </button>
          )}
          <div className="flex items-center justify-center gap-2 w-full">
            <button
              type="button"
              onClick={() => onSelectTab(activeTab === 'settings' ? 'home' : 'settings')}
              title="Launcher settings"
              aria-label="Launcher settings"
              className={`w-[40px] h-[40px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                activeTab === 'settings'
                  ? 'bg-[#dfe3e8] text-[#17191d] shadow-[0_4px_16px_rgba(0,0,0,0.4)]'
                  : 'hover:bg-white/[0.08] text-white/48 hover:text-white/95'
              }`}
            >
              <Settings className="w-[19px] h-[19px]" />
            </button>
            <button
              type="button"
              onClick={onTriggerStartSequence}
              title="Replay car startup sequence"
              aria-label="Replay car startup sequence"
              className="w-[40px] h-[40px] rounded-full hover:bg-white/[0.08] text-white/48 hover:text-white/95 flex items-center justify-center transition-colors cursor-pointer"
            >
              <Power className="w-[18px] h-[18px]" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Portrait Compact Bottom Navigation Bar */}
      <nav
        aria-label="Car menu"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-[66px] bg-[#101114]/95 backdrop-blur-md border-t border-white/[0.08] grid grid-cols-5 items-center px-1"
      >
        {MENU_ITEMS.map(({ id, label, Icon }) => {
          const active = activeTab === id || (id === 'nav' && activeTab === 'home');
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleItemClick(id)}
              className={`min-h-[50px] rounded-xl flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                active ? 'text-[#f0f2f5]' : 'text-white/50'
              }`}
            >
              <Icon className="w-[21px] h-[21px]" />
              <span className="text-[10px] font-medium leading-none truncate max-w-full">
                {label === 'Maintenance' ? 'Maint.' : label}
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
