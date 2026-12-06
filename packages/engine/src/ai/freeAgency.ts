import type { Rng } from '../rng.js';
import type { League, Player, Team, TransferRecord } from '../types.js';
import { ECONOMY, RULES } from '../constants.js';
import { wageRoom } from '../finance.js';
import { signToTeam } from '../generator.js';
import { noteAcquired } from '../market/acquired.js';
import { acceptsOffer, offerScore, preferredYears, salaryDemand } from '../market/contracts.js';
import { rosterOf } from './rotation.js';
import { dealGain, playerUtility, rosterIndex, satiatedTeams } from './evaluate.js';

interface Offer {
  team: Team;
  salary: number;
}

export function freeAgents(league: League): Player[] {
  return Object.values(league.players).filter((p) => p.status === 'freeAgent');
}

function record(league: League, p: Player, teamId: string, kind: TransferRecord['kind']): void {
  const rec: TransferRecord = {
    season: league.season,
    round: league.round,
    playerId: p.id,
    fromTeamId: null,
    toTeamId: teamId,
    fee: 0,
    valueAtSale: p.marketValue,
    ovr: p.ovr,
    age: p.age,
    position: p.position,
    kind,
  };
  league.transfers.push(rec);
  noteAcquired(p, rec);
}

/**
 * Free agency in rounds: each AI club makes at most one offer per round to the
 * free agent that helps it most within its wage budget; each player then picks
 * his best offer (or waits, lowering his demand next round).
 */
export function runFreeAgency(league: League, rng: Rng, rounds = 6): number {
  let signed = 0;
  for (let r = 0; r < rounds; r++) {
    // Only the best ~80 free agents are realistic targets; this keeps big worlds fast.
    const pool = freeAgents(league).sort((a, b) => b.ovr - a.ovr).slice(0, 80);
    if (pool.length === 0) break;
    const rosters = rosterIndex(league);
    const offers = new Map<string, Offer[]>();
    const satiated = satiatedTeams(league, league.divisionOf);
    for (const team of rng.shuffle(league.teams.filter((t) => t.controller === 'ai'))) {
      const roster = rosters.get(team.id) ?? [];
      const size = roster.length;
      if (size >= RULES.rosterMax) continue;
      // The runaway leader only signs to fill the roster, and only cheap players.
      if (satiated.has(team.id) && size >= RULES.rosterMin) continue;
      const room = wageRoom(league, team);
      let best: { p: Player; gain: number; salary: number } | null = null;
      for (const p of pool) {
        const demand = salaryDemand(p);
        const salary = Math.round(demand * (0.95 + team.personality.risk * 0.1));
        if (salary > room && salary > ECONOMY.minSalary) continue;
        let gain = dealGain(league, team, [p], [], roster);
        if (size < RULES.rosterMin) gain += 1 + playerUtility(team, p) / 100; // must fill roster
        if (gain <= 0.05) continue;
        // Value for money matters to frugal clubs.
        const adj = gain - (salary / 1_000_000) * team.personality.frugal * 0.5;
        if (!best || adj > best.gain) best = { p, gain: adj, salary };
      }
      if (!best) continue;
      const list = offers.get(best.p.id) ?? [];
      list.push({ team, salary: best.salary });
      offers.set(best.p.id, list);
    }
    for (const [pid, list] of offers) {
      const p = league.players[pid] as Player;
      list.sort((a, b) => offerScore(league, p, b.team, b.salary) - offerScore(league, p, a.team, a.salary));
      const top = list[0] as Offer;
      if (rosterOf(league, top.team.id).length >= RULES.rosterMax) continue;
      if (acceptsOffer(league, p, top.team, top.salary, rng)) {
        signToTeam(p, top.team.id, top.salary, preferredYears(p));
        record(league, p, top.team.id, 'freeAgent');
        signed++;
      }
    }
    for (const p of freeAgents(league)) p.faRounds += 1;
  }
  return signed;
}

/** Make sure every club has a legal roster: sign the best cheap free agents. */
export function fillMinimumRosters(league: League): number {
  let signed = 0;
  for (const team of league.teams) {
    while (rosterOf(league, team.id).length < RULES.rosterMin) {
      const pool = freeAgents(league).sort((a, b) => playerUtility(team, b) - playerUtility(team, a));
      const p = pool[0];
      if (!p) break;
      signToTeam(p, team.id, Math.max(ECONOMY.minSalary, Math.round(salaryDemand(p) * 0.6)), 1);
      record(league, p, team.id, 'freeAgent');
      signed++;
    }
  }
  return signed;
}
