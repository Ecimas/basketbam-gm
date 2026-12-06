/**
 * Transfer scouting: the club's scout looks for players who would help the
 * team, follows them over time and writes a report with reasons, a hidden
 * potential range and an estimate of what the player is really worth.
 *
 * The public market value uses the league's rough idea of a player's upside.
 * The scout's worth estimate uses the player's real potential, blurred by an
 * error that shrinks with the scout's skill and with every game day the scout
 * follows the player. A good scout therefore finds bargains a weak one misses.
 *
 * Everything here is read-only and deterministic (seeded by club, player and
 * season), so a server can answer the same report on every request.
 */
import { clamp, hash01 } from '../rng.js';
import type { League, Player, Position, Team, Traits } from '../types.js';
import { POSITIONS } from '../types.js';
import { isSentDown, rosterOf } from '../ai/rotation.js';
import { contractFactor, formFactor, marketFactor } from './value.js';
import { salaryDemand } from './contracts.js';
import { wageRoom } from '../finance.js';
import { efficiency } from '../stats.js';
import { scoutAccuracy, scoutedTraits, traitThreshold } from '../scouting.js';

export const SCOUT_GROUPS = ['sht', 'ins', 'ply', 'def', 'reb'] as const;
export type ScoutGroup = (typeof SCOUT_GROUPS)[number];
export type GroupValues = Record<ScoutGroup, number>;

/** Most players one scout can follow at a time. */
export const SCOUT_FOLLOW_MAX = 8;

/** Skill groups shown to the person (same grouping as the roster). */
export function groupsOf(p: Player): GroupValues {
  const a = p.attrs;
  const avg = (...v: number[]) => v.reduce((x, y) => x + y, 0) / v.length;
  return {
    sht: avg(a.mid, a.three, a.ft),
    ins: avg(a.inside, a.dunk, a.strength),
    ply: avg(a.handling, a.passing, a.offIq),
    def: avg(a.perimDef, a.intDef, a.steal, a.block, a.defIq),
    reb: a.rebound,
  };
}

function firstTeam(league: League, team: Team): Player[] {
  return rosterOf(league, team.id)
    .filter((p) => !isSentDown(team, p))
    .sort((a, b) => b.ovr - a.ovr);
}

function groupAverage(players: Player[]): GroupValues {
  const out = { sht: 0, ins: 0, ply: 0, def: 0, reb: 0 } as GroupValues;
  if (players.length === 0) return out;
  for (const p of players) {
    const g = groupsOf(p);
    for (const k of SCOUT_GROUPS) out[k] += g[k] / players.length;
  }
  return out;
}

export interface TeamNeeds {
  /** Best first-team OVR at each natural position (0 when nobody plays it). */
  bestAt: Record<Position, number>;
  /** Second best at each position (depth). */
  secondAt: Record<Position, number>;
  /** Positions in order of need (weakest first). */
  positionOrder: Position[];
  /** Skill groups where the top eight are clearly below the division (worst first). */
  weakGroups: ScoutGroup[];
  /** Top-eight average per group, and the division's. */
  mine: GroupValues;
  division: GroupValues;
  /** Average OVR of the top eight. */
  coreOvr: number;
  wageRoom: number;
  rosterSize: number;
}

/** What the team lacks compared with its own core and its division. */
export function teamNeeds(league: League, team: Team): TeamNeeds {
  const first = firstTeam(league, team);
  const bestAt = {} as Record<Position, number>;
  const secondAt = {} as Record<Position, number>;
  for (const pos of POSITIONS) {
    const at = first.filter((p) => p.position === pos);
    bestAt[pos] = at[0]?.ovr ?? 0;
    secondAt[pos] = at[1]?.ovr ?? 0;
  }
  const core = first.slice(0, 8);
  const coreOvr = core.length ? core.reduce((s, p) => s + p.ovr, 0) / core.length : 0;
  // Need: how far the best (and second best) at a position are below the core.
  const need = (pos: Position) => coreOvr - bestAt[pos] + (coreOvr - 6 - secondAt[pos]) * 0.4;
  const positionOrder = [...POSITIONS].sort((a, b) => need(b) - need(a));

  const mine = groupAverage(core);
  const others = league.teams.filter((t) => t.id !== team.id).map((t) => groupAverage(firstTeam(league, t).slice(0, 8)));
  const division = { sht: 0, ins: 0, ply: 0, def: 0, reb: 0 } as GroupValues;
  for (const g of others) for (const k of SCOUT_GROUPS) division[k] += g[k] / Math.max(1, others.length);
  const weakGroups = SCOUT_GROUPS.filter((k) => mine[k] - division[k] <= -1.5).sort((a, b) => mine[a] - division[a] - (mine[b] - division[b]));
  return { bestAt, secondAt, positionOrder, weakGroups, mine, division, coreOvr, wageRoom: wageRoom(league, team), rosterSize: first.length };
}

