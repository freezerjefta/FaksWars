import { useId } from 'react';
import type {
  CrestConfig,
  CrestEmblem,
  CrestFinish,
  CrestPattern,
  ShieldShape,
} from '../../shared/types';
import { renderEmblemPath } from './ClanCrestSvg';

interface Props {
  config: CrestConfig;
  onChange: (next: CrestConfig) => void;
  compact?: boolean;
}

const SHIELDS: Array<{ id: ShieldShape; label: string; path: string }> = [
  { id: 'classic', label: 'Klasični', path: 'M50 8 L86 20 V48 C86 72 69 87 50 94 C31 87 14 72 14 48 V20 Z' },
  { id: 'hexagon', label: 'Heksagon', path: 'M50 7 L86 27 V72 L50 93 L14 72 V27 Z' },
  { id: 'round', label: 'Okrugli', path: 'M50 9 A41 41 0 1 1 49.99 9 Z' },
  { id: 'cyber', label: 'Gejming', path: 'M21 10 H79 L88 23 V62 L50 94 L12 62 V23 Z' },
];

const PATTERNS: Array<{ id: CrestPattern; label: string }> = [
  { id: 'solid', label: 'Jednobojno' },
  { id: 'vertical', label: 'Pruge' },
  { id: 'diagonal', label: 'Dijagonala' },
  { id: 'checker', label: 'Šahovnica' },
  { id: 'chevron', label: 'Ševron' },
  { id: 'cross', label: 'Krst' },
  { id: 'lightning', label: 'Munja' },
  { id: 'rings', label: 'Krugovi' },
  { id: 'halves', label: 'Polovine' },
];

const FINISHES: Array<{ id: CrestFinish; label: string }> = [
  { id: 'matte', label: 'Mat' },
  { id: 'metallic', label: 'Metalik' },
  { id: 'carbon', label: 'Karbon' },
  { id: 'marble', label: 'Mermer' },
  { id: 'gradient', label: 'Gradijent' },
  { id: 'brushed', label: 'Brušeni' },
];

const EMBLEMS: Array<{ id: CrestEmblem; label: string }> = [
  { id: 'code', label: 'Kod' },
  { id: 'atom', label: 'Atom' },
  { id: 'book', label: 'Knjiga' },
  { id: 'crown', label: 'Kruna' },
  { id: 'wolf', label: 'Vuk' },
  { id: 'owl', label: 'Sova' },
  { id: 'compass', label: 'Šestar' },
  { id: 'bolt', label: 'Munja' },
  { id: 'swords', label: 'Mačevi' },
  { id: 'shield_star', label: 'Zvezda' },
  { id: 'flask', label: 'Epruveta' },
  { id: 'flame', label: 'Plamen' },
];

const PRESET_COLORS = [
  '#0F172A',
  '#1E293B',
  '#450A0A',
  '#064E3B',
  '#1E1B4B',
  '#431407',
  '#F59E0B',
  '#38BDF8',
  '#10B981',
  '#EF4444',
  '#A855F7',
  '#FBBF24',
  '#F8FAFC',
];

function PatternSwatch({
  pattern,
  primary,
  secondary,
}: {
  pattern: CrestPattern;
  primary: string;
  secondary: string;
}) {
  return (
    <svg viewBox="0 0 40 40" className="w-6 h-6 rounded-md border border-[#7C5D3E] shrink-0" aria-hidden="true">
      <rect width="40" height="40" fill={primary} />
      {pattern === 'vertical' && (
        <g fill={secondary} fillOpacity="0.6">
          <rect x="6" y="0" width="6" height="40" />
          <rect x="17" y="0" width="6" height="40" />
          <rect x="28" y="0" width="6" height="40" />
        </g>
      )}
      {pattern === 'diagonal' && (
        <polygon points="0,40 40,0 40,18 18,40" fill={secondary} fillOpacity="0.65" />
      )}
      {pattern === 'checker' && (
        <g fill={secondary} fillOpacity="0.55">
          <rect x="0" y="0" width="20" height="20" />
          <rect x="20" y="20" width="20" height="20" />
        </g>
      )}
      {pattern === 'chevron' && (
        <path d="M0 14 L20 26 L40 14 V22 L20 34 L0 22 Z" fill={secondary} fillOpacity="0.7" />
      )}
      {pattern === 'cross' && (
        <g fill={secondary} fillOpacity="0.65">
          <rect x="16" y="0" width="8" height="40" />
          <rect x="0" y="16" width="40" height="8" />
        </g>
      )}
      {pattern === 'lightning' && (
        <path d="M26 0 L13 19 H22 L11 40 L29 17 H20 Z" fill={secondary} fillOpacity="0.6" />
      )}
      {pattern === 'rings' && (
        <g fill="none" stroke={secondary} strokeOpacity="0.7" strokeWidth="2.5">
          <circle cx="20" cy="20" r="8" />
          <circle cx="20" cy="20" r="15" />
        </g>
      )}
      {pattern === 'halves' && (
        <rect x="20" y="0" width="20" height="40" fill={secondary} fillOpacity="0.6" />
      )}
    </svg>
  );
}

