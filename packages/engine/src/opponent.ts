import { clamp, hash01 } from './rng.js';
import { finishing, heightRating, offensiveRating } from './ratings.js';
import { staffSkill } from './staff.js';
import { isSentDown, rosterOf } from './ai/rotation.js';
import type { League, Player, Tactics, Team } from './types.js';

/*
 * Opponent scouting and the game plan for one opponent.
 *
 * The club's scout watches the next opponent: shot profile, leaders, and how
 * the rotation compares with the league in each part of the game. A better
 * scout sees the numbers more exactly and prepares the plan better (the plan
 * works more strongly in the match).
 *
 * A game plan is what the coach drills for that opponent:
 *  - stop one player (best defender shadows him, help comes early): he shoots
 *    less and worse, his teammates get a bit more room;
 *  - protect the perimeter or the paint: those shots get harder, the others easier;
 *  - tactics for this game only.
 * Every club gets a plan. AI clubs, and people who did not make one, get the
 * assistant's automatic plan, which is prepared less thoroughly.
 */

export type DefendFocus = 'balanced' | 'perimeter' | 'paint';

export type ShotVolume = 'low' | 'normal' | 'high';
export type ShotZone = 'auto' | 'three' | 'mid' | 'inside';
/** How one of our players should shoot in this game. */
export interface PlayerRole {
  volume: ShotVolume;
  zone: ShotZone;
}

export interface GamePlan {
  opponentId: string;
  /** Our player the offence runs through (more shots, more pressure on him). */
  focusPlayerId?: string | null;
  /** Opponent defender our plays attack (we look for the man he guards). */
  attackPlayerId?: string | null;
  /** Our player who takes the last shots of a close game. */
  clutchPlayerId?: string | null;
  /** Shot volume and preferred zone per our player. */
  roles?: Record<string, PlayerRole>;
  /** Who guards whom: opponent player id -> our defender id. */
  matchups?: Record<string, string>;
  /** Opponent player to take away; null = nobody in particular. */
  stopPlayerId: string | null;
  defend: DefendFocus;
  /** Tactics for this game only; null = the club's usual tactics. */
  tactics: Tactics | null;
}

/** What the match engine needs from a plan. */
export interface MatchPlan {
  focusPlayerId?: string | null;
  attackPlayerId?: string | null;
  clutchPlayerId?: string | null;
  roles?: Record<string, PlayerRole>;
  matchups?: Record<string, string>;
  stopPlayerId: string | null;
  defend: DefendFocus;
  /** How well it was prepared, about 0.5..1.1. */
  quality: number;
}

/** Areas of the game compared in a report. */
export const REPORT_AREAS = ['three', 'inside', 'playmaking', 'rebounding', 'perimDef', 'intDef', 'athleticism', 'depth'] as const;
export type ReportArea = (typeof REPORT_AREAS)[number];

export interface ScoutedPlayer {
  id: string;
  /** Scout's estimate of the overall rating. */
  ovr: number;
  /** Scoring threat 0..100 (scout's estimate). */
  threat: number;
  ppg: number | null;
  rpg: number | null;
  apg: number | null;
  injured: boolean;
}

export interface OpponentScouting {
  opponentId: string;
  scoutSkill: number;
  /** +- points the scout may be off on a rating. */
  error: number;
  /** Plan preparation quality for a plan the manager makes (auto plans get less). */
  prepQuality: number;
  games: number;
  ppg: number | null;
  oppPpg: number | null;
  /** Share of field-goal attempts that are threes (season stats, else estimate from ratings). */
  threeShare: number;
  leagueThreeShare: number;
  tactics: Tactics;
  /** Opponent minus league average per area (scout's estimate). */
  areas: Record<ReportArea, number>;
  /** Our club minus league average per area (exact: our own players). */
  mine: Record<ReportArea, number>;
  /** Up to 4 biggest scoring threats, most dangerous first. */
  leaders: ScoutedPlayer[];
  injured: string[];
  suggested: GamePlan;
}

/** How much a rating estimate may be off, from the scout's skill (50 = average scout). */
export function scoutError(skill: number): number {
  return Math.round(clamp(2 + (100 - skill) / 10, 2, 11));
}

