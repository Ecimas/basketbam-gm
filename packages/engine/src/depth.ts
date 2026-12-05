import type { League, Player, Team } from './types.js';
import { POSITIONS } from './types.js';
import { RULES } from './constants.js';
import { positionDistance } from './ratings.js';
import { isSentDown, rosterOf } from './ai/rotation.js';

/*
 * Depth chart ("pozicijų eilė"): for each of the five positions, who starts,
 * who comes in second and who third, plus optional minutes per player and the
 * coach's substitution habits. A person sets it on the roster screen; the match
 * engine follows it (see match/simulate.ts, depthSubstitutions).
 *
 * One player may stand in several positions (for example 1st at SF and 2nd at
 * PF), but he can start only once. At most RULES.gameSquad different players
 * fit (they are the ones registered for the game).
 */

/** When tired players come off (and how fresh they must be to go back in). */
export type DepthFatigue = 'early' | 'normal' | 'late';
/** How the coach treats foul trouble. */
export type DepthFouls = 'careful' | 'normal' | 'risky';

export interface DepthChart {
  /** Per position PG, SG, SF, PF, C: up to 3 player ids, first = starter. */
  chart: string[][];
  /** Minutes per game a player should play (0..40). Missing = the coach decides. */
  minutes: Record<string, number>;
  fatigue: DepthFatigue;
  fouls: DepthFouls;
}

export const DEPTH_PER_POSITION = 3;
/** Minutes in a regulation game for the whole team (5 x 40). */
export const TEAM_MINUTES = 200;
export const GAME_MINUTES = 40;

export const DEPTH_FATIGUE: DepthFatigue[] = ['early', 'normal', 'late'];
export const DEPTH_FOULS: DepthFouls[] = ['careful', 'normal', 'risky'];

/** Distinct players in a chart: starters first, then second and third in line. */
export function depthPlayers(chart: string[][]): string[] {
  const out: string[] = [];
  for (let rank = 0; rank < DEPTH_PER_POSITION; rank++) {
    for (const list of chart) {
      const id = list[rank];
      if (id && !out.includes(id)) out.push(id);
    }
  }
  return out;
}

/** Keep only players who can play for the first team; no repeats in one position; tidy minutes. */
export function cleanDepth(league: League, team: Team, d: DepthChart): DepthChart {
  const ok = (id: string) => {
    const p = league.players[id];
    return !!p && p.teamId === team.id && p.status === 'roster' && !isSentDown(team, p);
  };
  const chart = POSITIONS.map((_, i) => {
    const list = Array.isArray(d.chart?.[i]) ? d.chart[i]! : [];
    const seen: string[] = [];
    for (const id of list) if (typeof id === 'string' && ok(id) && !seen.includes(id)) seen.push(id);
    return seen.slice(0, DEPTH_PER_POSITION);
  });
  const minutes: Record<string, number> = {};
  for (const [id, v] of Object.entries(d.minutes ?? {})) {
    if (!ok(id) || typeof v !== 'number' || !Number.isFinite(v)) continue;
    minutes[id] = Math.max(0, Math.min(GAME_MINUTES, Math.round(v)));
  }
  return {
    chart,
    minutes,
    fatigue: DEPTH_FATIGUE.includes(d.fatigue) ? d.fatigue : 'normal',
    fouls: DEPTH_FOULS.includes(d.fouls) ? d.fouls : 'normal',
  };
}

/** Why a chart can't be used, or null when it is fine. */
export function depthProblem(d: DepthChart): string | null {
  const starters = d.chart.map((l) => l[0]);
  if (starters.some((s) => !s)) return 'depthNoStarter';
  if (new Set(starters).size < starters.length) return 'depthStarterTwice';
  if (depthPlayers(d.chart).length > RULES.gameSquad) return 'depthTooMany';
  const total = Object.values(d.minutes).reduce((s, v) => s + v, 0);
  if (total > TEAM_MINUTES) return 'depthMinutes';
  return null;
}

/** Rotation order that matches a chart: its players first (so they are registered), then the rest as before. */
export function rotationFromDepth(team: Team, d: DepthChart, rosterIds: string[]): string[] {
  const first = depthPlayers(d.chart);
  const rest = [...team.rotation, ...rosterIds].filter((id, i, a) => rosterIds.includes(id) && !first.includes(id) && a.indexOf(id) === i);
  return [...first, ...rest];
}

