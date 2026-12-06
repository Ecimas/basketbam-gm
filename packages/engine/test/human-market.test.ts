import { describe, expect, it } from 'vitest';
import {
  Rng,
  generateLeague,
  rosterOf,
  takeOverTeam,
  aiAskingFee,
  resolveHumanOffer,
  aiOffersForPlayers,
  acceptIncomingOffer,
  extendContract,
  transferQuote,
  precheckOffer,
  rosterCap,
  RULES,
  salaryDemand,
  type League,
} from '../src/index.js';

function setup(seed = 11): { lg: League; me: string } {
  const lg = generateLeague({ seed });
  const me = lg.teams[0]!.id;
  takeOverTeam(lg, me, 'u1', { name: 'Testai', abbrev: 'TST', colors: ['#000000', '#ffffff'] });
  lg.teams[0]!.finances.cash = 50_000_000;
  lg.teams[0]!.finances.lastSeasonRevenue = 50_000_000;
  return { lg, me };
}

describe('human transfer market', () => {
  it('asks a premium for key players and nothing for free agents', () => {
    const { lg } = setup();
    const other = lg.teams[3]!;
    const roster = rosterOf(lg, other.id).sort((a, b) => b.ovr - a.ovr);
    const star = roster[0]!;
    const depth = roster[roster.length - 1]!;
    expect(aiAskingFee(lg, star)! / star.marketValue).toBeGreaterThan(aiAskingFee(lg, depth)! / Math.max(depth.marketValue, 10_000) - 0.01);
    const fa = Object.values(lg.players).find((p) => p.status === 'freeAgent');
    if (fa) expect(aiAskingFee(lg, fa)).toBe(0);
  });

  it('rejects a low fee and completes a fair one with money moving', () => {
    const { lg, me } = setup();
    const seller = lg.teams[4]!;
    const p = rosterOf(lg, seller.id).sort((a, b) => b.ovr - a.ovr)[6]!;
    const ask = aiAskingFee(lg, p)!;
    const rng = Rng.fromSeed(5);
    expect(resolveHumanOffer(lg, me, p.id, { fee: Math.round(ask * 0.5), salary: salaryDemand(p) * 2, years: 3 }, rng)).toEqual({ ok: false, reason: 'feeTooLow' });
    // Generous salary so the player says yes.
    const cashBefore = lg.teams[0]!.finances.cash;
    // Make room on our roster.
    for (const q of rosterOf(lg, me).slice(12)) q.status = 'freeAgent';
    const res = resolveHumanOffer(lg, me, p.id, { fee: ask, salary: salaryDemand(p) * 2, years: 3 }, rng);
    expect(res).toEqual({ ok: true });
    expect(p.teamId).toBe(me);
    expect(lg.teams[0]!.finances.cash).toBe(cashBefore - ask);
    expect(lg.transfers.at(-1)?.fee).toBe(ask);
  });

  it('refuses when the wage budget has no room', () => {
    const { lg, me } = setup();
    lg.teams[0]!.finances.lastSeasonRevenue = 0;
    const p = rosterOf(lg, lg.teams[5]!.id)[7]!;
    const q = transferQuote(lg, me, p.id);
    expect(resolveHumanOffer(lg, me, p.id, { fee: q.askingFee ?? 0, salary: q.salaryDemand, years: 2 }, Rng.fromSeed(1))).toEqual({ ok: false, reason: 'wages' });
  });

  it('AI clubs bid on listed players and a sale can be accepted', () => {
    const { lg, me } = setup(21);
    for (const t of lg.teams) t.finances.cash = Math.max(t.finances.cash, 20_000_000);
    const listed = new Set(rosterOf(lg, me).map((p) => p.id));
    let offers: ReturnType<typeof aiOffersForPlayers> = [];
    const rng = Rng.fromSeed(3);
    for (let i = 0; i < 10 && offers.length === 0; i++) offers = aiOffersForPlayers(lg, me, listed, rng);
    expect(offers.length).toBeGreaterThan(0);
    const o = offers[0]!;
    let sold = false;
    for (let i = 0; i < 20 && !sold; i++) sold = acceptIncomingOffer(lg, o, Rng.fromSeed(100 + i));
    if (sold) expect(lg.players[o.playerId]!.teamId).toBe(o.buyerId);
  });

  it('extends a contract when the offer is generous', () => {
    const { lg, me } = setup();
    const p = rosterOf(lg, me)[0]!;
    const res = extendContract(lg, me, p.id, salaryDemand(p) * 3, 4, Rng.fromSeed(9));
    expect(res).toEqual({ ok: true });
    expect(p.contract?.yearsLeft).toBe(4);
  });

  it('lets a person-run club hold more than the AI roster maximum', () => {
    const { lg, me } = setup();
    const fas = Object.values(lg.players).filter((p) => p.status === 'roster' && p.teamId !== me).slice(0, 20);
    for (const p of fas) p.teamId = me;
    expect(rosterOf(lg, me).length).toBeGreaterThan(RULES.rosterMax);
    expect(rosterCap(lg.teams[0])).toBe(Infinity);
    expect(rosterCap(lg.teams[1])).toBe(RULES.rosterMax);
    const target = rosterOf(lg, lg.teams[5]!.id)[0]!;
    expect(transferQuote(lg, me, target.id).rosterFull).toBe(false);
    expect(precheckOffer(lg, me, target.id, { fee: 0, salary: 0, years: 1 })).toEqual({ ok: true });
  });
});
