import type { League, Player, Team } from '../types.js';
import { POSITIONS } from '../types.js';
import { positionDistance } from '../ratings.js';
import { scoutedPotential } from '../scouting.js';
import { rosterOf } from './rotation.js';

const DEPTH_WEIGHTS = [1, 1, 1, 1, 1, 0.75, 0.6, 0.5, 0.35, 0.25, 0.1, 0.05, 0.03, 0.02, 0.01];

/**
 * Team strength in OVR-like units: best ten players weighted by role, with a
 * penalty when a position cannot be covered by a starter-quality player.
 */
export function rosterStrength(players: Player[]): number {
  const healthy = players.filter((p) => p.injuryGames < 5);
  const sorted = [...healthy].sort((a, b) => b.ovr - a.ovr);
  let s = 0;
  let w = 0;
  sorted.forEach((p, i) => {
    const wi = DEPTH_WEIGHTS[i] ?? 0;
    s += p.ovr * wi;
    w += wi;
  });
  let strength = w > 0 ? s / w : 0;
  // Positional coverage among top 8.
  const top = sorted.slice(0, 8);
  for (const pos of POSITIONS) {
    if (!top.some((p) => positionDistance(p.position, pos) <= 1)) strength -= 2.5;
  }
  if (sorted.length < 8) strength -= (8 - sorted.length) * 3;
  return strength;
}

export function teamStrength(league: League, team: Team): number {
  return rosterStrength(rosterOf(league, team.id));
}

/**
 * How much a team values a player in OVR-like units. Contenders value now,
 * rebuilders value youth and (scouted, never hidden) potential.
 */
export function playerUtility(team: Team, p: Player): number {
  const potEst = scoutedPotential(team, p);
  const upside = Math.max(0, potEst - p.ovr);
  let u = p.ovr;
  if (team.strategy === 'rebuild') {
    u += upside * (p.age <= 22 ? 0.6 : p.age <= 25 ? 0.35 : 0);
    if (p.age >= 30) u -= (p.age - 29) * 2;
  } else if (team.strategy === 'balanced') {
    u += upside * (p.age <= 22 ? 0.35 : p.age <= 25 ? 0.2 : 0);
    if (p.age >= 32) u -= (p.age - 31) * 1.5;
  } else {
    u += upside * 0.1;
  }
  u += (team.personality.youth - 0.5) * (p.age <= 23 ? 4 : p.age >= 30 ? -2 : 0);
  return u;
}

/** Change in team strength if `incoming` join and `outgoing` leave. */
export function strengthGain(league: League, team: Team, incoming: Player[], outgoing: Player[], roster?: Player[]): number {
  const out = new Set(outgoing.map((p) => p.id));
  const current = roster ?? rosterOf(league, team.id);
  const after = [...current.filter((p) => !out.has(p.id)), ...incoming];
  return rosterStrength(after) - rosterStrength(current);
}

/**
 * Combined gain used for deals: immediate strength gain plus the long-term
 * utility difference (weighted by how much the club cares about the future).
 */
export function dealGain(league: League, team: Team, incoming: Player[], outgoing: Player[], roster?: Player[]): number {
  const now = strengthGain(league, team, incoming, outgoing, roster);
  const futureIn = incoming.reduce((s, p) => s + Math.max(0, playerUtility(team, p) - 45), 0);
  const futureOut = outgoing.reduce((s, p) => s + Math.max(0, playerUtility(team, p) - 45), 0);
  const futureW = team.strategy === 'rebuild' ? 0.12 : team.strategy === 'balanced' ? 0.06 : 0.02;
  const nowW = team.strategy === 'contend' ? 1.3 : team.strategy === 'balanced' ? 1 : 0.6;
  return now * nowW + (futureIn - futureOut) * futureW;
}

/**
 * Clubs that are already clearly the strongest in their division stop chasing
 * upgrades (they only fill gaps). Keeps AI clubs from snowballing into
 * dynasties; human clubs are free to do what they like. Computed once per
 * market phase. In a shared market `league` is the merged view, so each club
 * is compared with the clubs of its own division via `divisionOf`.
 */
export function satiatedTeams(league: League, divisionOf?: (teamId: string) => string): Set<string> {
  const idx = rosterIndex(league);
  const byDivision = new Map<string, { team: Team; s: number }[]>();
  for (const t of league.teams) {
    const key = divisionOf ? divisionOf(t.id) : '';
    const list = byDivision.get(key) ?? [];
    list.push({ team: t, s: rosterStrength(idx.get(t.id) ?? []) });
    byDivision.set(key, list);
  }
  const out = new Set<string>();
  for (const list of byDivision.values()) {
    list.sort((a, b) => b.s - a.s);
    const [first, , third] = list;
    if (first && third && first.team.controller === 'ai' && first.s - third.s > 2.5) out.add(first.team.id);
  }
  return out;
}

/** Rosters of all clubs in one pass (the hot AI loops use this instead of scanning all players each time). */
export function rosterIndex(league: League): Map<string, Player[]> {
  const idx = new Map<string, Player[]>(league.teams.map((t) => [t.id, []]));
  for (const p of Object.values(league.players)) {
    if (p.status === 'roster' && p.teamId) idx.get(p.teamId)?.push(p);
  }
  return idx;
}
