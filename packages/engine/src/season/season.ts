import { Rng } from '../rng.js';
import { RULES } from '../constants.js';
import { fatigueInjuryFactor, fitnessCost, fitnessOf, recoverTeams } from '../condition.js';
import type { AttributeKey, League, Player, PlayoffSeries, ScheduledGame, SeasonSummary, StatLine, Team, TeamRecord, TrainingLogEntry } from '../types.js';
import { simulateMatch, type MatchResult, type MatchTeamInput } from '../match/simulate.js';
import { lockerEdges } from './locker.js';
import { ensureNumbers, fameSeasonEnd, recordGame } from './fame.js';
import { addStats, efficiency, emptyStats } from '../stats.js';
import { homeGameRevenue, settleSeasonFinances, updateMood } from '../finance.js';
import { IN_SEASON_SHARE, developPlayer, injuryChance, injuryLength } from '../progression.js';
import { chemistryOf, injuryMods, progressionMods, stableMinutesShare, trainingStep, updateChemistry } from '../staff.js';
import { academyOf, autoRotation, autoTactics, isSentDown, rosterOf } from '../ai/rotation.js';
import { playYouthRound, trialists, youthMinutes } from './youth.js';
import { planForGame } from '../opponent.js';
import { depthOf, depthPlayers } from '../depth.js';
import { runAiTransferWindow } from '../ai/market.js';
import { runAiTrades } from '../ai/trades.js';
import { fillMinimumRosters, runFreeAgency } from '../ai/freeAgency.js';
import { refreshMarketValues } from '../market/value.js';
import { roundCount } from './schedule.js';
import { sortedStandings } from './standings.js';
import { autoCaptain, fadeBuzz, pickRoundTeam, playerEdges, seasonAwards, updateMorale } from './honours.js';

/** How many recent games are kept per player for form. */
export const RECENT_GAMES = 5;

export function rngOf(league: League): Rng {
  return new Rng(league.rng);
}

export function teamOf(league: League, id: string): Team {
  const t = league.teams.find((x) => x.id === id);
  if (!t) throw new Error(`team ${id} missing`);
  return t;
}

export function matchInput(league: League, team: Team, opp: Team): { input: MatchTeamInput; extra: Record<string, Player> | undefined } {
  // AI clubs (and, later, inactive humans via the assistant) refresh the rotation before every game.
  if (team.controller === 'ai') {
    autoRotation(league, team);
    autoCaptain(league, team);
  }
  // People's clubs play to their depth chart (the coach's own when they have not set one).
  const depth = team.controller === 'human' ? depthOf(league, team) : undefined;
  const players = team.rotation
    .map((id) => league.players[id])
    .filter((p): p is Player => p !== undefined && p.teamId === team.id && p.status === 'roster' && p.injuryGames === 0 && !isSentDown(team, p));
  // Safety: a human rotation may be stale; append missing healthy players.
  for (const p of rosterOf(league, team.id)) if (p.injuryGames === 0 && !isSentDown(team, p) && !players.includes(p)) players.push(p);
  // Depth chart players are registered first.
  if (depth) {
    const first = depthPlayers(depth.chart);
    const rank = (p: Player) => (first.includes(p.id) ? first.indexOf(p.id) : 100);
    const before = new Map(players.map((p, i) => [p.id, i]));
    players.sort((a, b) => Math.min(rank(a), 100) - Math.min(rank(b), 100) || (before.get(a.id) ?? 0) - (before.get(b.id) ?? 0));
  }
  // Only the game squad is registered; the rest watch from the stands.
  players.length = Math.min(players.length, RULES.gameSquad);
  // Short squad: the coach calls up players from the second team and the academy
  // (people's clubs fill the whole squad; AI clubs only when they can't field a team).
  const want = team.controller === 'human' ? RULES.gameSquad : RULES.minFielded;
  if (players.length < want) {
    const reserves = [...rosterOf(league, team.id).filter((p) => isSentDown(team, p)), ...academyOf(league, team.id)]
      .filter((p) => p.injuryGames === 0 && !players.includes(p))
      .sort((a, b) => b.ovr - a.ovr);
    for (const p of reserves) {
      if (players.length >= want) break;
      players.push(p);
    }
  }
  // Still fewer than can play: trialists step in for this game only.
  let extra: Record<string, Player> | undefined;
  if (players.length < RULES.minFielded) {
    extra = {};
    for (const p of trialists(league, team, RULES.minFielded - players.length, league.round, 'first')) {
      extra[p.id] = p;
      players.push(p);
    }
  }
  const captainId = players.some((p) => p.id === team.captainId) ? team.captainId : undefined;
  const fire = team.pressFire?.vsId === opp.id ? Object.fromEntries(players.map((p) => [p.id, team.pressFire!.edge])) : undefined;
  const edges = mergeEdges(mergeEdges(playerEdges(team, players), lockerEdges(league, team, players)), fire);
  const { plan, tactics } = planForGame(league, team, opp);
  return { input: { team, players, tactics, chemistry: chemistryOf(team), plan, ...(captainId ? { captainId } : {}), ...(edges ? { edges } : {}), ...(depth ? { depth } : {}) }, extra };
}

