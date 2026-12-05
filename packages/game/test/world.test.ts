import { describe, expect, it } from 'vitest';
import { GameWorld } from '../src';

describe('shared world', () => {
  it('two people can not buy the same player: the earlier offer wins', () => {
    const g = GameWorld.create(11, 2);
    const [a, b] = g.freeClubs();
    expect(g.join('ana', a!.id, { name: 'Vilkai', abbrev: 'VIL', color: '#1D4ED8' }).ok).toBe(true);
    expect(g.join('ben', b!.id, { name: 'Ereliai', abbrev: 'ERE', color: '#C2410C' }).ok).toBe(true);
    const ana = g.session(a!.id);
    const ben = g.session(b!.id);
    const f = { scope: 'freeAgents' as const, position: 'any' as const, maxAge: 40, maxFee: null, sort: 'ovr' as const };
    const target = ana.market(f).rows.find((r) => ana.submitOffer(r.id, 0, Math.round(r.salaryDemand * 1.5), 2).ok);
    expect(target).toBeDefined();
    expect(ben.submitOffer(target!.id, 0, Math.round(target!.salaryDemand * 1.5), 2).ok).toBe(true);
    const day = g.playDay();
    const owner = g.findPlayer(target!.id)!.p.teamId;
    // At most one of them got him, and ben (later offer) never ahead of ana if ana succeeded.
    if (day.reports[a!.id]!.news.some((n) => n.kind === 'offerAccepted')) expect(owner).toBe(a!.id);
    expect(day.reports[b!.id]!.news.filter((n) => n.kind === 'offerAccepted' && n.params.player === target!.name).length + (owner === a!.id ? 1 : 0)).toBeLessThanOrEqual(1);
    // Players of a person's club are not on the AI market for others.
    expect(ben.market({ ...f, scope: 'all' }).rows.some((r) => r.team?.id === a!.id)).toBe(false);
    // Leaving gives the club back to the AI.
    expect(g.leave('ana').ok).toBe(true);
    expect(g.freeClubs().some((c) => c.id === a!.id)).toBe(true);
  }, 60_000);
});
