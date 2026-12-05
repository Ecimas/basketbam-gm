/**
 * Second (youth) teams. Every club's academy plays its own league on the same
 * game days, against the same opponent as the first team. The academy coach
 * picks the lineup on his own. People can send a first-team player down to get
 * game time; AI clubs send their young players who were not registered for the
 * first-team game. If the squad is short, trialists fill the empty places.
 *
 * Second-team games use their own dice (league.youth.rng), so they never change
 * first-team results.
 */
import { Rng, hash01 } from '../rng.js';
import { RULES } from '../constants.js';
import type { League, Player, Team, TeamRecord } from '../types.js';
import { simulateMatch } from '../match/simulate.js';
import { addStats, efficiency, emptyStats } from '../stats.js';
import { fitnessCost, fitnessOf } from '../condition.js';
import { injuryChance, injuryLength } from '../progression.js';
import { generateYouth } from '../generator.js';
import { academyOf, isSentDown, orderLineup, rosterOf } from '../ai/rotation.js';
import type { PlayedGame } from './season.js';
import { gameObserver } from './season.js';

export const YOUTH = {
  /** The coach always takes at least this many players (trialists fill the rest). */
  minPlayers: 8,
  /** Registered players, as in the first team. */
  squad: RULES.gameSquad,
  /** AI clubs send down young players up to this age who did not play for the first team. */
  aiMaxAge: 21,
  /** A second-team minute counts this much for development compared with a first-team minute. */
  devWeight: 0.6,
  /** Second-team injuries are rarer (shorter, calmer games). */
  injuryFactor: 0.6,
  recentGames: 5,
};

/** Second-team minutes weighted for development. */
export function youthMinutes(p: Player): number {
  return (p.youthStats?.min ?? 0) * YOUTH.devWeight;
}

/** This season's second-team table, created on first use. */
export function youthTable(league: League): Record<string, TeamRecord> {
  if (!league.youth || league.youth.season !== league.season) {
    const standings: Record<string, TeamRecord> = {};
    for (const t of league.teams) standings[t.id] = { teamId: t.id, w: 0, l: 0, pf: 0, pa: 0 };
    const seed = Math.floor(hash01(league.id, league.season, 'youth') * 4294967296) >>> 0;
    league.youth = { season: league.season, standings, rng: { state: seed } };
  }
  for (const t of league.teams) league.youth.standings[t.id] ??= { teamId: t.id, w: 0, l: 0, pf: 0, pa: 0 };
  return league.youth.standings;
}

/** Players the academy coach can use today, best first (starters cover the positions). */
export function youthSquad(league: League, team: Team, playedFirst: Set<string> = new Set()): Player[] {
  const pool: Player[] = academyOf(league, team.id).filter((p) => p.injuryGames === 0);
  for (const p of rosterOf(league, team.id)) {
    if (p.injuryGames > 0) continue;
    if (team.controller === 'human' ? isSentDown(team, p) : p.age < YOUTH.aiMaxAge + 1 && !playedFirst.has(p.id)) pool.push(p);
  }
  // The academy coach plays the best he has; players sent down came to play, so they get a small push.
  const score = (p: Player) => p.ovr + (isSentDown(team, p) ? 3 : 0);
  return orderLineup(pool, score).slice(0, YOUTH.squad);
}

/** Young players on trial for one game (not added to the league). */
export function trialists(league: League, team: Team, n: number, round: number, tag = ''): Player[] {
  const rng = Rng.fromSeed(Math.floor(hash01(team.id, league.season, round, 'trial', ...(tag ? [tag] : [])) * 4294967296));
  const scratch = { id: `${league.id}-trial`, nextId: 1 };
  const out: Player[] = [];
  for (let i = 0; i < n; i++) {
    const p = generateYouth(scratch, rng, Math.max(1, team.finances.academyLevel - 2), rng.int(16, 18));
    p.id = `trial-${team.id}-${tag}${i}`;
    p.status = 'academy';
    p.teamId = team.id;
    out.push(p);
  }
  return out;
}

/** Play the second-team games of one round (same pairings as the first teams). */
export function playYouthRound(league: League, played: PlayedGame[]): void {
  if (played.length === 0) return;
  const table = youthTable(league);
  const rng = new Rng(league.youth!.rng);
  const obs = gameObserver();
  for (const pg of played) {
    const g = pg.game;
    const home = league.teams.find((t) => t.id === g.homeId);
    const away = league.teams.find((t) => t.id === g.awayId);
    if (!home || !away) continue;
    const extra: Record<string, Player> = {};
    const sides = [home, away].map((team, side) => {
      const playedFirst = new Set(Object.keys(pg.result.box[side] ?? {}));
      const players = youthSquad(league, team, playedFirst);
      if (players.length < YOUTH.minPlayers) {
        for (const p of trialists(league, team, YOUTH.minPlayers - players.length, g.round)) {
          extra[p.id] = p;
          players.push(p);
        }
      }
      return { team, players, tactics: { pace: 'normal' as const, focus: 'balanced' as const, defense: 'man' as const } };
    });
    const result = simulateMatch(sides[0]!, sides[1]!, rng, { home: 0 });
    g.youth = { homeScore: result.score[0], awayScore: result.score[1] };

    for (const box of result.box) {
      for (const [pid, line] of Object.entries(box)) {
        const p = league.players[pid];
        if (!p) continue; // trialist
        const stats = (p.youthStats ??= emptyStats());
        addStats(stats, line);
        if (line.min <= 0) continue;
        const recent = (p.youthEff ??= []);
        recent.push(efficiency(line));
        if (recent.length > YOUTH.recentGames) recent.splice(0, recent.length - YOUTH.recentGames);
        if (rng.chance(injuryChance(line.min, p.age, p.traits.injuryProne) * YOUTH.injuryFactor)) p.injuryGames = Math.max(1, Math.round(injuryLength(rng) * 0.7));
        p.fitness = Math.max(0, Math.round((fitnessOf(p) - fitnessCost(p, line.min)) * 10) / 10);
      }
    }
    const hs = table[home.id]!;
    const as = table[away.id]!;
    hs.pf += result.score[0];
    hs.pa += result.score[1];
    as.pf += result.score[1];
    as.pa += result.score[0];
    if (result.score[0] > result.score[1]) {
      hs.w++;
      as.l++;
    } else {
      as.w++;
      hs.l++;
    }
    obs?.youthPlayed?.(league, { game: g, result }, extra);
  }
}