function fitScore(p: Player, posIndex: number): number {
  const d = positionDistance(p.position, POSITIONS[posIndex]!);
  return p.ovr - d * 6 - (d > 1 ? 20 : 0);
}

/**
 * The coach's chart, built from the current rotation: the five starters stay,
 * the best fitting bench players are second, and third is the next best fit
 * (a bench player or a starter from the next position).
 */
export function autoDepth(league: League, team: Team): DepthChart {
  const usable = team.rotation
    .map((id) => league.players[id])
    .filter((p): p is Player => !!p && p.teamId === team.id && p.status === 'roster' && !isSentDown(team, p));
  const healthy = usable.filter((p) => p.injuryGames === 0);
  const pool = (healthy.length >= 5 ? healthy : usable).slice(0, RULES.gameSquad);
  const starters = pool.slice(0, 5);
  const bench = pool.slice(5);
  const chart: string[][] = POSITIONS.map((_, i) => (starters[i] ? [starters[i]!.id] : []));

  // Second in line: each bench player backs up one position first (best fit wins).
  const second = new Set<string>();
  const pairs: { p: Player; i: number; s: number }[] = [];
  for (const p of bench) for (let i = 0; i < 5; i++) pairs.push({ p, i, s: fitScore(p, i) });
  pairs.sort((a, b) => b.s - a.s);
  for (const { p, i } of pairs) {
    if (second.has(p.id) || chart[i]!.length !== 1) continue;
    chart[i]!.push(p.id);
    second.add(p.id);
  }
  // Third: the best other fit (a bench player, or a starter from the next position).
  for (let i = 0; i < 5; i++) {
    const list = chart[i]!;
    while (list.length < DEPTH_PER_POSITION) {
      const c = pool
        .filter((p) => !list.includes(p.id) && positionDistance(p.position, POSITIONS[i]!) <= 1)
        .map((p) => ({ p, s: fitScore(p, i) - (starters.includes(p) ? 8 : 0) }))
        .sort((x, y) => y.s - x.s)[0];
      if (!c) break;
      list.push(c.p.id);
    }
  }
  return { chart, minutes: {}, fatigue: 'normal', fouls: 'normal' };
}

/** The chart a person's club uses: the saved one (tidied) or the coach's own. */
export function depthOf(league: League, team: Team): DepthChart {
  const auto = autoDepth(league, team);
  if (!team.depth) return auto;
  const d = cleanDepth(league, team, team.depth);
  // A position left empty (its players were sold) falls back to the coach's choice.
  d.chart = d.chart.map((l, i) => (l.length > 0 ? l : auto.chart[i]!.filter((id) => !d.chart.some((o) => o[0] === id)).slice(0, DEPTH_PER_POSITION)));
  return d;
}

/**
 * The rotation changed some other way (court swap, starter sheet): keep the
 * saved chart in step, so the new starters are first at their positions and
 * the old starters drop to second.
 */
export function syncDepthStarters(league: League, team: Team): void {
  if (!team.depth) return;
  const d = cleanDepth(league, team, team.depth);
  for (let i = 0; i < 5; i++) {
    const s = team.rotation[i];
    if (!s) continue;
    const list = d.chart[i]!;
    if (list[0] === s) continue;
    const without = list.filter((id) => id !== s);
    d.chart[i] = [s, ...without].slice(0, DEPTH_PER_POSITION);
  }
  // A player who now starts somewhere is no longer first in another position.
  for (let i = 0; i < 5; i++) {
    const s = team.rotation[i];
    if (!s) continue;
    for (let j = 0; j < 5; j++) {
      if (j === i) continue;
      const list = d.chart[j]!;
      if (list[0] === s && team.rotation[j] !== s) d.chart[j] = [...list.slice(1), s].slice(0, DEPTH_PER_POSITION);
    }
  }
  team.depth = d;
  const ids = rosterOf(league, team.id).map((p) => p.id);
  // Starters stay where the person put them; chart players follow; then the rest.
  const first = team.rotation.slice(0, 5);
  team.rotation = [...first, ...rotationFromDepth(team, d, ids).filter((id) => !first.includes(id))];
}
