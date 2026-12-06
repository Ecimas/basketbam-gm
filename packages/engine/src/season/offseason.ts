import type { League, Player } from '../types.js';
import { ECONOMY, RULES } from '../constants.js';
import { OFFSEASON_SHARE, developPlayer } from '../progression.js';
import { progressionMods, staffOffseason } from '../staff.js';
import { generatePlayer, randomAdultAge } from '../generator.js';
import { academyIntake, aiAcademyDecisions, aiAcademyInvestment } from '../ai/academy.js';
import { autoRotation, autoTactics, rosterCap, rosterOf } from '../ai/rotation.js';
import { updateStrategies } from '../ai/strategy.js';
import { playerUtility, rosterStrength } from '../ai/evaluate.js';
import { runAiTransferWindow } from '../ai/market.js';
import { runAiTrades } from '../ai/trades.js';
import { fillMinimumRosters, runFreeAgency } from '../ai/freeAgency.js';
import { acceptsOffer, preferredYears, salaryDemand } from '../market/contracts.js';
import { refreshMarketValues } from '../market/value.js';
import { addExpense, aiTicketPrice, pickSponsors, resetSeasonBooks, wageRoom } from '../finance.js';
import { createSchedule } from './schedule.js';
import { initStandings } from './standings.js';
import { rngOf } from './season.js';
import { emptyStats } from '../stats.js';
import { youthMinutes } from './youth.js';
import { clamp } from '../rng.js';

export interface OffseasonReport {
  retired: number;
  extensions: number;
  expired: number;
  academyIntake: number;
  academyPromoted: number;
  academyReleased: number;
  imports: number;
  transfers: number;
  trades: number;
  freeAgentSignings: number;
  released: number;
}

/**
 * Everything between the final and the next season, in order:
 * contracts -> development -> retirements -> academy -> strategy -> market -> free agency -> new schedule.
 */
export function runOffseason(league: League): OffseasonReport {
  const report = offseasonBeforeMarket(league);
  offseasonMarket(league, report);
  offseasonAfterMarket(league, report);
  return report;
}

export function emptyOffseasonReport(): OffseasonReport {
  return { retired: 0, extensions: 0, expired: 0, academyIntake: 0, academyPromoted: 0, academyReleased: 0, imports: 0, transfers: 0, trades: 0, freeAgentSignings: 0, released: 0 };
}

/** Steps 1-5: contracts, development, retirements, academy, imports. */
export function offseasonBeforeMarket(league: League): OffseasonReport {
  if (league.phase !== 'offseason') throw new Error('not in offseason');
  const rng = rngOf(league);
  const report = emptyOffseasonReport();

  // 1) Expiring contracts: extend or let go.
  for (const team of league.teams) {
    const roster = rosterOf(league, team.id).sort((a, b) => playerUtility(team, b) - playerUtility(team, a));
    roster.forEach((p, idx) => {
      if (!p.contract || p.contract.yearsLeft > 1) return;
      const wanted = team.controller === 'ai' && idx < 10 && p.age <= 32;
      const demand = salaryDemand(p);
      const room = wageRoom(league, team) + p.contract.salary;
      if (wanted && demand <= room && acceptsOffer(league, p, team, demand, rng)) {
        p.contract = { salary: demand, yearsLeft: preferredYears(p) + 1 }; // +1: decremented below
        report.extensions++;
      }
    });
  }
  for (const p of Object.values(league.players)) {
    if (p.status !== 'roster' || !p.contract) continue;
    p.contract.yearsLeft -= 1;
    if (p.contract.yearsLeft <= 0) {
      p.status = 'freeAgent';
      p.teamId = null;
      p.contract = null;
      p.faRounds = 0;
      report.expired++;
    }
  }

  // 2) Development and ageing (minutes played this season help young players).
  for (const p of Object.values(league.players)) {
    if (p.status === 'retired') continue;
    const team = p.teamId ? league.teams.find((t) => t.id === p.teamId) : undefined;
    const academyBoost = p.status === 'academy' ? (team?.finances.academyLevel ?? 0) * 0.025 : 0;
    developPlayer(p, rng, p.stats.min + youthMinutes(p), academyBoost, OFFSEASON_SHARE, true, progressionMods(league, team, p));
    p.popularity = clamp(Math.round(p.popularity * 0.7 + Math.max(0, p.ovr - 45) * 1.2 + p.stats.pts / 40), 0, 100);
  }

  // Staff age and learn (only when the league has staff).
  staffOffseason(league, rng);

  // 3) Retirements: old players, and free agents nobody wants.
  for (const p of Object.values(league.players)) {
    if (p.status === 'retired' || p.status === 'academy') continue;
    let chance = 0;
    if (p.age >= 39) chance = 1;
    else if (p.age >= 35) chance = 0.45 + (p.age - 35) * 0.12;
    else if (p.age >= 32) chance = 0.08 + (p.age - 32) * 0.06;
    if (p.status === 'freeAgent') {
      // Nobody signed him for about two off-seasons, or he is clearly not good enough: he leaves the league.
      if (p.faRounds >= 10) chance = 1;
      else if (p.age >= 33) chance = Math.max(chance, 0.5);
      else if (p.ovr < 38 && p.age >= 21) chance = Math.max(chance, 0.5);
    }
    if (p.status === 'roster' && p.ovr >= 60) chance *= 0.5;
    if (rng.chance(chance)) {
      if (p.status === 'roster') {
        p.contract = null;
      }
      p.status = 'retired';
      p.teamId = null;
      league.retired.push({ id: p.id, name: `${p.firstName} ${p.lastName}`, retiredAfterSeason: league.season, academyTeamId: p.academyTeamId, history: p.history });
      delete league.players[p.id];
      report.retired++;
    }
  }

  // 4) Academy: new intake, promotions and releases; occasional investment.
  for (const team of league.teams) {
    report.academyIntake += academyIntake(league, team, rng).length;
    if (team.controller === 'ai') {
      const r = aiAcademyDecisions(league, team);
      report.academyPromoted += r.promoted;
      report.academyReleased += r.released;
      aiAcademyInvestment(team);
    }
  }

  // 5) New free agents from abroad keep the player pool stable (no draft in this league model).
  const active = Object.values(league.players).filter((p) => p.status === 'roster').length;
  const targetPool = league.teams.length * 14;
  const imports = Math.max(6, Math.round((targetPool - active) * 0.9 + league.teams.length * 0.75));
  for (let i = 0; i < imports; i++) {
    const p = generatePlayer(league, rng, { talent: rng.normal(43 + league.config.talentOffset, 7), age: randomAdultAge(rng), peak: true });
    league.players[p.id] = p;
  }
  report.imports = imports;
  return report;
}