export interface PlayedGame {
  game: ScheduledGame;
  result: MatchResult;
  /** Trialists who played because a club could not field five players (not in the league). */
  trialists?: Record<string, Player>;
}

/**
 * Optional watcher for played games (the game server uses it to keep match
 * reports for clubs run by people). `wants` decides which games keep their
 * play-by-play; it does not change any result.
 */
export interface GameObserver {
  wants(league: League, game: ScheduledGame): boolean;
  played(league: League, pg: PlayedGame): void;
  /** Second-team games of the same clubs (`extra` = trialists who are not in the league). */
  youthPlayed?(league: League, pg: PlayedGame, extra: Record<string, Player>): void;
}
let observer: GameObserver | null = null;
export function setGameObserver(o: GameObserver | null): void {
  observer = o;
}
export function gameObserver(): GameObserver | null {
  return observer;
}

export function playGame(league: League, game: ScheduledGame, rng: Rng, log = false): PlayedGame {
  const watch = observer?.wants(league, game) ?? false;
  const pg = playGameInner(league, game, rng, log || watch);
  if (watch) observer?.played(league, pg);
  return pg;
}

/**
 * Games watched live were already played step by step (with the managers' orders);
 * the override hands back their result instead of simulating them again.
 */
let matchOverride: ((game: ScheduledGame) => MatchResult | null) | null = null;
export function setMatchOverride(fn: ((game: ScheduledGame) => MatchResult | null) | null): void {
  matchOverride = fn;
}

function playGameInner(league: League, game: ScheduledGame, rng: Rng, log: boolean): PlayedGame {
  const home = teamOf(league, game.homeId);
  const away = teamOf(league, game.awayId);
  const h = matchInput(league, home, away);
  const a = matchInput(league, away, home);
  const result = matchOverride?.(game) ?? simulateMatch(h.input, a.input, rng, { home: 0, log });
  const trial = h.extra || a.extra ? { ...h.extra, ...a.extra } : undefined;
  const attendance = homeGameRevenue(league, home, away, game.playoff);
  game.result = { homeScore: result.score[0], awayScore: result.score[1], overtimes: result.overtimes, attendance };

  // Player stats, injuries.
  for (const [side, box] of result.box.entries()) {
    for (const [pid, line] of Object.entries(box)) {
      const p = league.players[pid];
      if (!p) continue;
      if (!game.playoff) addStats(p.stats, line);
      if (line.min > 0) {
        const recent = (p.recentEff ??= []);
        recent.push(efficiency(line));
        if (recent.length > RECENT_GAMES) recent.splice(0, recent.length - RECENT_GAMES);
        const im = injuryMods(league, side === 0 ? home : away, p.id);
        if (rng.chance(injuryChance(line.min, p.age, p.traits.injuryProne) * im.chance * fatigueInjuryFactor(p))) p.injuryGames = Math.max(1, Math.round(injuryLength(rng) * im.length));
        p.fitness = Math.max(0, Math.round((fitnessOf(p) - fitnessCost(p, line.min)) * 10) / 10);
      }
    }
    void side;
  }

  if (!game.playoff) {
    const hs = league.standings[home.id];
    const as = league.standings[away.id];
    if (hs && as) {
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
    }
    if (hs && as) {
      const totals = [teamTotals(result.box[0]), teamTotals(result.box[1])] as const;
      addTeamGame(hs, totals[0], totals[1], result.possessions[0], result.possessions[1]);
      addTeamGame(as, totals[1], totals[0], result.possessions[1], result.possessions[0]);
    }
  }
  if (home.pressFire?.vsId === away.id) delete home.pressFire;
  if (away.pressFire?.vsId === home.id) delete away.pressFire;
  ensureNumbers(league, home);
  ensureNumbers(league, away);
  recordGame(league, game, result);
  const margin = result.score[0] - result.score[1];
  updateMorale(league, home, result.box[0], margin);
  updateMorale(league, away, result.box[1], -margin);
  updateMood(home, margin > 0, margin);
  updateMood(away, margin < 0, -margin);
  return trial ? { game, result, trialists: trial } : { game, result };
}

