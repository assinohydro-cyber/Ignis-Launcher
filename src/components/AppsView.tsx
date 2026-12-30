import React from 'react';
import {
  Compass,
  Music2,
  Radio,
  Phone,
  SlidersHorizontal,
  Settings,
  FolderPlus,
  ExternalLink,
} from 'lucide-react';
import { LauncherTab, NavProvider } from '../types/launcher';

interface AppsViewProps {
  onSelectTab: (tab: LauncherTab) => void;
  onAddMp3: () => void;
  onLaunchExternalNav: (provider: NavProvider) => void;
  trackCount: number;
}

export const AppsView: React.FC<AppsViewProps> = ({
  onSelectTab,
  onAddMp3,
  onLaunchExternalNav,
  trackCount,
}) => {
  const apps: Array<{
    id: string;
    label: string;
    sub: string;
    Icon: React.ComponentType<{ className?: string }>;
    accent?: boolean;
    onClick: () => void;
  }> = [
    {
      id: 'nav',
      label: 'Navigation',
      sub: '3D Half-Globe Map',
      Icon: Compass,
      accent: true,
      onClick: () => onSelectTab('nav'),
    },
    {
      id: 'music',
      label: 'Music',
      sub: trackCount > 0 ? `${trackCount} local MP3` : 'Device MP3 Player',
      Icon: Music2,
      onClick: () => onSelectTab('music'),
    },
    {
      id: 'radio',
      label: 'Radio',
      sub: 'FM / AM Tuner',
      Icon: Radio,
      onClick: () => onSelectTab('radio'),
    },
    {
      id: 'phone',
      label: 'Phone',
      sub: 'Bluetooth 5.0 BLE',
      Icon: Phone,
      onClick: () => onSelectTab('phone'),
    },
    {
      id: 'eq',
      label: 'Audio EQ',
      sub: 'PT2313 DSP',
      Icon: SlidersHorizontal,
      onClick: () => onSelectTab('eq'),
    },
    {
      id: 'settings',
      label: 'System',
      sub: 'Boot Kit & 3D',
      Icon: Settings,
      onClick: () => onSelectTab('settings'),
    },
    {
      id: 'import',
      label: 'Add MP3',
      sub: 'Import from device',
      Icon: FolderPlus,
      onClick: onAddMp3,
    },
    {
      id: 'gmaps',
      label: 'Google Maps',
      sub: 'External app',
      Icon: ExternalLink,
      onClick: () => onLaunchExternalNav('google-maps'),
    },
  ];

  return (
    <div className="h-full w-full overflow-y-auto cockpit-scroll px-5 py-5 lg:px-8 lg:py-6 flex flex-col gap-6">
      <div className="border-b border-white/[0.08] pb-4">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#f4f7fb]">
          Apps
        </h1>
        <p className="text-xs text-white/55 mt-1">
          All car launcher apps and quick shortcuts
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 max-w-4xl">
        {apps.map(({ id, label, sub, Icon, accent, onClick }) => (
          <button
            key={id}
            type="button"
            onClick={onClick}
            className="min-h-[124px] rounded-[22px] bg-[#0e1218] hover:bg-[#151b24] border border-white/[0.08] p-4 flex flex-col items-start justify-between text-left transition-all active:scale-[0.98] cursor-pointer"
          >
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center ${
                accent ? 'bg-[#8fd0ff] text-[#05080d]' : 'bg-white/[0.08] text-[#f4f7fb]'
              }`}
            >
              <Icon className="w-5 h-5" />
            </div>
            <div className="w-full">
              <div className="text-sm font-semibold text-[#f4f7fb] truncate">{label}</div>
              <div className="text-xs text-white/50 truncate mt-0.5">{sub}</div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};