/**
 * Step 6: strategy, transfer windows, trades and free agency. With a shared
 * market across divisions, the world calls this once on a merged view.
 */
export function offseasonMarket(league: League, report: OffseasonReport, opts: { updateStrategy?: boolean } = {}): void {
  const rng = rngOf(league);
  // 6) Strategy, market windows and free agency.
  refreshMarketValues(league);
  if (opts.updateStrategy !== false) updateStrategies(league);
  const before = league.transfers.length;
  report.transfers += runAiTransferWindow(league, rng);
  report.trades += runAiTrades(league, rng, 14);
  report.freeAgentSignings += runFreeAgency(league, rng, 6);
  report.transfers += runAiTransferWindow(league, rng);
  void before;
}


/** Steps 7-8: legal rosters, sponsors, books, new schedule. */
export function offseasonAfterMarket(league: League, report: OffseasonReport): void {
  const rng = rngOf(league);
  report.freeAgentSignings += fillMinimumRosters(league);
  // 7) Trim oversized rosters (release with half the remaining salary paid).
  for (const team of league.teams) {
    const roster = rosterOf(league, team.id).sort((a, b) => playerUtility(team, a) - playerUtility(team, b));
    while (roster.length > rosterCap(team)) {
      const p = roster.shift() as Player;
      if (p.contract) addExpense(team, 'releases', p.contract.salary * p.contract.yearsLeft * ECONOMY.releaseCostShare);
      p.status = 'freeAgent';
      p.teamId = null;
      p.contract = null;
      report.released++;
    }
  }

  // 8) New season set-up.
  for (const team of league.teams) {
    const avgAttendance = attendanceAverage(league, team.id);
    if (team.controller === 'ai' && avgAttendance > 0) aiTicketPrice(team, avgAttendance);
    team.finances.sponsors = pickSponsors(league, team, rng);
    resetSeasonBooks(team);
  }
  for (const p of Object.values(league.players)) {
    p.stats = emptyStats();
    p.youthStats = undefined;
    p.youthEff = undefined;
    p.injuryGames = 0;
    p.fitness = undefined;
  }
  // Drop long-retired players' heavy data could happen here; we keep them for history.
  league.season += 1;
  league.round = 0;
  league.phase = 'regular';
  league.playoffs = [];
  league.listings = [];
  league.schedule = createSchedule(league, rng);
  league.standings = initStandings(league);
  refreshMarketValues(league);
  for (const team of league.teams) {
    autoRotation(league, team);
    if (team.controller === 'ai') team.tactics = autoTactics(league, team);
  }
  void rosterStrength;
}

function attendanceAverage(league: League, teamId: string): number {
  const games = league.schedule.filter((g) => g.homeId === teamId && g.result && !g.playoff);
  if (games.length === 0) return 0;
  return games.reduce((s, g) => s + (g.result?.attendance ?? 0), 0) / games.length;
}
