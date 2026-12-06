import type { Rng } from '../rng.js';
import type { League, Player, Team, TransferRecord } from '../types.js';
import { payroll, wageBudget } from '../finance.js';
import { RULES } from '../constants.js';
import { rosterOf } from './rotation.js';
import { dealGain, satiatedTeams } from './evaluate.js';
import { noteAcquired } from '../market/acquired.js';

export interface TradeProposal {
  fromId: string;
  toId: string;
  give: string[];
  get: string[];
}

/** Trades must not push a club further over its wage budget than it already is. */
export function tradeWagesOk(league: League, team: Team, incoming: Player[], outgoing: Player[]): boolean {
  const inSal = incoming.reduce((s, p) => s + (p.contract?.salary ?? 0), 0);
  const outSal = outgoing.reduce((s, p) => s + (p.contract?.salary ?? 0), 0);
  const after = payroll(league, team.id) + inSal - outSal;
  return after <= wageBudget(team) || inSal <= outSal * 1.1;
}

/**
 * Would an AI club accept this trade? Used for AI-AI trades and offers from humans.
 * `cashIn` is money the AI club receives (negative if it pays).
 */
export function aiAcceptsTrade(league: League, team: Team, incoming: Player[], outgoing: Player[], rng: Rng, cashIn = 0): boolean {
  if (!tradeWagesOk(league, team, incoming, outgoing)) return false;
  if (cashIn < 0 && team.finances.cash < -cashIn) return false;
  // Money converts to "strength points" at roughly the price of a rotation player.
  const gain = dealGain(league, team, incoming, outgoing) + cashIn / 400_000;
  // A small "they must win the trade" margin, lower for risk-takers.
  return gain > 0.3 - team.personality.risk * 0.2 + rng.normal(0, 0.05);
}

/** Swap players; `cashAtoB` moves money from club a to club b as part of the deal. */
export function executeTrade(league: League, a: Team, b: Team, aGives: Player[], bGives: Player[], cashAtoB = 0): void {
  if (cashAtoB !== 0) {
    a.finances.cash -= cashAtoB;
    b.finances.cash += cashAtoB;
  }
  for (const p of aGives) p.teamId = b.id;
  for (const p of bGives) p.teamId = a.id;
  const recs: TransferRecord[] = [...aGives.map((p) => [p, a, b] as const), ...bGives.map((p) => [p, b, a] as const)].map(([p, from, to]) => ({
    season: league.season,
    round: league.round,
    playerId: p.id,
    fromTeamId: from.id,
    toTeamId: to.id,
    fee: 0,
    valueAtSale: p.marketValue,
    ovr: p.ovr,
    age: p.age,
    position: p.position,
    kind: 'trade',
  }));
  league.transfers.push(...recs);
  for (const r of recs) noteAcquired(league.players[r.playerId] as Player, r);
}

/**
 * AI-to-AI trades: random pairs of clubs look for 1-for-1 or 2-for-1 swaps
 * that both sides consider a win (typically contender <-> rebuilder).
 */
export function runAiTrades(league: League, rng: Rng, attempts = 12): number {
  let done = 0;
  const ai = league.teams.filter((t) => t.controller === 'ai');
  const satiated = satiatedTeams(league, league.divisionOf);
  for (let i = 0; i < attempts; i++) {
    const a = rng.pick(ai);
    const b = rng.pick(ai);
    if (a === b) continue;
    if (satiated.has(a.id) || satiated.has(b.id)) continue;
    const ra = rosterOf(league, a.id).sort((x, y) => y.ovr - x.ovr);
    const rb = rosterOf(league, b.id).sort((x, y) => y.ovr - x.ovr);
    let best: { give: Player[]; get: Player[]; score: number } | null = null;
    // 1-for-1 among each side's top 11.
    for (const pa of ra.slice(0, 11)) {
      for (const pb of rb.slice(0, 11)) {
        const ga = dealGain(league, a, [pb], [pa]);
        if (ga <= 0.3) continue;
        const gb = dealGain(league, b, [pa], [pb]);
        if (gb <= 0.3) continue;
        const score = Math.min(ga, gb);
        if (!best || score > best.score) best = { give: [pa], get: [pb], score };
      }
    }
    // 2-for-1: a consolidates two players into one better one.
    if (!best && ra.length >= 13) {
      for (const pb of rb.slice(0, 6)) {
        for (let x = 2; x < Math.min(ra.length, 10); x++) {
          for (let y = x + 1; y < Math.min(ra.length, 11); y++) {
            const give = [ra[x] as Player, ra[y] as Player];
            if (rb.length >= 15) continue;
            const ga = dealGain(league, a, [pb], give);
            if (ga <= 0.3) continue;
            const gb = dealGain(league, b, give, [pb]);
            if (gb <= 0.3) continue;
            const score = Math.min(ga, gb);
            if (!best || score > best.score) best = { give, get: [pb], score };
          }
        }
      }
    }
    if (!best) continue;
    if (!tradeWagesOk(league, a, best.get, best.give) || !tradeWagesOk(league, b, best.give, best.get)) continue;
    if (rosterOf(league, a.id).length - best.give.length + best.get.length < RULES.rosterMin) continue;
    if (rosterOf(league, b.id).length - best.get.length + best.give.length < RULES.rosterMin) continue;
    if (rosterOf(league, b.id).length - best.get.length + best.give.length > RULES.rosterMax) continue;
    executeTrade(league, a, b, best.give, best.get);
    done++;
  }
  return done;
}
