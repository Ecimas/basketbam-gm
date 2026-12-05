import { clamp } from '../rng.js';
import type { Rng } from '../rng.js';
import type { League, Player, Team } from '../types.js';
import { ECONOMY } from '../constants.js';
import { fairSalary, valuationRating } from './value.js';
import { winPct } from '../season/standings.js';

/** What the player asks for. Ambitious players ask more; long-unsigned free agents ask less. */
export function salaryDemand(p: Player): number {
  const level = (p.ovr + valuationRating(p)) / 2;
  const base = fairSalary(level, p.age) * (0.92 + p.traits.ambition * 0.22);
  const discount = Math.max(0.45, 1 - p.faRounds * 0.12);
  return Math.max(ECONOMY.minSalary, Math.round((base * discount) / 1000) * 1000);
}

export function preferredYears(p: Player): number {
  if (p.age <= 23) return 3;
  if (p.age <= 29) return 3;
  if (p.age <= 32) return 2;
  return 1;
}

/**
 * Attractiveness of an offer to the player: money first, then winning and
 * (for ambitious players) the club's success. Loyal players favour their club.
 */
export function offerScore(league: League, p: Player, team: Team, salary: number): number {
  const success = winPct(league.standings[team.id]);
  const loyalty = p.teamId === team.id ? p.traits.loyalty * 0.15 : 0;
  return (salary / Math.max(1, salaryDemand(p))) * (1 + (success - 0.5) * (0.2 + p.traits.ambition * 0.4) + loyalty) * roleFactor(league, p, team);
}

/** Players want minutes: joining a club where they would sit deep on the bench is less attractive. */
export function roleFactor(league: League, p: Player, team: Team): number {
  let better = 0;
  for (const q of Object.values(league.players)) {
    if (q.teamId === team.id && q.status === 'roster' && q.id !== p.id && q.ovr > p.ovr) better++;
  }
  if (better < 5) return 1.05;
  if (better < 8) return 1;
  if (better < 10) return 0.88 - p.traits.ambition * 0.08;
  return 0.75 - p.traits.ambition * 0.1;
}

export function acceptsOffer(league: League, p: Player, team: Team, salary: number, rng: Rng): boolean {
  const score = offerScore(league, p, team, salary);
  const pAccept = clamp((score - 0.82) * 3.2, 0, 0.97);
  return rng.chance(pAccept);
}