/** How much of the base error is left with a scout of this skill: 1.6 (worst) .. 1 (average, 50) .. 0.4 (best). */
export function scoutSkillFactor(skill: number): number {
  return scoutAccuracy(skill);
}

/** Following a player shrinks the error: 1 on the first look, down to 0.35 after ~10 game days. */
export function followFactor(daysFollowed: number): number {
  return Math.max(0.35, 1 - 0.065 * Math.max(0, daysFollowed));
}

/** Scout skill that counts for reading character: following a player helps (+2 a game day, up to +20). */
export function effectiveTraitSkill(skill: number, daysFollowed: number): number {
  return skill + Math.min(20, Math.max(0, daysFollowed) * 2);
}
export const TRAIT_READ_SKILL = traitThreshold(false);

/**
 * What the player is really worth: the market formula with the player's real
 * potential instead of the league's public guess.
 */
export function trueWorth(p: Player, league: League): number {
  const upside = Math.max(0, p.pot - p.ovr);
  const w = p.age <= 20 ? 0.6 : p.age <= 23 ? 0.4 : p.age <= 25 ? 0.2 : 0;
  const r = p.ovr + upside * w;
  let v = 90_000 * Math.pow(1.12, r - 50);
  if (p.age >= 30) v *= Math.pow(0.82, p.age - 29);
  v *= formFactor(p) * contractFactor(p) * marketFactor(p, league.transfers, league.season);
  return Math.round(v / 1000) * 1000;
}

export type TraitBand = 'low' | 'mid' | 'high';

export interface ScoutEstimate {
  /** Potential range (equal to OVR from 27 on). */
  potLo: number;
  potHi: number;
  /** Worth estimate and its range. */
  worth: number;
  worthLo: number;
  worthHi: number;
  /** +- share of the worth estimate the scout may be off (0.05 = 5%). */
  worthError: number;
  /** Character in three bands, when the scout can read it. */
  traits: { key: keyof Traits; level: TraitBand }[] | null;
}

/** The scout's potential range for a player of another club (the real potential is always inside). */
export function scoutPotRange(team: Team, p: Player, skill: number, daysFollowed: number, season: number): { potLo: number; potHi: number } {
  let potLo = Math.round(p.ovr);
  let potHi = potLo;
  if (p.age < 27) {
    const acc = scoutSkillFactor(skill) * followFactor(daysFollowed);
    const range = Math.max(1, 8 * acc);
    const noise = hash01('tscout', team.id, p.id, season, 'pot') * 2 - 1;
    const est = clamp(p.pot + noise * range * 0.7, p.ovr, 99);
    potLo = Math.round(clamp(est - range * 0.7, p.ovr, 99));
    potHi = Math.round(clamp(est + range * 0.7, potLo, 99));
    potLo = Math.min(potLo, Math.round(p.pot));
    potHi = Math.max(potHi, Math.round(p.pot));
  }
  return { potLo, potHi };
}

/** The scout's numbers for one player. `league` is the player's league (for comparable sales). */
export function scoutEstimate(league: League, team: Team, p: Player, skill: number, daysFollowed: number): ScoutEstimate {
  const acc = scoutSkillFactor(skill) * followFactor(daysFollowed);
  const seed = (k: string) => hash01('tscout', team.id, p.id, league.season, k) * 2 - 1;

  const { potLo, potHi } = scoutPotRange(team, p, skill, daysFollowed, league.season);

  const real = Math.max(10_000, trueWorth(p, league));
  const worthError = 0.3 * acc;
  const worth = real * (1 + seed('worth') * worthError * 0.8);
  const round = (x: number) => Math.max(5_000, Math.round(x / 5_000) * 5_000);

  // Character: the same reading as on the player page, with following counting as extra skill.
  const read = scoutedTraits(team, p, effectiveTraitSkill(skill, daysFollowed));
  const traits: ScoutEstimate['traits'] = read.length ? read : null;
  return {
    potLo,
    potHi,
    worth: round(worth),
    worthLo: round(Math.min(real, worth * (1 - worthError))),
    worthHi: round(Math.max(real, worth * (1 + worthError))),
    worthError: Math.round(worthError * 100) / 100,
    traits,
  };
}

