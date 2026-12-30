import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  PhoneCall,
  Delete,
  Bluetooth,
  Bookmark,
  User,
} from 'lucide-react';
import { RadioPreset } from '../types/launcher';

interface RadioViewProps {
  presets: RadioPreset[];
  onSavePreset: (preset: RadioPreset) => void;
}

export const RadioView: React.FC<RadioViewProps> = ({ presets, onSavePreset }) => {
  const [band, setBand] = useState<'FM1' | 'FM2' | 'AM'>('FM1');
  const [freq, setFreq] = useState(97.5);

  const isAm = band === 'AM';
  const min = isAm ? 530 : 87.5;
  const max = isAm ? 1710 : 108.0;
  const step = isAm ? 9 : 0.1;

  const bandPresets = presets.filter((p) => p.band === band);

  const switchBand = (nextBand: 'FM1' | 'FM2' | 'AM') => {
    setBand(nextBand);
    const first = presets.find((p) => p.band === nextBand);
    if (first) {
      setFreq(first.freq);
    } else {
      setFreq(nextBand === 'AM' ? 675 : 97.5);
    }
  };

  const nudge = (dir: -1 | 1) => {
    const next = Math.min(max, Math.max(min, Number((freq + dir * step).toFixed(1))));
    setFreq(next);
  };

  return (
    <div className="h-full w-full overflow-y-auto cockpit-scroll px-5 py-5 lg:px-8 lg:py-6 flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#f4f7fb]">
            Integrated Radio
          </h1>
          <p className="text-xs text-white/55 mt-1">
            TS7 FM/AM tuner module · Tap a preset slot to tune
          </p>
        </div>

        <div className="flex items-center bg-white/[0.05] rounded-xl p-1 gap-1">
          {(['FM1', 'FM2', 'AM'] as const).map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => switchBand(b)}
              className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                band === b ? 'bg-[#8fd0ff] text-[#05080d]' : 'text-white/65 hover:text-white'
              }`}
            >
              {b}
            </button>
          ))}
        </div>
      </div>

      {/* Main frequency display */}
      <div className="flex flex-col items-center justify-center py-6 gap-6">
        <div className="flex items-center gap-6 sm:gap-10">
          <button
            type="button"
            onClick={() => nudge(-1)}
            aria-label="Tune down"
            className="min-w-[56px] min-h-[56px] rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-[#f4f7fb] cursor-pointer active:scale-95 transition-all"
          >
            <ChevronLeft className="w-7 h-7" />
          </button>

          <div className="text-center min-w-[200px]">
            <div className="font-mono text-6xl sm:text-7xl font-medium tracking-tight text-[#f4f7fb] tabular-nums">
              {isAm ? Math.round(freq) : freq.toFixed(1)}
            </div>
            <div className="text-xs font-medium text-[#8fd0ff] mt-2">
              {isAm ? 'kHz · AM Band' : `MHz · ${band}`}
            </div>
          </div>

          <button
            type="button"
            onClick={() => nudge(1)}
            aria-label="Tune up"
            className="min-w-[56px] min-h-[56px] rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-[#f4f7fb] cursor-pointer active:scale-95 transition-all"
          >
            <ChevronRight className="w-7 h-7" />
          </button>
        </div>

        <div className="w-full max-w-xl flex flex-col gap-2">
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={freq}
            onChange={(e) => setFreq(Number(e.target.value))}
            aria-label="Radio frequency dial"
            className="car-slider w-full"
          />
          <div className="flex justify-between text-[11px] font-mono text-white/40 tabular-nums">
            <span>{isAm ? '530' : '87.5'}</span>
            <span>{isAm ? '1100' : '98.0'}</span>
            <span>{isAm ? '1710' : '108.0'}</span>
          </div>
        </div>
      </div>

      {/* Presets grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-w-3xl mx-auto w-full">
        {bandPresets.map((p) => {
          const active = Math.abs(p.freq - freq) < (isAm ? 1 : 0.05);
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setFreq(p.freq)}
              className={`min-h-[68px] rounded-2xl border px-4 py-3 text-left transition-all cursor-pointer flex flex-col justify-between ${
                active
                  ? 'bg-[#8fd0ff]/15 border-[#8fd0ff]/55 text-[#f4f7fb]'
                  : 'bg-white/[0.04] border-white/[0.07] hover:bg-white/[0.08] text-white/80'
              }`}
            >
              <span className="font-mono text-lg font-medium tabular-nums">
                {isAm ? Math.round(p.freq) : p.freq.toFixed(1)}
              </span>
              <span className="text-xs text-white/55 truncate">{p.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() =>
            onSavePreset({
              id: `${band}-${Date.now()}`,
              band,
              freq,
              label: isAm ? `AM ${Math.round(freq)}` : `${band} ${freq.toFixed(1)}`,
            })
          }
          className="min-h-[68px] rounded-2xl border border-dashed border-white/[0.16] hover:border-[#8fd0ff]/50 px-4 py-3 text-white/60 hover:text-[#f4f7fb] flex items-center justify-center gap-2 text-xs font-medium cursor-pointer transition-colors"
        >
          <Bookmark className="w-4 h-4 text-[#8fd0ff]" />
          <span>Save current</span>
        </button>
      </div>
    </div>
  );
};

const QUICK_CONTACTS = [
  { name: 'Home', number: '+97444000000' },
  { name: 'Roadside Assist', number: '+97444999111' },
  { name: 'Family', number: '+97455000000' },
];

export const PhoneView: React.FC = () => {
  const [digits, setDigits] = useState('');
  const [lastDialed, setLastDialed] = useState<string | null>(null);

  const dial = (num: string) => {
    const clean = num.replace(/[^\d+*#]/g, '');
    if (!clean) return;
    setLastDialed(clean);
    window.location.href = `tel:${clean}`;
  };

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];

  return (
    <div className="h-full w-full overflow-y-auto cockpit-scroll px-5 py-5 lg:px-8 lg:py-6 flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#f4f7fb]">
            Bluetooth Phone
          </h1>
          <p className="text-xs text-white/55 mt-1 flex items-center gap-1.5">
            <Bluetooth className="w-3.5 h-3.5 text-[#8fd0ff]" />
            <span>Bluetooth 5.0 BLE Host · Launches native Android dialer</span>
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start max-w-4xl mx-auto w-full flex-1 pt-2">
        {/* Keypad */}
        <div className="lg:col-span-7 flex flex-col items-center gap-4">
          <div className="w-full max-w-[330px] h-[56px] rounded-2xl bg-white/[0.05] border border-white/[0.08] px-4 flex items-center justify-between">
            <span className="font-mono text-2xl text-[#f4f7fb] tracking-wider truncate tabular-nums">
              {digits || 'Enter number'}
            </span>
            {digits && (
              <button
                type="button"
                onClick={() => setDigits((d) => d.slice(0, -1))}
                aria-label="Delete digit"
                className="min-w-[40px] min-h-[40px] rounded-lg hover:bg-white/[0.08] flex items-center justify-center text-white/70 cursor-pointer"
              >
                <Delete className="w-5 h-5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2.5 w-full max-w-[330px]">
            {keys.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setDigits((d) => (d.length < 18 ? d + k : d))}
                className="h-[58px] rounded-2xl bg-white/[0.05] hover:bg-white/[0.11] active:scale-[0.97] font-mono text-xl text-[#f4f7fb] transition-all cursor-pointer"
              >
                {k}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={!digits}
            onClick={() => dial(digits)}
            className="w-full max-w-[330px] h-[52px] rounded-2xl bg-[#8fd0ff] hover:bg-[#a6daff] disabled:opacity-35 text-[#05080d] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <PhoneCall className="w-4 h-4" />
            <span>Call via Bluetooth</span>
          </button>

          {lastDialed && (
            <p className="text-xs text-white/50 font-mono">
              Handed off {lastDialed} to phone dialer
            </p>
          )}
        </div>

        {/* Favorites */}
        <div className="lg:col-span-5 flex flex-col gap-3">
          <div className="text-xs font-medium text-white/45 px-1">
            Quick dial
          </div>
          <div className="divide-y divide-white/[0.07] border-y border-white/[0.07]">
            {QUICK_CONTACTS.map((c) => (
              <button
                key={c.name}
                type="button"
                onClick={() => dial(c.number)}
                className="w-full py-3.5 px-2 flex items-center justify-between gap-3 hover:bg-white/[0.04] transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-white/[0.07] flex items-center justify-center text-[#8fd0ff]">
                    <User className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-medium text-[#f4f7fb]">{c.name}</div>
                    <div className="text-xs text-white/45 font-mono tabular-nums">
                      {c.number}
                    </div>
                  </div>
                </div>
                <PhoneCall className="w-4 h-4 text-white/55" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
