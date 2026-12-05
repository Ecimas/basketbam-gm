import type { League, Team, TeamStrategy } from '../types.js';
import { teamStrength } from './evaluate.js';
import { rosterOf } from './rotation.js';

/** Re-evaluate whether the club should push for the title or rebuild. */
export function updateStrategies(league: League): void {
  const ranked = [...league.teams].sort((a, b) => teamStrength(league, b) - teamStrength(league, a));
  const n = ranked.length;
  ranked.forEach((team, rank) => {
    if (team.controller !== 'ai') return;
    team.strategy = pickStrategy(league, team, rank / Math.max(1, n - 1));
  });
}

function pickStrategy(league: League, team: Team, rankPct: number): TeamStrategy {
  const top8 = rosterOf(league, team.id)
    .sort((a, b) => b.ovr - a.ovr)
    .slice(0, 8);
  const avgAge = top8.reduce((s, p) => s + p.age, 0) / Math.max(1, top8.length);
  if (rankPct <= 0.3) return 'contend';
  if (rankPct >= 0.7 && (avgAge >= 26.5 || team.personality.youth > 0.6)) return 'rebuild';
  if (rankPct >= 0.85) return 'rebuild';
  return 'balanced';
}
