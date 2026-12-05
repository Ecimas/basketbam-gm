import { hash01, clamp } from './rng.js';
import type { Player, Team, Traits } from './types.js';

/** Average scout (and clubs without one): the old fixed error. */
export const NEUTRAL_SCOUT = 50;

/**
 * How much of the base error is left with a scout of this skill:
 * 1 for an average scout (50), 0.4 for the best (100), 1.6 for the worst (0).
 */
export function scoutAccuracy(scoutSkill = NEUTRAL_SCOUT): number {
  return ((100 - clamp(scoutSkill, 0, 100)) / 50) * 0.6 + 0.4;
}

/** Largest possible error (in POT points) of a team's estimate of this player. */
export function scoutRange(team: Team | null, p: Player, scoutSkill = NEUTRAL_SCOUT): number {
  if (p.age >= 27) return 0;
  const own = team !== null && p.teamId === team.id;
  return (own ? 4 : 8) * scoutAccuracy(scoutSkill);
}

/**
 * What a team believes a player's potential is. AI teams use this, never the
 * hidden `pot`, so they play by the same rules as humans. Error shrinks for
 * the team's own players (they watch them every day), with age and with a
 * better scout.
 */
export function scoutedPotential(team: Team | null, p: Player, scoutSkill = NEUTRAL_SCOUT): number {
  if (p.age >= 27) return p.ovr;
  const range = scoutRange(team, p, scoutSkill);
  const seed = team ? team.id : 'public';
  const noise = (hash01(seed, p.id, Math.floor(p.age)) * 2 - 1) * range;
  return Math.round(clamp(p.pot + noise, p.ovr, 99));
}

export type TraitLevel = 'low' | 'mid' | 'high';
export const TRAIT_KEYS: readonly (keyof Traits)[] = ['workEthic', 'injuryProne', 'leadership', 'ambition', 'loyalty', 'composure'];

/** Scout skill needed to read hidden traits: lower for the club's own players. */
export function traitThreshold(own: boolean): number {
  return own ? 40 : 60;
}

/**
 * The scout's view of a player's hidden traits, in three bands. Empty when
 * the scout is not good enough. A weaker scout can still be wrong by a band.
 */
export function scoutedTraits(team: Team | null, p: Player, scoutSkill = NEUTRAL_SCOUT): { key: keyof Traits; level: TraitLevel }[] {
  const own = team !== null && p.teamId === team.id;
  if (scoutSkill < traitThreshold(own)) return [];
  const err = 0.35 * (1 - clamp(scoutSkill, 0, 100) / 100) * (own ? 0.6 : 1);
  return TRAIT_KEYS.map((key) => {
    const noise = (hash01(team ? team.id : 'public', p.id, key) * 2 - 1) * err;
    const v = p.traits[key] + noise;
    return { key, level: v < 0.35 ? 'low' : v > 0.65 ? 'high' : 'mid' };
  });
}
