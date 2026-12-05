import { hash01, clamp } from './rng.js';
import type { Player, Team } from './types.js';

/**
 * What a team believes a player's potential is. AI teams use this, never the
 * hidden `pot`, so they play by the same rules as humans. Error shrinks for
 * the team's own players (they watch them every day) and with age.
 */
export function scoutedPotential(team: Team | null, p: Player): number {
  if (p.age >= 27) return p.ovr;
  const own = team !== null && p.teamId === team.id;
  const range = own ? 4 : 8;
  const seed = team ? team.id : 'public';
  const noise = (hash01(seed, p.id, Math.floor(p.age)) * 2 - 1) * range;
  return Math.round(clamp(p.pot + noise, p.ovr, 99));
}
