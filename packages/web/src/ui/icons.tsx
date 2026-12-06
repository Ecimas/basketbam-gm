import type { ReactElement } from 'react';

const base = { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const, 'aria-hidden': true };

export const Icons = {
  home: () => (
    <svg {...base}>
      <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
    </svg>
  ),
  roster: () => (
    <svg {...base}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.5-4 3-6 6.5-6s6 2 6.5 6" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M16 14c3 0 5 2 5.5 5" />
    </svg>
  ),
  market: () => (
    <svg {...base}>
      <path d="M4 7h16l-1.5 12a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z" />
      <path d="M8.5 7a3.5 3.5 0 0 1 7 0" />
    </svg>
  ),
  league: () => (
    <svg {...base}>
      <path d="M7 4h10v5a5 5 0 0 1-10 0z" />
      <path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3M12 14v4M8 20h8" />
    </svg>
  ),
  more: () => (
    <svg {...base}>
      <circle cx="5" cy="12" r="1.6" />
      <circle cx="12" cy="12" r="1.6" />
      <circle cx="19" cy="12" r="1.6" />
    </svg>
  ),
  club: () => (
    <svg {...base}>
      <path d="M3 10l9-5 9 5" />
      <path d="M5 10v9h14v-9M9 19v-5h6v5" />
    </svg>
  ),
  bell: () => (
    <svg {...base}>
      <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
      <path d="M10 20.5a2 2 0 0 0 4 0" />
    </svg>
  ),
  back: () => (
    <svg {...base} strokeWidth={2.2}>
      <path d="M15 5l-7 7 7 7" />
    </svg>
  ),
  play: () => (
    <svg {...base}>
      <path d="M7 5l12 7-12 7z" fill="currentColor" />
    </svg>
  ),
} satisfies Record<string, () => ReactElement>;