function FinishSwatch({
  finish,
  primary,
  secondary,
}: {
  finish: CrestFinish;
  primary: string;
  secondary: string;
}) {
  const uid = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 40 40" className="w-6 h-6 rounded-md border border-[#7C5D3E] shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id={`fgrad-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={primary} />
          <stop offset="100%" stopColor={secondary} stopOpacity="0.75" />
        </linearGradient>
        <linearGradient id={`fmet-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.45" />
          <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.05" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.4" />
        </linearGradient>
        <pattern id={`fcarb-${uid}`} width="6" height="6" patternUnits="userSpaceOnUse">
          <rect width="3" height="3" fill="#FFFFFF" fillOpacity="0.16" />
          <rect x="3" y="3" width="3" height="3" fill="#FFFFFF" fillOpacity="0.16" />
        </pattern>
        <pattern id={`fbrsh-${uid}`} width="4" height="4" patternUnits="userSpaceOnUse">
          <line x1="0" y1="1.5" x2="4" y2="1.5" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width="40" height="40" fill={finish === 'gradient' ? `url(#fgrad-${uid})` : primary} />
      {finish === 'metallic' && <rect width="40" height="40" fill={`url(#fmet-${uid})`} />}
      {finish === 'carbon' && <rect width="40" height="40" fill={`url(#fcarb-${uid})`} />}
      {finish === 'brushed' && <rect width="40" height="40" fill={`url(#fbrsh-${uid})`} />}
      {finish === 'marble' && (
        <path
          d="M4 10 Q16 18 35 8 M6 28 Q22 20 36 32"
          stroke="#FFFFFF"
          strokeOpacity="0.35"
          strokeWidth="2"
          fill="none"
        />
      )}
    </svg>
  );
}

export function CrestCustomizer({ config, onChange, compact = false }: Props) {
  return (
    <div className={compact ? 'space-y-3.5' : 'space-y-4'}>
      {/* 1. Shield Shape */}
      <div>
        <span className="block text-xs font-semibold text-[#4F3B27] mb-1.5">1. Oblik štita</span>
        <div className="grid grid-cols-4 gap-2">
          {SHIELDS.map((s) => {
            const active = config.shield === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onChange({ ...config, shield: s.id })}
                className={`py-2 px-2 rounded-lg text-xs font-semibold border transition-colors flex flex-col items-center gap-1 ${
                  active
                    ? 'bg-[#9E2A2B]/12 border-[#9E2A2B] text-[#7F1D1D]'
                    : 'bg-[#EAD9BC] border-[#C7AE88] text-[#4F3B27] hover:border-[#7C5D3E]'
                }`}
              >
                <svg viewBox="0 0 100 100" className="w-5 h-5" aria-hidden="true">
                  <path
                    d={s.path}
                    fill={active ? '#9E2A2B' : '#7C5D3E'}
                    fillOpacity={active ? 0.25 : 0.25}
                    stroke="currentColor"
                    strokeWidth="6"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="truncate max-w-full">{s.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Colors */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <span className="block text-xs font-semibold text-[#4F3B27] mb-1.5">Primarna boja</span>
          <div className="flex flex-wrap gap-1.5">
            {PRESET_COLORS.slice(0, 7).map((c) => (
              <button
                key={`p-${c}`}
                type="button"
                onClick={() => onChange({ ...config, primaryColor: c })}
                style={{ backgroundColor: c }}
                className={`w-6 h-6 rounded-md border transition-transform ${
                  config.primaryColor === c
                    ? 'border-[#2A1D12] ring-2 ring-[#9E2A2B] scale-110'
                    : 'border-[#7C5D3E]'
                }`}
                aria-label={`Primarna boja ${c}`}
              />
            ))}
          </div>
        </div>
        <div>
          <span className="block text-xs font-semibold text-[#4F3B27] mb-1.5">Sekundarna boja</span>
          <div className="flex flex-wrap gap-1.5">
            {PRESET_COLORS.slice(6).map((c) => (
              <button
                key={`s-${c}`}
                type="button"
                onClick={() => onChange({ ...config, secondaryColor: c })}
                style={{ backgroundColor: c }}
                className={`w-6 h-6 rounded-md border transition-transform ${
                  config.secondaryColor === c
                    ? 'border-[#2A1D12] ring-2 ring-[#9E2A2B] scale-110'
                    : 'border-[#7C5D3E]'
                }`}
                aria-label={`Sekundarna boja ${c}`}
              />
            ))}
          </div>
        </div>
        <div>
          <span className="block text-xs font-semibold text-[#4F3B27] mb-1.5">Boja okvira</span>
          <div className="flex flex-wrap gap-1.5">
            {PRESET_COLORS.slice(6).map((c) => (
              <button
                key={`b-${c}`}
                type="button"
                onClick={() => onChange({ ...config, borderColor: c })}
                style={{ backgroundColor: c }}
                className={`w-6 h-6 rounded-md border transition-transform ${
                  config.borderColor === c
                    ? 'border-[#2A1D12] ring-2 ring-[#9E2A2B] scale-110'
                    : 'border-[#7C5D3E]'
                }`}
                aria-label={`Boja okvira ${c}`}
              />
            ))}
          </div>
        </div>
      </div>

      {/* 2. Patterns */}
      <div>
        <span className="block text-xs font-semibold text-[#4F3B27] mb-1.5">2. Patern / Šara</span>
        <div className="grid grid-cols-3 gap-1.5">
          {PATTERNS.map((p) => {
            const active = config.pattern === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onChange({ ...config, pattern: p.id })}
                className={`py-1.5 px-2 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-2 ${
                  active
                    ? 'bg-[#9E2A2B]/12 border-[#9E2A2B] text-[#7F1D1D]'
                    : 'bg-[#EAD9BC] border-[#C7AE88] text-[#4F3B27] hover:border-[#7C5D3E]'
                }`}
              >
                <PatternSwatch
                  pattern={p.id}
                  primary={config.primaryColor}
                  secondary={config.secondaryColor}
                />
                <span className="truncate">{p.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Textures & Finishes */}
      <div>
        <span className="block text-xs font-semibold text-[#4F3B27] mb-1.5">3. Tekstura i finiš</span>
        <div className="grid grid-cols-3 gap-1.5">
          {FINISHES.map((f) => {
            const active = config.finish === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => onChange({ ...config, finish: f.id })}
                className={`py-1.5 px-2 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-2 ${
                  active
                    ? 'bg-[#9E2A2B]/12 border-[#9E2A2B] text-[#7F1D1D]'
                    : 'bg-[#EAD9BC] border-[#C7AE88] text-[#4F3B27] hover:border-[#7C5D3E]'
                }`}
              >
                <FinishSwatch
                  finish={f.id}
                  primary={config.primaryColor}
                  secondary={config.secondaryColor}
                />
                <span className="truncate">{f.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. Logos / Central Emblems */}
      <div>
        <span className="block text-xs font-semibold text-[#4F3B27] mb-1.5">4. Logo / Centralni amblem</span>
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
          {EMBLEMS.map((e) => {
            const active = config.emblem === e.id;
            return (
              <button
                key={e.id}
                type="button"
                onClick={() => onChange({ ...config, emblem: e.id })}
                className={`py-1.5 px-2 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 ${
                  active
                    ? 'bg-[#9E2A2B]/12 border-[#9E2A2B] text-[#7F1D1D]'
                    : 'bg-[#EAD9BC] border-[#C7AE88] text-[#4F3B27] hover:border-[#7C5D3E]'
                }`}
              >
                <span className="w-6 h-6 rounded-full bg-[#23180F] border border-[#7C5D3E] flex items-center justify-center shrink-0">
                  <svg viewBox="22 24 56 54" className="w-4 h-4" aria-hidden="true">
                    {renderEmblemPath(e.id, active ? '#FBBF24' : config.secondaryColor)}
                  </svg>
                </span>
                <span className="truncate">{e.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