/** Preparation quality of a manager's plan. */
export function prepQuality(skill: number): number {
  return clamp(0.7 + skill / 250, 0.72, 1.1);
}
/** The assistant's automatic plan is prepared with less detail. */
export const AUTO_PLAN_SHARE = 0.75;

function healthyRotation(league: League, team: Team): Player[] {
  const all = rosterOf(league, team.id).filter((p) => !isSentDown(team, p));
  const order = new Map(team.rotation.map((id, i) => [id, i]));
  all.sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99) || b.ovr - a.ovr);
  return all.filter((p) => p.injuryGames === 0);
}

function areaValues(players: Player[]): Record<ReportArea, number> {
  const top = players.slice(0, 8);
  const w = top.map((_, i) => (i < 5 ? 1 : 0.6));
  const wsum = w.reduce((s, x) => s + x, 0) || 1;
  const avg = (f: (p: Player) => number) => top.reduce((s, p, i) => s + f(p) * (w[i] as number), 0) / wsum;
  const bench = players.slice(5, 10);
  return {
    three: avg((p) => p.attrs.three),
    inside: avg((p) => finishing(p.attrs)),
    playmaking: avg((p) => (p.attrs.handling + p.attrs.passing) / 2),
    rebounding: avg((p) => p.attrs.rebound * 0.8 + (heightRating(p.heightCm, p.wingspanCm) - 50) * 0.4 + 10),
    perimDef: avg((p) => p.attrs.perimDef * 0.8 + p.attrs.steal * 0.2),
    intDef: avg((p) => p.attrs.intDef * 0.7 + p.attrs.block * 0.3),
    athleticism: avg((p) => (p.attrs.speed + p.attrs.stamina + p.attrs.jumping) / 3),
    depth: bench.length ? bench.reduce((s, p) => s + p.ovr, 0) / bench.length : 30,
  };
}

interface LeagueCache {
  key: string;
  areas: Record<ReportArea, number>;
  threeShare: number;
}
const leagueCache = new WeakMap<League, LeagueCache>();

/** League-wide averages, computed once per round (they barely move within a day). */
function leagueBaseline(league: League): LeagueCache {
  const key = `${league.season}:${league.phase}:${league.round}`;
  const hit = leagueCache.get(league);
  if (hit && hit.key === key) return hit;
  let lgFga = 0;
  let lgTpa = 0;
  for (const p of Object.values(league.players)) {
    if (p.status !== 'roster') continue;
    lgFga += p.stats.fga;
    lgTpa += p.stats.tpa;
  }
  // Before games are played, compare like with like: the same rating-based estimate for every club.
  const est = () => league.teams.reduce((sum, t) => sum + estimatedThreeShare(healthyRotation(league, t), t.tactics), 0) / Math.max(1, league.teams.length);
  const v: LeagueCache = { key, areas: leagueAreaAverages(league), threeShare: lgFga >= 500 ? lgTpa / lgFga : est() };
  leagueCache.set(league, v);
  return v;
}

function leagueAreaAverages(league: League): Record<ReportArea, number> {
  const sum = Object.fromEntries(REPORT_AREAS.map((k) => [k, 0])) as Record<ReportArea, number>;
  for (const t of league.teams) {
    const v = areaValues(healthyRotation(league, t));
    for (const k of REPORT_AREAS) sum[k] += v[k];
  }
  for (const k of REPORT_AREAS) sum[k] /= Math.max(1, league.teams.length);
  return sum;
}

/** Threes per field-goal attempt from season stats; null before any games. */
function statThreeShare(players: Player[]): number | null {
  let fga = 0;
  let tpa = 0;
  for (const p of players) {
    fga += p.stats.fga;
    tpa += p.stats.tpa;
  }
  return fga >= 60 ? tpa / fga : null;
}

