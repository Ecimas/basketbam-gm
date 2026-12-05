import { clamp } from '../rng.js';
import { efficiency } from '../stats.js';
import type { AwardKind, AwardWinner, League, Player, RoundTeam, ScheduledGame, StatLine, Team } from '../types.js';
import type { MatchResult } from '../match/simulate.js';

/*
 * Captain, player morale, team of the round and season awards.
 *
 * - Every club has a captain. People pick theirs; AI clubs pick an experienced
 *   starter. The captain plays with a small edge that grows or shrinks with his
 *   morale, steadies team-mates (fewer turnovers), and feels the pressure:
 *   his morale swings harder after games, most of all for nervous characters.
 * - Morale (0..100, 50 neutral) moves with each player's games and the result
 *   and slowly drifts back to 50. It gives a very small shooting edge.
 * - After every game day the best five of each division by PIR form the team
 *   of the round. Being picked (and winning a season award) raises the
 *   player's "buzz", which lifts his market value and fades over time.
 */

export const CAPTAIN = {
  /** Shooting edge of the captain at neutral morale. */
  edge: 0.008,
  /** Extra edge per morale point away from 50 (captain). */
  edgePerMorale: 0.0003,
  /** Same for everyone else. */
  moraleEdge: 0.00012,
  /** Morale changes when the captaincy changes hands. */
  newCaptain: 6,
  oldCaptain: -6,
};

export const BUZZ = {
  roundTeam: 0.035,
  roundMvp: 0.02,
  award: 0.1,
  /** Kept per round. */
  fade: 0.97,
  max: 0.3,
};

/** PIR (performance index rating): what a player added minus what he cost. Same formula as the league stats. */
export function pirScore(s: StatLine): number {
  const x = s as StatLine & { fd?: number; blka?: number };
  return s.pts + s.orb + s.drb + s.ast + s.stl + s.blk + (x.fd ?? 0) - (s.fga - s.fgm) - (s.fta - s.ftm) - s.tov - (x.blka ?? 0) - s.pf;
}

export function moraleOf(p: Player): number {
  return p.morale ?? 50;
}

/** The captain if he can play today (on the roster and healthy). */
export function captainOf(league: League, team: Team): Player | null {
  const p = team.captainId ? league.players[team.captainId] : undefined;
  return p && p.teamId === team.id && p.status === 'roster' ? p : null;
}

/** AI clubs: the most experienced of the starters (age and level, never the hidden character). */
export function autoCaptain(league: League, team: Team): void {
  // Keep the captain while he is at the club (an injured captain simply misses games).
  if (captainOf(league, team)) return;
  const starters = team.rotation
    .slice(0, 5)
    .map((id) => league.players[id])
    .filter((p): p is Player => !!p && p.teamId === team.id && p.status === 'roster' && p.injuryGames === 0);
  if (starters.length === 0) return;
  const best = starters.reduce((a, b) => (b.ovr + b.age * 0.6 > a.ovr + a.age * 0.6 ? b : a));
  if (best.id !== team.captainId) setCaptain(league, team, best.id);
}

/** Hand the captaincy to a player (morale moves for the new and the old captain). */
export function setCaptain(league: League, team: Team, playerId: string): void {
  if (team.captainId === playerId) return;
  const old = team.captainId ? league.players[team.captainId] : undefined;
  if (old && old.teamId === team.id) old.morale = clamp(moraleOf(old) + CAPTAIN.oldCaptain, 0, 100);
  const p = league.players[playerId];
  if (p) p.morale = clamp(moraleOf(p) + CAPTAIN.newCaptain, 0, 100);
  team.captainId = playerId;
}

/** Shooting edge for each player of a game squad (only players with a morale and the captain get one). */
export function playerEdges(team: Team, players: Player[]): Record<string, number> | undefined {
  let out: Record<string, number> | undefined;
  for (const p of players) {
    const m = p.morale;
    const isCap = p.id === team.captainId;
    if (m === undefined && !isCap) continue;
    const d = (m ?? 50) - 50;
    const e = isCap ? CAPTAIN.edge + d * CAPTAIN.edgePerMorale : d * CAPTAIN.moraleEdge;
    if (e !== 0) (out ??= {})[p.id] = Math.round(e * 10000) / 10000;
  }
  return out;
}

/**
 * Morale after a game: a good game (better than his usual) and a win lift it,
 * a poor game and a loss lower it. The captain's swings are bigger, more so
 * for players with little composure; everyone drifts back towards 50.
 */
export function updateMorale(league: League, team: Team, box: Record<string, StatLine>, margin: number): void {
  const won = margin > 0;
  for (const [pid, line] of Object.entries(box)) {
    if (line.min <= 0) continue;
    const p = league.players[pid];
    if (!p) continue;
    const recent = p.recentEff ?? [];
    // recentEff already holds this game (last); compare it with the games before it.
    const before = recent.slice(0, -1);
    const today = efficiency(line);
    const usual = before.length ? before.reduce((a, b) => a + b, 0) / before.length : today;
    let d = clamp((today - usual) * 0.35, -3, 3) + (won ? 1.2 : -1.2) + clamp(margin / 20, -0.8, 0.8);
    if (pid === team.captainId) d *= 1.3 + (1 - p.traits.composure) * 0.7;
    let m = moraleOf(p) + d;
    m += (50 - m) * 0.06;
    p.morale = Math.round(clamp(m, 0, 100) * 10) / 10;
  }
}

/** Every player's buzz fades a little each game day. */
export function fadeBuzz(league: League): void {
  for (const p of Object.values(league.players)) {
    if (!p.buzz) continue;
    p.buzz = p.buzz * BUZZ.fade;
    if (p.buzz < 0.002) delete p.buzz;
  }
}

