import { useId } from 'react';
import type { JerseyPattern } from '@basketbam/engine';

/** Darken a #rrggbb colour by a share (0..1). */
export function shade(hex: string, by: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * (1 - by)))).toString(16).padStart(2, '0');
  return `#${f(n >> 16)}${f((n >> 8) & 255)}${f(n & 255)}`;
}

/** Light colours get dark text and the other way round. */
export function isLight(hex: string): boolean {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return false;
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 170;
}

/** A clip-path id that is safe inside url(#…). */
export function useSvgId(prefix: string): string {
  return prefix + useId().replace(/[^a-zA-Z0-9]/g, '');
}

/** The pattern of a kit drawn inside a box (the caller clips it to the shirt). */
export function PatternLayer({ pattern, base, accent, x, y, w, h }: { pattern: JerseyPattern; base: string; accent: string; x: number; y: number; w: number; h: number }) {
  switch (pattern) {
    case 'plain':
      return null;
    case 'stripes':
      return (
        <g fill={accent}>
          {Array.from({ length: 7 }, (_, i) => (
            <rect key={i} x={x + (i * w) / 6 - w / 24} y={y} width={w / 12} height={h} />
          ))}
        </g>
      );
    case 'pins':
      return (
        <g fill={accent} opacity=".75">
          {Array.from({ length: 11 }, (_, i) => (
            <rect key={i} x={x + (i * w) / 10 - w / 80} y={y} width={w / 40} height={h} />
          ))}
        </g>
      );
    case 'sides':
      return (
        <g fill={accent}>
          <rect x={x} y={y} width={w * 0.15} height={h} />
          <rect x={x + w * 0.85} y={y} width={w * 0.15} height={h} />
        </g>
      );
    case 'sash':
      return <polygon points={`${x + w * 0.08},${y} ${x + w * 0.36},${y} ${x + w * 0.92},${y + h} ${x + w * 0.64},${y + h}`} fill={accent} />;
    case 'band':
      return <rect x={x} y={y + h * 0.3} width={w} height={h * 0.15} fill={accent} />;
    case 'fade':
      return (
        <g fill={accent}>
          {Array.from({ length: 6 }, (_, i) => (
            <rect key={i} x={x} y={y + h * (0.45 + i * 0.1)} width={w} height={h * 0.1 + 0.5} opacity={0.15 + i * 0.15} />
          ))}
        </g>
      );
    case 'split':
      return <rect x={x + w / 2} y={y} width={w / 2} height={h} fill={shade(base, 0.3)} />;
  }
}

const SHIRT = 'M32 4 Q50 20 68 4 L80 6 Q80 26 94 34 L94 106 Q50 112 6 106 L6 34 Q20 26 20 6 Z';

/** A club's shirt from the front: kit pattern, trim, short club name and a number. */
export function JerseyArt({ pattern, base, accent, number, label, size = 120 }: { pattern: JerseyPattern; base: string; accent: string; number?: number | string; label?: string; size?: number }) {
  const clip = useSvgId('kit');
  const ink = accent;
  const outline = isLight(ink) ? (isLight(base) ? '#111827' : shade(base, 0.45)) : '#ffffff';
  return (
    <svg className="kit" width={size} height={(size * 110) / 100} viewBox="0 0 100 110" role="img" aria-label={label ?? ''}>
      <defs>
        <clipPath id={clip}>
          <path d={SHIRT} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect width="100" height="110" fill={base} />
        <PatternLayer pattern={pattern} base={base} accent={accent} x={0} y={0} w={100} h={110} />
        {/* A little shading on the sides gives the cloth some shape. */}
        <rect x="0" y="0" width="14" height="110" fill="#000" opacity=".08" />
        <rect x="86" y="0" width="14" height="110" fill="#000" opacity=".08" />
      </g>
      <path d="M32 4 Q50 20 68 4" stroke={accent} strokeWidth="4" fill="none" />
      <path d="M20 6 Q20 26 6 34" stroke={accent} strokeWidth="3.4" fill="none" />
      <path d="M80 6 Q80 26 94 34" stroke={accent} strokeWidth="3.4" fill="none" />
      <path d={SHIRT} stroke="rgba(0,0,0,.25)" strokeWidth=".8" fill="none" />
      {label && (
        <text x="50" y="43" textAnchor="middle" fontSize="11" fontWeight="700" fill={ink} stroke={outline} strokeWidth=".6" paintOrder="stroke" style={{ fontFamily: 'var(--num)', letterSpacing: 1 }}>
          {label}
        </text>
      )}
      {number !== undefined && (
        <text x="50" y="84" textAnchor="middle" fontSize="36" fontWeight="800" fill={ink} stroke={outline} strokeWidth="1.4" paintOrder="stroke" style={{ fontFamily: 'var(--num)' }}>
          {number}
        </text>
      )}
    </svg>
  );
}
