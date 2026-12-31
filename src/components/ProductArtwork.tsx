import type { ProductRecord } from '../types/shop';

interface ProductArtworkProps {
  finish: ProductRecord['finish'];
  className?: string;
}

const PALETTES: Record<
  ProductRecord['finish'],
  { shell: string; shellHi: string; seam: string; caseFill: string; glow: string }
> = {
  pearl: {
    shell: '#d5d1cf',
    shellHi: '#f4efea',
    seam: '#e3c8b4',
    caseFill: '#2c2220',
    glow: '#ffd9c2',
  },
  champagne: {
    shell: '#ceb49d',
    shellHi: '#f0dbc7',
    seam: '#9c785c',
    caseFill: '#2a201d',
    glow: '#ffd6b0',
  },
  obsidian: {
    shell: '#3d3330',
    shellHi: '#6b5a54',
    seam: '#d6b398',
    caseFill: '#1a1312',
    glow: '#ffc69d',
  },
};

/**
 * Bespoke procedural vector studio render matching Auvane's pearl, champagne,
 * and obsidian hardware silhouettes (zero external images or broken URLs).
 */
export function ProductArtwork({ finish, className = '' }: ProductArtworkProps) {
  const c = PALETTES[finish];
  return (
    <svg
      viewBox="0 0 220 150"
      className={className}
      fill="none"
      role="img"
      aria-label={`${finish} Auvane hearing aids illustration`}
    >
      <defs>
        <radialGradient id={`glow-${finish}`} cx="50%" cy="55%" r="55%">
          <stop offset="0%" stopColor={c.glow} stopOpacity="0.22" />
          <stop offset="100%" stopColor="#1c1413" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`body-${finish}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={c.shellHi} />
          <stop offset="65%" stopColor={c.shell} />
          <stop offset="100%" stopColor={c.caseFill} />
        </linearGradient>
      </defs>

      <rect width="220" height="150" rx="18" fill="#181110" />
      <ellipse cx="110" cy="78" rx="88" ry="56" fill={`url(#glow-${finish})`} />

      {/* Charging case silhouette */}
      <rect
        x="42"
        y="40"
        width="136"
        height="82"
        rx="32"
        fill={c.caseFill}
        stroke={c.seam}
        strokeOpacity="0.38"
        strokeWidth="1.2"
      />
      <rect
        x="54"
        y="50"
        width="112"
        height="62"
        rx="24"
        fill="#15100f"
        stroke={c.shell}
        strokeOpacity="0.16"
      />

      {/* Left hearing aid */}
      <g transform="translate(82 78)">
        <path
          d="M 8 -20 C -2 -10, -10 2, -10 20 C -10 28, -4 31, 2 31 C 8 31, 13 24, 14 14 C 15 0, 14 -12, 8 -20 Z"
          fill={`url(#body-${finish})`}
        />
        <path
          d="M 4 -15 C -2 -6, -6 6, -5 22"
          stroke={c.seam}
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path
          d="M 10 -18 C 18 -24, 24 -18, 24 -4"
          stroke="#dcd4ce"
          strokeWidth="1.6"
          strokeLinecap="round"
          fill="none"
        />
        <ellipse cx="24" cy="-1" rx="5.5" ry="4" fill="#dcd4ce" />
      </g>

      {/* Right hearing aid (mirrored) */}
      <g transform="translate(138 78) scale(-1 1)">
        <path
          d="M 8 -20 C -2 -10, -10 2, -10 20 C -10 28, -4 31, 2 31 C 8 31, 13 24, 14 14 C 15 0, 14 -12, 8 -20 Z"
          fill={`url(#body-${finish})`}
        />
        <path
          d="M 4 -15 C -2 -6, -6 6, -5 22"
          stroke={c.seam}
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path
          d="M 10 -18 C 18 -24, 24 -18, 24 -4"
          stroke="#dcd4ce"
          strokeWidth="1.6"
          strokeLinecap="round"
          fill="none"
        />
        <ellipse cx="24" cy="-1" rx="5.5" ry="4" fill="#dcd4ce" />
      </g>

      {/* Subtle status dot on case */}
      <circle cx="110" cy="112" r="2" fill={c.glow} />
    </svg>
  );
}