function addBuzz(p: Player, x: number): void {
  p.buzz = Math.min(BUZZ.max, (p.buzz ?? 0) + x);
}

function honoursOf(p: Player, season: number) {
  const h = (p.honours ??= { season, rounds: 0, awards: [] });
  if (h.season !== season) {
    h.season = season;
    h.rounds = 0;
  }
  return h;
}

const GUARDS = new Set(['PG', 'SG']);
const FORWARDS = new Set(['SF', 'PF']);

/**
 * Team of the round: two guards, two forwards and a centre with the best PIR
 * of the day (any spot left open is filled by the next best player).
 */
export function pickRoundTeam(league: League, games: { game: ScheduledGame; result: MatchResult }[], round: number): RoundTeam | null {
  const cands: { p: Player; teamId: string; line: StatLine; pir: number }[] = [];
  for (const { game, result } of games) {
    result.box.forEach((box, side) => {
      const teamId = side === 0 ? game.homeId : game.awayId;
      for (const [pid, line] of Object.entries(box)) {
        const p = league.players[pid];
        if (!p || line.min <= 0) continue;
        cands.push({ p, teamId, line, pir: pirScore(line) });
      }
    });
  }
  if (cands.length < 5) return null;
  cands.sort((a, b) => b.pir - a.pir || b.line.pts - a.line.pts || (a.p.id < b.p.id ? -1 : 1));
  const need = { g: 2, f: 2, c: 1 };
  const picked: typeof cands = [];
  for (const c of cands) {
    const k = GUARDS.has(c.p.position) ? 'g' : FORWARDS.has(c.p.position) ? 'f' : 'c';
    if (need[k] > 0) {
      need[k]--;
      picked.push(c);
    }
    if (picked.length === 5) break;
  }
  for (const c of cands) {
    if (picked.length >= 5) break;
    if (!picked.includes(c)) picked.push(c);
  }
  picked.sort((a, b) => b.pir - a.pir);
  const team: RoundTeam = {
    season: league.season,
    round,
    players: picked.map((c) => ({
      id: c.p.id,
      teamId: c.teamId,
      name: `${c.p.firstName} ${c.p.lastName}`,
      position: c.p.position,
      pir: c.pir,
      pts: c.line.pts,
      reb: c.line.orb + c.line.drb,
      ast: c.line.ast,
    })),
  };
  picked.forEach((c, i) => {
    honoursOf(c.p, league.season).rounds += 1;
    addBuzz(c.p, BUZZ.roundTeam + (i === 0 ? BUZZ.roundMvp : 0));
    c.p.popularity = Math.min(100, c.p.popularity + 0.5);
  });
  const list = (league.roundTeams ??= []).filter((t) => t.season === league.season);
  list.push(team);
  league.roundTeams = list.slice(-80);
  return team;
}

/** Award scores of one division: MVP (PIR per game, lifted by team success), best young player (under 22), best defender. */
export function awardRace(league: League, n = 3): Record<AwardKind, { playerId: string; teamId: string; value: number }[]> {
  const games = (id: string) => {
    const r = league.standings[id];
    return r ? r.w + r.l : 0;
  };
  const winPct = (id: string) => (games(id) > 0 ? league.standings[id]!.w / games(id) : 0.5);
  const paPerGame = (id: string) => (games(id) > 0 ? league.standings[id]!.pa / games(id) : 0);
  const ids = Object.keys(league.standings);
  const avgPa = ids.reduce((a, id) => a + paPerGame(id), 0) / Math.max(1, ids.length);
  const eligible = Object.values(league.players).filter((p) => {
    if (p.status !== 'roster' || !p.teamId) return false;
    const g = games(p.teamId);
    return g > 0 && p.stats.gp >= Math.max(1, g * 0.5) && p.stats.min / p.stats.gp >= 10;
  });
  const per = (p: Player) => pirScore(p.stats) / p.stats.gp;
  const defence = (p: Player) => {
    const s = p.stats;
    const a = p.attrs;
    const rating = (a.perimDef + a.intDef + a.steal + a.block + a.defIq) / 5;
    return (s.stl * 1.6 + s.blk * 1.6 + s.drb * 0.35) / s.gp + (rating - 50) * 0.04 + (avgPa - paPerGame(p.teamId as string)) * 0.08 + (s.min / s.gp) * 0.03;
  };
  const top = (list: Player[], f: (p: Player) => number) =>
    list
      .map((p) => ({ playerId: p.id, teamId: p.teamId as string, value: Math.round(f(p) * 10) / 10 }))
      .sort((a, b) => b.value - a.value || (a.playerId < b.playerId ? -1 : 1))
      .slice(0, n);
  return {
    mvp: top(eligible, (p) => per(p) * (0.8 + 0.4 * winPct(p.teamId as string))),
    young: top(eligible.filter((p) => p.age < 22), per),
    defender: top(eligible, defence),
  };
}

/** Season awards of one division, from regular-season numbers. Winners get buzz and popularity. */
export function seasonAwards(league: League, leagueName = league.name): AwardWinner[] {
  const race = awardRace(league, 1);
  const out: AwardWinner[] = [];
  for (const kind of ['mvp', 'young', 'defender'] as AwardKind[]) {
    const w = race[kind][0];
    const p = w ? league.players[w.playerId] : undefined;
    if (!w || !p) continue;
    out.push({ kind, playerId: p.id, teamId: w.teamId, name: `${p.firstName} ${p.lastName}`, value: w.value });
    honoursOf(p, league.season).awards.push({ season: league.season, kind, leagueName });
    addBuzz(p, BUZZ.award);
    p.popularity = Math.min(100, p.popularity + 3);
  }
  return out;
}
