import { memo, type ReactElement } from 'react';
import { hash01, type JerseyPattern } from '@basketbam/engine';
import { isLight, shade, useSvgId } from './Jersey';

/**
 * The club's arena seen from the stands: the court in club colours, a scoreboard with the
 * club's short name and the crowd. More seats bring more tiers; the crowd fills the seats
 * as the average attendance does.
 */
export const ArenaArt = memo(function ArenaArt({ capacity, fill, board, team }: { capacity: number; fill: number; board?: string; team: { id: string; abbrev: string; colors: [string, string]; pattern?: JerseyPattern } }) {
  const [base, accent] = team.colors;
  const tiers = capacity < 7000 ? 1 : capacity < 13000 ? 2 : 3;
  const share = Math.max(0, Math.min(1, fill));
  const crowd = [base, accent, base, '#f8fafc', '#1f2937', '#f59e0b', '#ef4444', '#64748b'];
  const seat = shade(base, 0.55);

  // Far stand: rows from the court edge upwards; each tier is a block of rows.
  const rowsPerTier = 4;
  const rows: { y: number; x0: number; x1: number; r: number }[] = [];
  let y = 118;
  for (let tIdx = 0; tIdx < tiers; tIdx++) {
    for (let i = 0; i < rowsPerTier; i++) {
      const k = rows.length;
      const r = Math.max(1.5, 2.6 - k * 0.09);
      rows.push({ y, x0: 30 + k * 4, x1: 330 - k * 4, r });
      y -= r * 2.5;
    }
    y -= 5; // walkway between tiers
  }
  const top = y;
  const heads: ReactElement[] = [];
  rows.forEach((row, ri) => {
    const step = row.r * 2.35;
    for (let x = row.x0, i = 0; x <= row.x1; x += step, i++) {
      const h = hash01('seat', team.id, ri, i);
      const taken = h < share;
      heads.push(
        taken ? (
          <circle key={`${ri}-${i}`} cx={x} cy={row.y} r={row.r} fill={crowd[Math.floor(hash01('fan', ri, i) * crowd.length)]} />
        ) : (
          <rect key={`${ri}-${i}`} x={x - row.r * 0.8} y={row.y - row.r * 0.4} width={row.r * 1.6} height={row.r * 1.2} rx=".5" fill={seat} opacity=".8" />
        ),
      );
    }
  });
  const roof = useSvgId('roof');
  const spot = useSvgId('spot');
  const line = isLight(base) ? shade(base, 0.6) : '#ffffff';

  return (
    <svg className="arena-art" viewBox="0 0 360 210" role="img" aria-label={`${team.abbrev} arena`}>
      <defs>
        <linearGradient id={roof} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0b1020" />
          <stop offset="1" stopColor="#1e293b" />
        </linearGradient>
        <radialGradient id={spot} cx=".5" cy=".75" r=".6">
          <stop offset="0" stopColor="#fff" stopOpacity=".35" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="360" height="210" fill={`url(#${roof})`} />
      {/* Roof lights. */}
      {Array.from({ length: 9 }, (_, i) => (
        <circle key={i} cx={20 + i * 40} cy="8" r="2.2" fill="#fde68a" opacity=".9" />
      ))}
      {/* Stand wall behind the crowd in club colour. */}
      <path d={`M10 ${top - 4} L350 ${top - 4} L350 126 L10 126Z`} fill={shade(base, 0.7)} />
      {/* Hanging banners in the club colours. */}
      {[40, 300].map((x) => (
        <g key={x}>
          <rect x={x} y="14" width="20" height="30" fill={base} />
          <path d={`M${x} 44 L${x + 10} 50 L${x + 20} 44Z`} fill={base} />
          <rect x={x} y="14" width="20" height="4" fill={accent} />
          <rect x={x + 8} y="22" width="4" height="16" fill={accent} opacity=".9" />
        </g>
      ))}
      {heads}
      {/* Advertising boards along the court. */}
      <rect x="18" y="122" width="324" height="8" fill={base} />
      <g fill={accent} opacity=".9" fontSize="6" fontWeight="700" style={{ fontFamily: 'var(--num)' }}>
        {[50, 130, 210, 290].map((x) => (
          <text key={x} x={x} y="128.5" textAnchor="middle">
            {team.abbrev}
          </text>
        ))}
      </g>
      {/* The court in perspective, painted in club colours. */}
      <path d="M40 130 L320 130 L358 210 L2 210Z" fill="#d9a066" />
      <path d="M40 130 L320 130 L358 210 L2 210Z" fill={`url(#${spot})`} />
      {Array.from({ length: 10 }, (_, i) => (
        <path key={i} d={`M${40 + i * 31} 130 L${2 + i * 39.5} 210`} stroke="#c58c55" strokeWidth=".6" />
      ))}
      <path d="M48 134 L312 134 L346 206 L14 206Z" stroke={line} strokeWidth="1.3" fill="none" />
      <path d="M180 134 L180 206" stroke={line} strokeWidth="1.3" />
      <ellipse cx="180" cy="168" rx="26" ry="10" fill={base} stroke={line} strokeWidth="1.3" />
      <text x="180" y="171.5" textAnchor="middle" fontSize="10" fontWeight="800" fill={accent} style={{ fontFamily: 'var(--num)' }}>
        {team.abbrev}
      </text>
      <path d="M48 152 L86 152 L94 188 L33 188Z" fill={base} opacity=".85" stroke={line} strokeWidth="1.1" />
      <path d="M312 152 L274 152 L266 188 L327 188Z" fill={base} opacity=".85" stroke={line} strokeWidth="1.1" />
      {/* Baskets at both ends, seen from the side. */}
      {[1, -1].map((d) => {
        const x = d === 1 ? 22 : 338;
        return (
          <g key={d}>
            <path d={`M${x} 196 L${x} 140 L${x + d * 18} 140`} stroke="#334155" strokeWidth="3" fill="none" />
            <rect x={d === 1 ? x - 6 : x - 6} y="191" width="12" height="6" rx="1.5" fill={base} />
            <rect x={x + d * 18 - 1.2} y="126" width="2.4" height="20" fill="#f8fafc" stroke="#94a3b8" strokeWidth=".5" />
            <ellipse cx={x + d * 25} cy="143" rx="6.5" ry="1.8" fill="none" stroke="#ea580c" strokeWidth="1.6" />
            <path d={`M${x + d * 19} 143 L${x + d * 22} 152 L${x + d * 28} 152 L${x + d * 31} 143`} stroke="#f1f5f9" strokeWidth=".6" fill="none" opacity=".8" />
          </g>
        );
      })}
      {/* Scoreboard over centre court. */}
      <line x1="180" y1="0" x2="180" y2="16" stroke="#475569" strokeWidth="1.2" />
      <rect x="146" y="16" width="68" height="34" rx="4" fill="#0f172a" stroke={base} strokeWidth="2" />
      <rect x="150" y="20" width="60" height="9" rx="1.5" fill={base} />
      <text x="180" y="27.5" textAnchor="middle" fontSize="7.5" fontWeight="800" fill={accent} style={{ fontFamily: 'var(--num)' }}>
        {team.abbrev}
      </text>
      <text x="180" y="45" textAnchor="middle" fontSize="13" fontWeight="800" fill="#fbbf24" style={{ fontFamily: 'var(--num)', letterSpacing: 1 }}>
        {board ?? `${Math.round(share * 100)}%`}
      </text>
    </svg>
  );
});