export type FitReason =
  | { key: 'starter'; position: Position; gain: number }
  | { key: 'rotation'; position: Position; gain: number }
  | { key: 'depth'; position: Position }
  | { key: 'fixes'; group: ScoutGroup; value: number; team: number }
  | { key: 'talent'; potLo: number; potHi: number }
  | { key: 'bargain'; worth: number; price: number }
  | { key: 'fairPrice' }
  | { key: 'affordable' }
  | { key: 'producer'; eff: number }
  | { key: 'contractEnding' }
  | { key: 'character'; trait: keyof Traits }
  | { key: 'prospect'; potMid: number; core: number };

export type FitConcern =
  | { key: 'overpriced'; worth: number; price: number }
  | { key: 'wages'; demand: number; room: number }
  | { key: 'aging'; age: number }
  | { key: 'noUpgrade' }
  | { key: 'injuryProne' }
  | { key: 'lazy' }
  | { key: 'notForSale' }
  | { key: 'rosterFull' };

/** Will he still improve, and by about how much (the scout's view). */
export interface ScoutOutlook {
  kind: 'grow' | 'nearPeak' | 'peak' | 'decline';
  /** Expected OVR gain still to come (grow / nearPeak), or yearly loss (decline). */
  gain: number;
  /** Seasons of growth left (grow / nearPeak). */
  years: number;
  /** Development speed from character, when the scout can read it. */
  pace: 'fast' | 'slow' | null;
}

export function scoutOutlook(p: Player, est: ScoutEstimate): ScoutOutlook {
  const ovr = Math.round(p.ovr);
  const potMid = Math.round((est.potLo + est.potHi) / 2);
  const work = est.traits?.find((x) => x.key === 'workEthic')?.level;
  const pace = work === 'high' ? 'fast' : work === 'low' ? 'slow' : null;
  const age = Math.floor(p.age);
  if (age >= 31) return { kind: 'decline', gain: age >= 33 ? 3 : 2, years: 0, pace };
  if (age >= 27) return { kind: 'peak', gain: 0, years: 0, pace };
  const gain = Math.max(0, potMid - ovr);
  // Most growth comes before 25; a little more until 27.
  const years = Math.max(1, Math.min(27, Math.max(25, age + 1)) - age);
  return { kind: gain >= 4 ? 'grow' : 'nearPeak', gain, years, pace };
}

export interface FitReport {
  /** 0..100: how well the player fits the team now and later. */
  fit: number;
  verdict: 'sign' | 'consider' | 'pass';
  reasons: FitReason[];
  concerns: FitConcern[];
  estimate: ScoutEstimate;
  outlook: ScoutOutlook;
  /** Another club's academy player (would join our academy). */
  academy: boolean;
  /** What the scout would offer as a fee (null: no transfer possible). */
  suggestedFee: number | null;
}

/**
 * The scout's view on how `p` fits `team`. `askingFee` is the owner's price
 * (0 for a free agent, null when not for sale through the market).
 */