/** Rough three share from ratings and tactics (used before games are played). */
function estimatedThreeShare(players: Player[], tactics: Tactics): number {
  const top = players.slice(0, 8);
  if (top.length === 0) return 0.33;
  let s3 = 0;
  let all = 0;
  for (const p of top) {
    const a = p.attrs;
    const use = Math.pow(offensiveRating(a) / 50, 2.2);
    const w3 = Math.pow(a.three / 50, 2.4) * 0.3 * (tactics.focus === 'three' ? 1.35 : tactics.focus === 'inside' ? 0.8 : 1);
    const wm = Math.pow(a.mid / 50, 2) * 0.2;
    const wi = Math.pow(finishing(a) / 50, 2) * 0.42 * (tactics.focus === 'inside' ? 1.3 : tactics.focus === 'three' ? 0.85 : 1);
    s3 += (use * w3) / (w3 + wm + wi);
    all += use;
  }
  return s3 / all;
}

function threeShareOf(league: League, team: Team, players: Player[]): number {
  return statThreeShare(rosterOf(league, team.id)) ?? estimatedThreeShare(players, team.tactics);
}

/** Deterministic scout error in -1..1 for one thing the scout looks at. */
function noise(team: Team, season: number, ...key: string[]): number {
  return hash01('scout', team.id, season, ...key) * 2 - 1;
}

function perGame(total: number, gp: number): number | null {
  return gp > 0 ? Math.round((total / gp) * 10) / 10 : null;
}

/** The scout's report on `opp`, as seen by `team`. */
export function scoutOpponent(league: League, team: Team, opp: Team): OpponentScouting {
  const skill = staffSkill(league, team, 'scout');
  const err = scoutError(skill);
  const theirs = healthyRotation(league, opp);
  const base = leagueBaseline(league);
  const lgAvg = base.areas;
  const oppVals = areaValues(theirs);
  const myVals = areaValues(healthyRotation(league, team));
  const areas = {} as Record<ReportArea, number>;
  const mine = {} as Record<ReportArea, number>;
  for (const k of REPORT_AREAS) {
    areas[k] = Math.round(oppVals[k] - lgAvg[k] + noise(team, league.season, opp.id, k) * err * 0.5);
    mine[k] = Math.round(myVals[k] - lgAvg[k]);
  }

  const threat = (p: Player) => clamp(Math.round(offensiveRating(p.attrs) + noise(team, league.season, p.id, 'thr') * err * 0.6), 1, 99);
  const leaders = rosterOf(league, opp.id)
    .filter((p) => !isSentDown(opp, p))
    .map((p) => ({ p, t: threat(p) }))
    .sort((a, b) => b.t - a.t)
    .slice(0, 4)
    .map(
      ({ p, t }): ScoutedPlayer => ({
        id: p.id,
        ovr: clamp(Math.round(p.ovr + noise(team, league.season, p.id, 'ovr') * err), 1, 99),
        threat: t,
        ppg: perGame(p.stats.pts, p.stats.gp),
        rpg: perGame(p.stats.orb + p.stats.drb, p.stats.gp),
        apg: perGame(p.stats.ast, p.stats.gp),
        injured: p.injuryGames > 0,
      }),
    );

  const rec = league.standings[opp.id];
  const games = rec ? rec.w + rec.l : 0;
  const leagueThreeShare = base.threeShare;
  const threeShare = clamp(threeShareOf(league, opp, theirs) + noise(team, league.season, opp.id, '3s') * err * 0.002, 0.05, 0.8);
  const report: OpponentScouting = {
    opponentId: opp.id,
    scoutSkill: skill,
    error: err,
    prepQuality: Math.round(prepQuality(skill) * 100) / 100,
    games,
    ppg: rec && games ? Math.round((rec.pf / games) * 10) / 10 : null,
    oppPpg: rec && games ? Math.round((rec.pa / games) * 10) / 10 : null,
    threeShare: Math.round(threeShare * 1000) / 1000,
    leagueThreeShare: Math.round(leagueThreeShare * 1000) / 1000,
    tactics: { ...opp.tactics },
    areas,
    mine,
    leaders,
    injured: rosterOf(league, opp.id)
      .filter((p) => p.injuryGames > 0)
      .map((p) => p.id),
    suggested: { opponentId: opp.id, stopPlayerId: null, defend: 'balanced', tactics: null },
  };
  report.suggested = suggestPlan(report);
  return report;
}

