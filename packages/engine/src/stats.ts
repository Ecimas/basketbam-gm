import type { StatLine } from './types.js';

export function emptyStats(): StatLine {
  return { gp: 0, gs: 0, min: 0, pts: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, orb: 0, drb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0, pm: 0 };
}

export function addStats(into: StatLine, add: StatLine): void {
  for (const k of Object.keys(into) as (keyof StatLine)[]) into[k] += add[k];
}

/** Simple per-game efficiency (similar to the classic EFF formula). */
export function efficiency(s: StatLine): number {
  const missedFg = s.fga - s.fgm;
  const missedFt = s.fta - s.ftm;
  return s.pts + s.orb + s.drb + s.ast + s.stl + s.blk - missedFg - missedFt - s.tov;
}