export function scoutFit(
  team: Team,
  needs: TeamNeeds,
  p: Player,
  playerLeague: League,
  askingFee: number | null,
  skill: number,
  daysFollowed: number,
  opts: { personOwned?: boolean; rosterMax?: number } = {},
): FitReport {
  const est = scoutEstimate(playerLeague, team, p, skill, daysFollowed);
  const reasons: FitReason[] = [];
  const concerns: FitConcern[] = [];
  let score = 0;

  // Role in the team (academy players are judged on what they can become).
  const pos = p.position;
  const best = needs.bestAt[pos];
  const second = needs.secondAt[pos];
  const ovr = Math.round(p.ovr);
  const academy = p.status === 'academy' && p.teamId !== null;
  const potMid = (est.potLo + est.potHi) / 2;
  if (academy) {
    if (potMid >= needs.coreOvr - 2) {
      reasons.push({ key: 'prospect', potMid: Math.round(potMid), core: Math.round(needs.coreOvr) });
      score += 20 + Math.min(15, (potMid - needs.coreOvr) * 1.5);
    }
  } else if (best === 0 || second === 0) {
    reasons.push({ key: 'depth', position: pos });
    score += 14;
  }
  if (academy) {
    // no first-team role yet
  } else if (ovr >= best + 1) {
    reasons.push({ key: 'starter', position: pos, gain: Math.round(ovr - best) });
    score += 22 + Math.min(18, (ovr - best) * 3);
  } else if (ovr >= second + 1 && second > 0) {
    reasons.push({ key: 'rotation', position: pos, gain: Math.round(ovr - second) });
    score += 10 + Math.min(10, (ovr - second) * 2);
  } else if (best > 0 && second > 0) {
    concerns.push({ key: 'noUpgrade' });
    score -= 10;
  }
  const posNeedRank = needs.positionOrder.indexOf(pos);
  score += [8, 5, 2, 0, 0][posNeedRank] ?? 0;

  // Skill groups the team lacks.
  const g = groupsOf(p);
  for (const k of needs.weakGroups) {
    if (g[k] >= needs.mine[k] + 6 && g[k] >= needs.division[k]) {
      reasons.push({ key: 'fixes', group: k, value: Math.round(g[k]), team: Math.round(needs.mine[k]) });
      score += 8;
      break;
    }
  }

  // Upside.
  if (p.age <= 23 && est.potHi - ovr >= 6) {
    reasons.push({ key: 'talent', potLo: est.potLo, potHi: est.potHi });
    score += Math.min(16, ((est.potLo + est.potHi) / 2 - ovr) * 1.2);
  }
  if (p.age >= 31) {
    concerns.push({ key: 'aging', age: Math.floor(p.age) });
    score -= (p.age - 30) * 3;
  }

  // Production this season.
  if (p.stats.gp >= 4) {
    const eff = efficiency(p.stats) / p.stats.gp;
    if (eff >= 12 || eff >= ovr * 0.25) {
      reasons.push({ key: 'producer', eff: Math.round(eff * 10) / 10 });
      score += 4;
    }
  }

  // Price against the scout's worth estimate.
  const price = askingFee ?? (opts.personOwned ? est.worth : null);
  if (askingFee === null && !opts.personOwned) {
    concerns.push({ key: 'notForSale' });
    score -= 30;
  } else if (price !== null && price > 0) {
    if (est.worth >= price * 1.15) {
      reasons.push({ key: 'bargain', worth: est.worth, price });
      score += 10;
    } else if (est.worth <= price * 0.8) {
      concerns.push({ key: 'overpriced', worth: est.worth, price });
      score -= 10;
    } else reasons.push({ key: 'fairPrice' });
  }

  // Wages and roster room (an academy player needs neither until promoted).
  const demand = salaryDemand(p);
  if (academy) {
    // no wage yet
  } else if (demand <= needs.wageRoom) reasons.push({ key: 'affordable' });
  else {
    concerns.push({ key: 'wages', demand, room: Math.max(0, Math.round(needs.wageRoom)) });
    score -= 15;
  }
  if (!academy && opts.rosterMax !== undefined && needs.rosterSize >= opts.rosterMax) concerns.push({ key: 'rosterFull' });
  if (p.contract && p.contract.yearsLeft <= 1 && askingFee !== null && askingFee > 0) reasons.push({ key: 'contractEnding' });

  // Character, when the scout can read it.
  if (est.traits) {
    const lvl = (k: keyof Traits) => est.traits!.find((x) => x.key === k)?.level;
    if (lvl('injuryProne') === 'high') {
      concerns.push({ key: 'injuryProne' });
      score -= 8;
    }
    if (lvl('workEthic') === 'low') {
      concerns.push({ key: 'lazy' });
      score -= 4;
    }
    for (const k of ['leadership', 'workEthic', 'composure'] as const) {
      if (lvl(k) === 'high') {
        reasons.push({ key: 'character', trait: k });
        score += 3;
        break;
      }
    }
  }

  const fit = Math.round(clamp(score + 15, 0, 100));
  const blocked = concerns.some((c) => c.key === 'notForSale');
  const verdict: FitReport['verdict'] = blocked ? 'pass' : fit >= 65 ? 'sign' : fit >= 40 ? 'consider' : 'pass';
  let suggestedFee: number | null = null;
  if (askingFee !== null) suggestedFee = askingFee;
  else if (opts.personOwned) suggestedFee = Math.round((est.worth * 0.9) / 5_000) * 5_000;
  return { fit, verdict, reasons, concerns, estimate: est, outlook: scoutOutlook(p, est), academy, suggestedFee };
}

/** How many players a scout of this skill brings back from one search (5..11). */
export function scoutResultCount(skill: number): number {
  return 5 + Math.floor(clamp(skill, 0, 100) / 15);
}