/** Team box of one game: the sum of its players' lines. */
export function teamTotals(box: Record<string, StatLine>): StatLine {
  const t = emptyStats();
  for (const line of Object.values(box)) addStats(t, line);
  t.gp = 1;
  t.gs = 0;
  t.pm = 0;
  return t;
}

/** Adds one game to a club's season team stats (kept on its standings row). */
function addTeamGame(rec: TeamRecord, own: StatLine, opp: StatLine, poss: number, oppPoss: number): void {
  addStats((rec.box ??= emptyStats()), own);
  addStats((rec.opp ??= emptyStats()), opp);
  rec.poss = (rec.poss ?? 0) + poss;
  rec.oppPoss = (rec.oppPoss ?? 0) + oppPoss;
  rec.games = (rec.games ?? 0) + 1;
}

/** Injured players heal one game per team game played. */
function healTeams(league: League, teamIds: string[]): void {
  const set = new Set(teamIds);
  for (const p of Object.values(league.players)) {
    if (p.injuryGames > 0 && p.teamId && set.has(p.teamId)) p.injuryGames -= 1;
  }
}

/** Play the next regular-season round (one "game day"). */
export function playRound(league: League): PlayedGame[] {
  if (league.phase !== 'regular') throw new Error('not in regular season');
  const rng = rngOf(league);
  const games = league.schedule.filter((g) => !g.playoff && g.round === league.round);
  const played = games.map((g) => playGame(league, g, rng));
  fadeBuzz(league);
  pickRoundTeam(league, played, league.round);
  // Second teams play the same pairings with their own dice, so first-team results never change.
  playYouthRound(league, played);
  healTeams(league, games.flatMap((g) => [g.homeId, g.awayId]));
  recoverTeams(league, games.flatMap((g) => [g.homeId, g.awayId]));
  if (league.round === league.config.midSeasonWindowRound && league.config.marketScope === 'division') midSeasonMarket(league, rng);
  league.round += 1;
  if (league.round % league.config.progressionEveryRounds === 0) weeklyDevelopment(league, rng);
  // Values follow form and honours every game day (the ▲▼ change shows the latest move).
  refreshMarketValues(league);
  if (league.round >= roundCount(league)) startPlayoffs(league);
  return played;
}

/** Mid-season transfer window: market values, AI transfers, trades, a short free agency. */
export function midSeasonMarket(league: League, rng: Rng): void {
  refreshMarketValues(league);
  runAiTransferWindow(league, rng);
  runAiTrades(league, rng, 8);
  runFreeAgency(league, rng, 2);
  fillMinimumRosters(league);
}

/** Small in-season development step for everyone (ratings change during the season too). */
export function weeklyDevelopment(league: League, rng: Rng): void {
  // Each step is its part of the in-season share (steps every few rounds).
  const share = (IN_SEASON_SHARE * league.config.progressionEveryRounds) / Math.max(1, roundCount(league));
  const logs = new Map<string, TrainingLogEntry>();
  for (const p of Object.values(league.players)) {
    if (p.status === 'retired') continue;
    const team = p.teamId ? league.teams.find((t) => t.id === p.teamId) : undefined;
    // Clubs with training settings (people's clubs) keep a record of who improved where.
    const track = team?.training !== undefined;
    if (track && p.seasonStart?.season !== league.season) p.seasonStart = { season: league.season, ovr: p.ovr, attrs: { ...p.attrs } };
    const before = track ? { ovr: p.ovr, attrs: { ...p.attrs } } : null;
    developPlayer(p, rng, (p.stats.min + youthMinutes(p)) * 2, 0, share, false, progressionMods(league, team, p));
    if (before && team) {
      let log = logs.get(team.id);
      if (!log) logs.set(team.id, (log = { season: league.season, round: league.round, players: [] }));
      const moved = (Object.keys(p.attrs) as AttributeKey[])
        .map((k) => [k, p.attrs[k] - before.attrs[k]] as [AttributeKey, number])
        .filter(([, d]) => d !== 0)
        .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
        .slice(0, 3);
      log.players.push({ id: p.id, ovr: p.ovr, delta: p.ovr - before.ovr, attrs: moved });
    }
  }
  for (const [teamId, log] of logs) {
    const team = league.teams.find((t) => t.id === teamId)!;
    team.trainingLog = [...(team.trainingLog ?? []), log].slice(-8);
  }
  for (const t of league.teams) if (t.training) trainingStep(league, t);
  // Chemistry only for clubs that use it (Phase 0 leaves it unset = neutral).
  for (const t of league.teams) if (t.chemistry !== undefined) updateChemistry(league, t, stableMinutesShare(league, t));
}