/** The assistant's plan from a report: stop a clear go-to scorer, guard the area they live in. */
export function suggestPlan(r: OpponentScouting): GamePlan {
  const healthy = r.leaders.filter((l) => !l.injured);
  const [first, second] = healthy;
  const stop = first && (!second || first.threat - second.threat >= 5) ? first.id : null;
  const d = r.threeShare - r.leagueThreeShare;
  const defend: DefendFocus = d >= 0.03 || r.areas.three - r.areas.inside >= 6 ? 'perimeter' : d <= -0.07 || r.areas.inside - r.areas.three >= 8 ? 'paint' : 'balanced';
  return { opponentId: r.opponentId, stopPlayerId: stop, defend, tactics: null };
}

/** Clean a plan that came from the network. Null if it is not usable. */
export function sanitizePlan(league: League, team: Team, raw: unknown): GamePlan | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const opp = league.teams.find((t) => t.id === r.opponentId && t.id !== team.id);
  if (!opp) return null;
  const stop = typeof r.stopPlayerId === 'string' && league.players[r.stopPlayerId]?.teamId === opp.id ? r.stopPlayerId : null;
  const defend: DefendFocus = r.defend === 'perimeter' || r.defend === 'paint' ? r.defend : 'balanced';
  let tactics: Tactics | null = null;
  const t = r.tactics as Record<string, unknown> | null | undefined;
  if (t && typeof t === 'object') {
    const pace = t.pace === 'slow' || t.pace === 'fast' || t.pace === 'normal' ? t.pace : null;
    const focus = t.focus === 'three' || t.focus === 'inside' || t.focus === 'balanced' ? t.focus : null;
    const defense = t.defense === 'zone' || t.defense === 'man' ? t.defense : null;
    if (pace && focus && defense) tactics = { pace, focus, defense };
  }
  const mineId = (v: unknown) => (typeof v === 'string' && league.players[v]?.teamId === team.id ? v : null);
  const theirsId = (v: unknown) => (typeof v === 'string' && league.players[v]?.teamId === opp.id ? v : null);
  const roles: Record<string, PlayerRole> = {};
  if (r.roles && typeof r.roles === 'object') {
    for (const [id, raw] of Object.entries(r.roles as Record<string, unknown>)) {
      if (!mineId(id) || !raw || typeof raw !== 'object') continue;
      const x = raw as Record<string, unknown>;
      const volume: ShotVolume = x.volume === 'low' || x.volume === 'high' ? x.volume : 'normal';
      const zone: ShotZone = x.zone === 'three' || x.zone === 'mid' || x.zone === 'inside' ? x.zone : 'auto';
      if (volume !== 'normal' || zone !== 'auto') roles[id] = { volume, zone };
    }
  }
  const matchups: Record<string, string> = {};
  if (r.matchups && typeof r.matchups === 'object') {
    const used = new Set<string>();
    for (const [oid, did] of Object.entries(r.matchups as Record<string, unknown>)) {
      const d = mineId(did);
      if (theirsId(oid) && d && !used.has(d)) {
        matchups[oid] = d;
        used.add(d);
      }
    }
  }
  return {
    opponentId: opp.id,
    stopPlayerId: stop,
    defend,
    tactics,
    focusPlayerId: mineId(r.focusPlayerId),
    attackPlayerId: theirsId(r.attackPlayerId),
    clutchPlayerId: mineId(r.clutchPlayerId),
    roles,
    matchups,
  };
}

/**
 * The plan a club uses in a game against `opp`: the manager's own plan for this
 * opponent, else the assistant's automatic one.
 */
