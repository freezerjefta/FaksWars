import { useId } from 'react';
import type { CrestConfig, CrestEmblem, ShieldShape } from '../../shared/types';

interface Props {
  config: CrestConfig;
  size?: number;
  className?: string;
}

const SHIELD_PATHS: Record<ShieldShape, string> = {
  classic: 'M50 6 L88 18 V48 C88 73 70 89 50 96 C30 89 12 73 12 48 V18 Z',
  hexagon: 'M50 5 L88 26 V72 L50 95 L12 72 V26 Z',
  round: 'M50 7 A43 43 0 1 1 49.99 7 Z',
  cyber: 'M20 8 H80 L90 22 V62 L50 96 L10 62 V22 Z',
};

export function renderEmblemPath(emblem: CrestEmblem, color: string) {
  switch (emblem) {
    case 'code':
      return (
        <g stroke={color} strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M38 41 L27 51 L38 61" />
          <path d="M62 41 L73 51 L62 61" />
          <path d="M54 37 L46 65" />
        </g>
      );
    case 'atom':
      return (
        <g stroke={color} strokeWidth="3" fill="none">
          <ellipse cx="50" cy="51" rx="20" ry="8" transform="rotate(30 50 51)" />
          <ellipse cx="50" cy="51" rx="20" ry="8" transform="rotate(-30 50 51)" />
          <ellipse cx="50" cy="51" rx="8" ry="20" />
          <circle cx="50" cy="51" r="3.8" fill={color} />
        </g>
      );
    case 'book':
      return (
        <g stroke={color} strokeWidth="3.2" strokeLinejoin="round" fill="none">
          <path d="M50 39 C43 35 34 35 28 38 V64 C34 61 43 61 50 65 C57 61 66 61 72 64 V38 C66 35 57 35 50 39 Z" />
          <line x1="50" y1="39" x2="50" y2="65" />
        </g>
      );
    case 'crown':
      return (
        <path
          d="M27 62 L31 39 L42 49 L50 34 L58 49 L69 39 L73 62 Z"
          fill={color}
          stroke="#23180F"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      );
    case 'wolf':
      return (
        <path
          d="M32 35 L42 44 L50 39 L58 44 L68 35 L66 56 L50 70 L34 56 Z M41 50 L45 53 M59 50 L55 53"
          fill="none"
          stroke={color}
          strokeWidth="3.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      );
    case 'owl':
      return (
        <g stroke={color} strokeWidth="3" fill="none" strokeLinejoin="round">
          <path d="M33 36 L40 42 H60 L67 36 L65 59 L50 68 L35 59 Z" />
          <circle cx="42" cy="49" r="4" fill={color} />
          <circle cx="58" cy="49" r="4" fill={color} />
          <path d="M47 55 L50 59 L53 55" />
        </g>
      );
    case 'compass':
      return (
        <g stroke={color} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <circle cx="50" cy="36" r="4" fill={color} />
          <path d="M48 39 L34 67" />
          <path d="M52 39 L66 67" />
          <path d="M38 56 H62" />
        </g>
      );
    case 'swords':
      return (
        <g stroke={color} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M33 67 L66 34 M60 34 H66 V40" />
          <path d="M67 67 L34 34 M40 34 H34 V40" />
          <path d="M32 58 L41 67 M68 58 L59 67" />
        </g>
      );
    case 'shield_star':
      return (
        <polygon
          points="50,31 55,44 69,44 58,52 62,66 50,58 38,66 42,52 31,44 45,44"
          fill={color}
          stroke="#23180F"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      );
    case 'flask':
      return (
        <g stroke={color} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M44 33 H56" />
          <path d="M46 33 V44 L34 64 C33 66 35 68 38 68 H62 C65 68 67 66 66 64 L54 44 V33" />
          <path d="M40 57 H60" />
        </g>
      );
    case 'flame':
      return (
        <path
          d="M51 30 C57 39 65 44 65 54 C65 63 58 69 50 69 C42 69 35 63 35 54 C35 48 39 42 44 38 C44 43 47 45 49 45 C47 40 48 34 51 30 Z"
          fill={color}
          stroke="#23180F"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      );
    case 'bolt':
    default:
      return (
        <path
          d="M54 30 L34 54 H49 L45 72 L66 47 H51 Z"
          fill={color}
          stroke="#23180F"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      );
  }
}

export function ClanCrestSvg({ config, size = 48, className = '' }: Props) {
  const rawId = useId();
  const uid = rawId.replace(/:/g, '');
  const shieldPath = SHIELD_PATHS[config.shield] || SHIELD_PATHS.cyber;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={`clip-${uid}`}>
          <path d={shieldPath} />
        </clipPath>
        <linearGradient id={`grad-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={config.primaryColor} />
          <stop offset="100%" stopColor={config.secondaryColor} stopOpacity="0.45" />
        </linearGradient>
        <linearGradient id={`sheen-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.28" />
          <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.02" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.32" />
        </linearGradient>
        <pattern id={`carbon-${uid}`} width="8" height="8" patternUnits="userSpaceOnUse">
          <rect width="8" height="8" fill="transparent" />
          <rect width="4" height="4" fill="#FFFFFF" fillOpacity="0.07" />
          <rect x="4" y="4" width="4" height="4" fill="#FFFFFF" fillOpacity="0.07" />
        </pattern>
        <pattern id={`brushed-${uid}`} width="6" height="6" patternUnits="userSpaceOnUse">
          <line x1="0" y1="2" x2="6" y2="2" stroke="#FFFFFF" strokeOpacity="0.08" strokeWidth="1" />
          <line x1="0" y1="5" x2="6" y2="5" stroke="#000000" strokeOpacity="0.16" strokeWidth="1" />
        </pattern>
      </defs>

      <g clipPath={`url(#clip-${uid})`}>
        {/* Base fill */}
        <rect
          width="100"
          height="100"
          fill={config.finish === 'gradient' ? `url(#grad-${uid})` : config.primaryColor}
        />

        {/* Pattern */}
        {config.pattern === 'vertical' && (
          <g fill={config.secondaryColor} fillOpacity="0.35">
            <rect x="18" y="0" width="14" height="100" />
            <rect x="43" y="0" width="14" height="100" />
            <rect x="68" y="0" width="14" height="100" />
          </g>
        )}
        {config.pattern === 'diagonal' && (
          <polygon points="0,100 100,0 100,45 45,100" fill={config.secondaryColor} fillOpacity="0.4" />
        )}
        {config.pattern === 'checker' && (
          <g fill={config.secondaryColor} fillOpacity="0.28">
            <rect x="0" y="0" width="50" height="50" />
            <rect x="50" y="50" width="50" height="50" />
          </g>
        )}
        {config.pattern === 'chevron' && (
          <path
            d="M0 38 L50 65 L100 38 V56 L50 83 L0 56 Z"
            fill={config.secondaryColor}
            fillOpacity="0.45"
          />
        )}
        {config.pattern === 'cross' && (
          <g fill={config.secondaryColor} fillOpacity="0.36">
            <rect x="42" y="0" width="16" height="100" />
            <rect x="0" y="42" width="100" height="16" />
          </g>
        )}
        {config.pattern === 'lightning' && (
          <path
            d="M65 0 L35 48 H55 L28 100 L72 44 H52 Z"
            fill={config.secondaryColor}
            fillOpacity="0.26"
          />
        )}
        {config.pattern === 'rings' && (
          <g fill="none" stroke={config.secondaryColor} strokeOpacity="0.32" strokeWidth="4">
            <circle cx="50" cy="51" r="28" />
            <circle cx="50" cy="51" r="39" />
          </g>
        )}
        {config.pattern === 'halves' && (
          <rect x="50" y="0" width="50" height="100" fill={config.secondaryColor} fillOpacity="0.32" />
        )}

        {/* Finish / Texture overlay */}
        {config.finish === 'metallic' && (
          <rect width="100" height="100" fill={`url(#sheen-${uid})`} />
        )}
        {config.finish === 'carbon' && (
          <rect width="100" height="100" fill={`url(#carbon-${uid})`} />
        )}
        {config.finish === 'brushed' && (
          <rect width="100" height="100" fill={`url(#brushed-${uid})`} />
        )}
        {config.finish === 'marble' && (
          <path
            d="M10 25 Q40 45 85 20 M15 70 Q55 50 90 80 M25 48 Q50 30 78 58"
            stroke="#FFFFFF"
            strokeOpacity="0.16"
            strokeWidth="2.5"
            fill="none"
          />
        )}

        {/* Inner emblem / logo */}
        <circle cx="50" cy="51" r="22" fill="#23180F" fillOpacity="0.72" />
        {renderEmblemPath(config.emblem, config.secondaryColor)}
      </g>

      {/* Outer Shield Border */}
      <path
        d={shieldPath}
        fill="none"
        stroke={config.borderColor}
        strokeWidth="4.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