export function startPlayoffs(league: League): void {
  league.playoffs = [];
  if (league.config.playoffTeams < 2) {
    // No playoffs in this division: the table decides.
    endSeason(league);
    return;
  }
  league.phase = 'playoffs';
  const seeds = sortedStandings(league)
    .slice(0, league.config.playoffTeams)
    .map((r) => r.teamId);
  league.playoffs = [];
  const n = seeds.length;
  // Bracket order keeps 1 and 2 apart until the final: 1v8, 4v5, 2v7, 3v6.
  const order = bracketOrder(n);
  for (let i = 0; i < order.length; i += 2) {
    league.playoffs.push({ round: 0, highSeedId: seeds[order[i] as number] as string, lowSeedId: seeds[order[i + 1] as number] as string, highWins: 0, lowWins: 0, winnerId: null });
  }
}

function bracketOrder(n: number): number[] {
  let order = [0, 1];
  while (order.length < n) {
    const size = order.length * 2;
    order = order.flatMap((s) => [s, size - 1 - s]);
  }
  return order;
}

/** Play one playoff game day: one game in every unfinished series. */
/** The next game of a playoff series (games 1, 3, 5 at the higher seed). */
function playoffGameOf(league: League, s: PlayoffSeries, currentRound: number): ScheduledGame {
  const gameNo = s.highWins + s.lowWins;
  const highHome = gameNo % 2 === 0;
  return {
    id: `S${league.season}P${currentRound}${s.highSeedId}${gameNo}`,
    round: currentRound,
    homeId: highHome ? s.highSeedId : s.lowSeedId,
    awayId: highHome ? s.lowSeedId : s.highSeedId,
    playoff: true,
    result: null,
  };
}

/** The games this league will play on its next game day (nothing changes). */
export function nextDayGames(league: League): ScheduledGame[] {
  if (league.phase === 'regular') return league.schedule.filter((g) => !g.playoff && g.round === league.round && !g.result);
  if (league.phase !== 'playoffs' || league.playoffs.length === 0) return [];
  const currentRound = Math.max(...league.playoffs.map((s) => s.round));
  return league.playoffs.filter((s) => s.round === currentRound && !s.winnerId).map((s) => playoffGameOf(league, s, currentRound));
}

export function playPlayoffDay(league: League): void {
  if (league.phase !== 'playoffs') throw new Error('not in playoffs');
  const rng = rngOf(league);
  const currentRound = Math.max(...league.playoffs.map((s) => s.round));
  const active = league.playoffs.filter((s) => s.round === currentRound && !s.winnerId);
  const need = league.config.playoffWinsNeeded;
  const dayGames: PlayedGame[] = [];
  for (const s of active) {
    const g = playoffGameOf(league, s, currentRound);
    const highHome = g.homeId === s.highSeedId;
    league.schedule.push(g);
    const pg = playGame(league, g, rng);
    dayGames.push(pg);
    const { result } = pg;
    const homeWon = result.score[0] > result.score[1];
    const highWon = homeWon === highHome;
    if (highWon) s.highWins++;
    else s.lowWins++;
    if (s.highWins >= need) s.winnerId = s.highSeedId;
    if (s.lowWins >= need) s.winnerId = s.lowSeedId;
    healTeams(league, [s.highSeedId, s.lowSeedId]);
    recoverTeams(league, [s.highSeedId, s.lowSeedId]);
  }
  league.playoffDay = (league.playoffDay ?? 0) + 1;
  fadeBuzz(league);
  pickRoundTeam(league, dayGames, 100 + league.playoffDay);
  const roundSeries = league.playoffs.filter((s) => s.round === currentRound);
  if (roundSeries.every((s) => s.winnerId)) {
    if (roundSeries.length === 1) {
      endSeason(league);
      return;
    }
    const seedRank = new Map(sortedStandings(league).map((r, i) => [r.teamId, i]));
    for (let i = 0; i < roundSeries.length; i += 2) {
      const w1 = (roundSeries[i] as PlayoffSeries).winnerId as string;
      const w2 = (roundSeries[i + 1] as PlayoffSeries).winnerId as string;
      const [hi, lo] = (seedRank.get(w1) ?? 0) <= (seedRank.get(w2) ?? 0) ? [w1, w2] : [w2, w1];
      league.playoffs.push({ round: currentRound + 1, highSeedId: hi, lowSeedId: lo, highWins: 0, lowWins: 0, winnerId: null });
    }
  }
}

