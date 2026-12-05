import type { League, TeamRecord } from '../types.js';

export function initStandings(league: League): Record<string, TeamRecord> {
  const out: Record<string, TeamRecord> = {};
  for (const t of league.teams) out[t.id] = { teamId: t.id, w: 0, l: 0, pf: 0, pa: 0 };
  return out;
}

export function sortedStandings(league: League): TeamRecord[] {
  return Object.values(league.standings).sort((a, b) => {
    const pa = a.w / Math.max(1, a.w + a.l);
    const pb = b.w / Math.max(1, b.w + b.l);
    if (pb !== pa) return pb - pa;
    return b.pf - b.pa - (a.pf - a.pa);
  });
}

export function winPct(r: TeamRecord | undefined): number {
  if (!r || r.w + r.l === 0) return 0.5;
  return r.w / (r.w + r.l);
}