export function planForGame(league: League, team: Team, opp: Team): { plan: MatchPlan; tactics: Tactics } {
  const own = team.controller === 'human' && team.gamePlan?.opponentId === opp.id ? team.gamePlan : null;
  const skill = staffSkill(league, team, 'scout');
  const q = prepQuality(skill);
  if (own) {
    const stop = own.stopPlayerId && league.players[own.stopPlayerId]?.teamId === opp.id ? own.stopPlayerId : null;
    return {
      plan: {
        stopPlayerId: stop,
        defend: own.defend,
        quality: q,
        focusPlayerId: own.focusPlayerId ?? null,
        attackPlayerId: own.attackPlayerId ?? null,
        clutchPlayerId: own.clutchPlayerId ?? null,
        roles: own.roles ?? {},
        matchups: own.matchups ?? {},
      },
      tactics: own.tactics ?? team.tactics,
    };
  }
  const auto = suggestPlan(scoutOpponent(league, team, opp));
  // The assistant also hands the last shot to the best scorer.
  const closer = healthyRotation(league, team)
    .slice(0, 8)
    .reduce<Player | null>((b, p) => (!b || offensiveRating(p.attrs) > offensiveRating(b.attrs) ? p : b), null);
  return { plan: { stopPlayerId: auto.stopPlayerId, defend: auto.defend, quality: q * AUTO_PLAN_SHARE, clutchPlayerId: closer?.id ?? null }, tactics: team.tactics };
}

export interface PlanPlayer {
  id: string;
  ovr: number;
  three: number;
  mid: number;
  inside: number;
  perimDef: number;
  intDef: number;
  /** Rough expected points per shot from each zone against the other team's starting five. */
  pps: { three: number; mid: number; inside: number };
  /** In the usual starting five. */
  starter: boolean;
}

/** Average perimeter and interior defence of a starting five (same formulas as the match). */
function fiveDefence(players: Player[]): { perim: number; int: number } {
  const five = players.slice(0, 5);
  const n = Math.max(1, five.length);
  return {
    perim: five.reduce((s, p) => s + p.attrs.perimDef * 0.82 + p.attrs.defIq * 0.18, 0) / n,
    int: five.reduce((s, p) => s + p.attrs.intDef * 0.75 + p.attrs.defIq * 0.15 + (heightRating(p.heightCm, p.wingspanCm) - 50) * 0.1 + 5, 0) / n,
  };
}

function planPlayer(p: Player, starter: boolean, err: number, noiseOf: (k: string) => number, vs: { perim: number; int: number }): PlanPlayer {
  const a = p.attrs;
  const r = (v: number, k: string) => clamp(Math.round(v + noiseOf(k) * err), 1, 99);
  const three = r(a.three, '3');
  const mid = r(a.mid, 'm');
  const inside = r(finishing(a), 'i');
  return {
    id: p.id,
    ovr: r(p.ovr, 'o'),
    three,
    mid,
    inside,
    perimDef: r(a.perimDef * 0.82 + a.defIq * 0.18, 'pd'),
    intDef: r(a.intDef * 0.75 + a.defIq * 0.15 + (heightRating(p.heightCm, p.wingspanCm) - 50) * 0.1 + 5, 'id'),
    pps: {
      three: Math.round(3 * clamp(0.32 + (three - 50) * 0.003 - (vs.perim - 50) * 0.0032, 0.12, 0.82) * 100) / 100,
      mid: Math.round(2 * clamp(0.39 + (mid - 50) * 0.003 - (vs.perim - 50) * 0.0032, 0.12, 0.82) * 100) / 100,
      // Fouls drawn at the rim add a little.
      inside: Math.round(2.15 * clamp(0.54 + (inside - 50) * 0.0034 - (vs.int - 50) * 0.003, 0.12, 0.82) * 100) / 100,
    },
    starter,
  };
}

/** Both rotations for the plan screen: ours exact, theirs as the scout sees them. */
export function planPlayers(league: League, team: Team, opp: Team): { mine: PlanPlayer[]; theirs: PlanPlayer[] } {
  const err = scoutError(staffSkill(league, team, 'scout'));
  const ours = healthyRotation(league, team);
  const their = healthyRotation(league, opp);
  // Expected points are against the other side's starting five (theirs as the scout sees it).
  const mine = ours.slice(0, 10).map((p, i) => planPlayer(p, i < 5, 0, () => 0, fiveDefence(their)));
  const theirs = their.slice(0, 10).map((p, i) => planPlayer(p, i < 5, err * 0.6, (k) => noise(team, league.season, p.id, k), fiveDefence(ours)));
  return { mine, theirs };
}
