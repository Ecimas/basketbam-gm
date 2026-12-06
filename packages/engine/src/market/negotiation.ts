/**
 * Why a player or a club said no, and what would interest them.
 *
 * Everything here reads the same numbers `acceptsOffer` and `aiAskingFee`
 * use, so the words shown to a manager match the real decision. A club's
 * scout sees a player's salary wish only roughly: the worse the scout, the
 * wider (and more off-centre) the range.
 */
import { clamp, hash01 } from '../rng.js';
import type { League, Player, Team } from '../types.js';
import { RULES } from '../constants.js';
import { rosterOf } from '../ai/rotation.js';
import { winPct } from '../season/standings.js';
import { roleFactor, salaryDemand, preferredYears } from './contracts.js';
import { scoutAccuracy } from '../scouting.js';

/** Offer score at which a player says yes about 80% of the time. */
const LIKELY_SCORE = 0.82 + 0.8 / 3.2;

export type RefusalReason = 'salary' | 'role' | 'winning' | 'years' | 'luck';

export interface PlayerWishes {
  /** Salary range the club believes he wants (per season). */
  salaryLo: number;
  salaryHi: number;
  /** Salary the club's people would offer for a likely yes (top of their estimate). */
  salaryLikely: number;
  years: number;
  /** Players on the offering club who are better than him. */
  betterPlayers: number;
  /** He would get real minutes there. */
  roleOk: boolean;
  /** He cares about playing for a winning club. */
  wantsWinner: boolean;
  /** The offering club wins enough for him. */
  winnerOk: boolean;
  /** Rough chance (0..1) he says yes at the club's estimate of his wish. */
  chance: number;
}

function successFactor(league: League, p: Player, team: Team): number {
  const success = winPct(league.standings[team.id]);
  const loyalty = p.teamId === team.id ? p.traits.loyalty * 0.15 : 0;
  return 1 + (success - 0.5) * (0.2 + p.traits.ambition * 0.4) + loyalty;
}

function yearsFactor(p: Player, years: number): number {
  return 1 - Math.abs(Math.round(years) - preferredYears(p)) * 0.04;
}

/** Chance (0..1) that the player accepts these terms from this club. */
export function acceptChance(league: League, p: Player, team: Team, salary: number, years: number): number {
  const score = ((salary * yearsFactor(p, years)) / Math.max(1, salaryDemand(p))) * successFactor(league, p, team) * roleFactor(league, p, team);
  return clamp((score - 0.82) * 3.2, 0, 0.97);
}

/** Salary that gives a likely yes at his preferred length (exact, not what a club sees). */
export function likelySalary(league: League, p: Player, team: Team): number {
  const m = successFactor(league, p, team) * roleFactor(league, p, team);
  return Math.round((salaryDemand(p) * LIKELY_SCORE) / Math.max(0.3, m) / 1000) * 1000;
}

/**
 * What the player wants from this club, as the club's scout sees it.
 * `scoutSkill` 0-100; own players are known well whatever the scout.
 */
export function playerWishes(league: League, p: Player, team: Team, scoutSkill: number): PlayerWishes {
  const own = p.teamId === team.id;
  const spread = own ? 0.04 : 0.12 * scoutAccuracy(scoutSkill);
  // Off-centre by a fixed amount for this club and player, so the range still holds the truth.
  const bias = (hash01('wish', team.id, p.id, league.season) * 2 - 1) * spread * 0.8;
  const round = (x: number) => Math.max(1000, Math.round(x / 1000) * 1000);
  const demand = salaryDemand(p);
  const likely = likelySalary(league, p, team);
  let better = 0;
  for (const q of Object.values(league.players)) if (q.teamId === team.id && q.status === 'roster' && q.id !== p.id && q.ovr > p.ovr) better++;
  const wantsWinner = p.traits.ambition >= 0.55;
  const success = winPct(league.standings[team.id]);
  const salaryLikely = round(likely * (1 + bias + spread));
  return {
    salaryLo: round(demand * (1 + bias - spread)),
    salaryHi: round(demand * (1 + bias + spread)),
    salaryLikely,
    years: preferredYears(p),
    betterPlayers: better,
    roleOk: roleFactor(league, p, team) >= 1,
    wantsWinner,
    winnerOk: !wantsWinner || success >= 0.45,
    chance: Math.round(acceptChance(league, p, team, demand * (1 + bias), preferredYears(p)) * 100) / 100,
  };
}

/**
 * Why a player turned these terms down, most important first. 'luck' means
 * the offer was fair and he still said no (worth trying again).
 */
export function refusalReasons(league: League, p: Player, team: Team, salary: number, years: number): RefusalReason[] {
  const out: RefusalReason[] = [];
  if (salary * yearsFactor(p, years) < likelySalary(league, p, team) * 0.97) out.push('salary');
  if (roleFactor(league, p, team) < 1) out.push('role');
  if (successFactor(league, p, team) < 0.97 && p.traits.ambition >= 0.4) out.push('winning');
  if (Math.abs(Math.round(years) - preferredYears(p)) >= 1) out.push('years');
  if (out.length === 0) out.push('luck');
  return out;
}

export type ClubStance = 'keyPlayer' | 'starter' | 'squad' | 'rebuilding' | 'academy' | 'thinRoster' | 'freeAgent' | 'person';

/** How an AI club looks at selling this player (mirrors `aiAskingFee`). */
export function clubStance(league: League, p: Player): ClubStance {
  if (!p.teamId || p.status === 'freeAgent') return 'freeAgent';
  const owner = league.teams.find((t) => t.id === p.teamId);
  if (!owner || owner.controller !== 'ai') return 'person';
  const roster = rosterOf(league, owner.id).sort((a, b) => b.ovr - a.ovr);
  if (p.status === 'roster' && roster.length <= RULES.rosterMin) return 'thinRoster';
  if (p.status === 'academy') return 'academy';
  if (owner.strategy === 'rebuild') return 'rebuilding';
  const rank = roster.findIndex((q) => q.id === p.id);
  if (rank >= 0 && rank <= 1) return 'keyPlayer';
  if (rank >= 0 && rank <= 4) return 'starter';
  return 'squad';
}