function leagueAverages(league: League): Record<string, number> {
  const tot: StatLine = emptyStats();
  for (const p of Object.values(league.players)) addStats(tot, p.stats);
  const games = league.schedule.filter((g) => !g.playoff && g.result).length;
  const teamGames = Math.max(1, games * 2);
  const homeWins = league.schedule.filter((g) => !g.playoff && g.result && g.result.homeScore > g.result.awayScore).length;
  const ots = league.schedule.filter((g) => !g.playoff && g.result && g.result.overtimes > 0).length;
  return {
    games,
    ptsPerTeamGame: tot.pts / teamGames,
    fgPct: tot.fgm / Math.max(1, tot.fga),
    tpPct: tot.tpm / Math.max(1, tot.tpa),
    ftPct: tot.ftm / Math.max(1, tot.fta),
    tpaPerTeamGame: tot.tpa / teamGames,
    ftaPerTeamGame: tot.fta / teamGames,
    rebPerTeamGame: (tot.orb + tot.drb) / teamGames,
    orbShare: tot.orb / Math.max(1, tot.orb + tot.drb),
    astPerTeamGame: tot.ast / teamGames,
    tovPerTeamGame: tot.tov / teamGames,
    stlPerTeamGame: tot.stl / teamGames,
    blkPerTeamGame: tot.blk / teamGames,
    pfPerTeamGame: tot.pf / teamGames,
    homeWinPct: homeWins / Math.max(1, games),
    overtimePct: ots / Math.max(1, games),
  };
}

export function endSeason(league: League): SeasonSummary {
  const final = league.playoffs.find((s) => s.round === Math.max(...league.playoffs.map((x) => x.round)));
  const standings = sortedStandings(league);
  const championId = final?.winnerId ?? standings[0]?.teamId ?? '';
  const runnerUpId = final ? (final.winnerId === final.highSeedId ? final.lowSeedId : final.highSeedId) : (standings[1]?.teamId ?? '');
  const playoffTeams = new Set(league.playoffs.flatMap((s) => [s.highSeedId, s.lowSeedId]));
  // Without playoffs, the top quarter of the table counts as a "playoff" finish for sponsors and fans.
  if (league.playoffs.length === 0) standings.slice(0, Math.max(1, Math.floor(standings.length / 4))).forEach((r) => playoffTeams.add(r.teamId));
  for (const team of league.teams) {
    const rank = standings.findIndex((r) => r.teamId === team.id);
    settleSeasonFinances(league, team, rank, playoffTeams.has(team.id));
  }
  const seasonTransfers = league.transfers.filter((t) => t.season === league.season);
  const summary: SeasonSummary = {
    season: league.season,
    championId,
    runnerUpId,
    standings: standings.map((r) => ({ ...r })),
    leagueAverages: leagueAverages(league),
    transfers: seasonTransfers.filter((t) => t.kind === 'transfer').length,
    trades: seasonTransfers.filter((t) => t.kind === 'trade').length,
    freeAgentSignings: seasonTransfers.filter((t) => t.kind === 'freeAgent').length,
    awards: seasonAwards(league),
  };
  league.playoffDay = 0;
  league.history.push(summary);
  for (const p of Object.values(league.players)) {
    if (p.stats.gp > 0) p.history.push({ season: league.season, teamId: p.teamId, ovr: p.ovr, stats: p.stats });
  }
  fameSeasonEnd(league, summary);
  league.phase = 'offseason';
  return summary;
}

/** Convenience: play the remaining regular season and playoffs. */
export function playToSeasonEnd(league: League): SeasonSummary {
  while (league.phase === 'regular') playRound(league);
  while (league.phase === 'playoffs') playPlayoffDay(league);
  return league.history[league.history.length - 1] as SeasonSummary;
}

export { autoTactics };

function mergeEdges(a: Record<string, number> | undefined, b: Record<string, number> | undefined): Record<string, number> | undefined {
  if (!b || Object.keys(b).length === 0) return a;
  const out = { ...(a ?? {}) };
  for (const [id, e] of Object.entries(b)) out[id] = Math.round(((out[id] ?? 0) + e) * 10000) / 10000;
  return out;
}
