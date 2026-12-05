/**
 * Player condition between games: freshness (fitness) drops with minutes and
 * comes back between game days, faster with a light load, rest, a good
 * fitness coach and youth. Tired players start games with less energy and
 * get hurt more often.
 */
import { clamp } from './rng.js';
import type { League, Player, Team } from './types.js';
import { injuryChance } from './progression.js';
import { injuryMods, playerLoadOf, staffSkill, type PlayerLoad } from './staff.js';

const RECOVERY: Record<PlayerLoad, number> = { rest: 0.75, light: 0.55, normal: 0.45, hard: 0.35 };

export function fitnessOf(p: Player): number {
  return p.fitness ?? 100;
}

/** Energy a player starts a game with (1 = fully fresh). */
export function startEnergy(p: Player): number {
  return 0.7 + 0.3 * (fitnessOf(p) / 100);
}

/** Freshness lost in one game. */
export function fitnessCost(p: Player, minutes: number): number {
  const stamina = p.attrs.stamina ?? 50;
  return minutes * clamp(0.75 - (stamina - 50) * 0.006, 0.45, 1.05);
}

/** Share of the missing freshness that comes back before the next game day. */
export function recoveryRate(league: League, team: Team | undefined, p: Player): number {
  const base = RECOVERY[playerLoadOf(team, p.id)];
  const coach = team ? staffSkill(league, team, 'fitnessCoach') : 50;
  const age = p.age >= 32 ? -0.07 : p.age <= 23 ? 0.04 : 0;
  return clamp(base + (coach - 50) * 0.002 + age, 0.2, 0.9);
}

/** Fatigue makes injuries more likely: x1 when fresh, up to about x2.2 when exhausted. */
export function fatigueInjuryFactor(p: Player): number {
  return 1 + (1 - fitnessOf(p) / 100) * 2;
}

/** Chance (0..1) of an injury in the next game for a player playing his usual minutes. */
export function injuryRisk(league: League, team: Team | undefined, p: Player, minutes: number): number {
  const im = injuryMods(league, team, p.id);
  return clamp(injuryChance(minutes, p.age, p.traits.injuryProne) * im.chance * fatigueInjuryFactor(p), 0, 1);
}

/** Between game days: players of the clubs that played get some freshness back. */
export function recoverTeams(league: League, teamIds: string[]): void {
  const set = new Set(teamIds);
  for (const p of Object.values(league.players)) {
    if (!p.teamId || !set.has(p.teamId) || p.fitness === undefined) continue;
    const team = league.teams.find((t) => t.id === p.teamId);
    const f = p.fitness + (100 - p.fitness) * recoveryRate(league, team, p);
    p.fitness = f >= 99.5 ? undefined : Math.round(f * 10) / 10;
  }
}
