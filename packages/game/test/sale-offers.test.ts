import { describe, expect, it } from 'vitest';
import { aiAnswerCounter } from '@basketbam/engine';
import { GameWorld } from '../src';

const brand = (name: string) => ({ name, abbrev: name.slice(0, 3), color: '#1D4ED8' });

describe('offers for my players', () => {
  it('a computer club meets in the middle, says yes within its limit and walks away from a silly price', () => {
    expect(aiAnswerCounter(100_000, 120_000, 115_000, 0, false)).toEqual({ kind: 'accept', fee: 115_000 });
    expect(aiAnswerCounter(100_000, 120_000, 130_000, 0, false)).toEqual({ kind: 'raise', fee: 115_000, final: false });
    expect(aiAnswerCounter(115_000, 120_000, 130_000, 1, false)).toEqual({ kind: 'raise', fee: 120_000, final: true });
    expect(aiAnswerCounter(120_000, 120_000, 130_000, 2, true)).toEqual({ kind: 'walkAway' });
    expect(aiAnswerCounter(100_000, 120_000, 200_000, 0, false)).toEqual({ kind: 'walkAway' });
  });

  it('shows what I paid and the profit; haggling with an AI club ends in the history', () => {
    const g = GameWorld.create(21, 2);
    const [a] = g.freeClubs();
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    const c = g.session(a!.id);
    for (const p of c.roster().rotation.slice(0, 8)) c.toggleListed(p.id);
    const bids = () => c.overview().decisions.filter((d) => d.kind === 'incoming' && !d.loan);
    for (let i = 0; i < 12 && bids().length < 2; i++) g.playDay();
    const [d1, d2] = bids();
    expect(d1 && d2).toBeTruthy();
    // Nobody was bought yet: they cost nothing, so the whole fee is profit.
    expect(d1!.sale!.paid).toBe(0);
    expect(d1!.sale!.profit).toBe(d1!.fee);
    expect(d1!.sale!.marketValue).toBeGreaterThan(0);
    expect(['academy', 'start']).toContain(d1!.sale!.how);
    // The bid is in the negotiations history while open.
    const open = c.negotiations().items.find((n) => n.playerId === d1!.playerId)!;
    expect(open.attempts[0]!.kind).toBe('sale');
    expect(open.attempts[0]!.status).toBe('pending');

    expect(c.counterOffer(d1!.id, d1!.fee! - 1000)).toEqual({ ok: false, reason: 'askHigher' });
    // Far too much: the club walks away.
    expect(c.counterOffer(d1!.id, d1!.fee! * 3)).toEqual({ ok: true, message: 'walkAway' });
    expect(bids().some((d) => d.id === d1!.id)).toBe(false);
    const gone = c.negotiations().items.find((n) => n.playerId === d1!.playerId)!.attempts[0]!;
    expect(gone.status).toBe('rejected');
    expect(gone.reason).toBe('walkedAway');
    expect(gone.steps.map((s) => s.by)).toEqual(['them', 'me']);

    // A small rise: yes at once, or a better offer.
    const r = c.counterOffer(d2!.id, Math.round((d2!.fee! * 1.05) / 1000) * 1000);
    // A deal can still fail when the player does not want to move.
    expect(r.ok || r.reason).toSatisfy((x: unknown) => x === true || x === 'playerRefused');
    if (r.ok && (r.message === 'raise' || r.message === 'final')) {
      const now = bids().find((d) => d.id === d2!.id)!;
      expect(now.fee!).toBeGreaterThan(d2!.fee!);
      expect(now.sale!.asked).toBe(Math.round((d2!.fee! * 1.05) / 1000) * 1000);
    }
  }, 120_000);

  it('two people haggle: the owner asks more, the buyer agrees, and the price is remembered', () => {
    const g = GameWorld.create(8, 2);
    const [a, b] = g.freeClubs();
    g.join('ana', a!.id, brand('Vilkai'));
    g.join('ben', b!.id, brand('Ereliai'));
    const ana = g.session(a!.id);
    const ben = g.session(b!.id);
    const target = ben.roster().rotation[3]!;
    const q = ana.offerQuote(target.id)!;
    expect(ana.submitOffer(target.id, 50_000, Math.round(q.salaryDemand * 1.2), 2)).toEqual({ ok: true });
    const d = ben.overview().decisions.find((x) => x.kind === 'humanOffer')!;
    expect(d.sale!.profit).toBe(50_000 - d.sale!.paid);
    expect(ben.counterOffer(d.id, 80_000)).toEqual({ ok: true, message: 'sent' });
    // Ben waits; Ana sees the asking price.
    expect(ben.overview().decisions.find((x) => x.id === d.id)!.sale!.waiting).toBe(true);
    const c = ana.overview().decisions.find((x) => x.kind === 'humanCounter')!;
    expect(c.fee).toBe(80_000);
    expect(c.myFee).toBe(50_000);
    // Ana meets in the middle, Ben asks again, Ana agrees.
    expect(ana.counterOffer(c.id, 90_000)).toEqual({ ok: false, reason: 'between' });
    expect(ana.counterOffer(c.id, 65_000)).toEqual({ ok: true, message: 'sent' });
    expect(ben.overview().decisions.find((x) => x.id === d.id)!.fee).toBe(65_000);
    expect(ben.counterOffer(d.id, 70_000).ok).toBe(true);
    const res = ana.respondHumanOffer(c.id, true);
    expect(res.ok).toBe(true);
    const p = g.findPlayer(target.id)!.p;
    expect(p.teamId).toBe(a!.id);
    expect(p.acquired).toMatchObject({ fee: 70_000, how: 'transfer' });
    const sold = ben.negotiations().items.find((n) => n.playerId === target.id)!.attempts[0]!;
    expect(sold.status).toBe('accepted');
    expect(sold.fee).toBe(70_000);
    expect(sold.steps.map((s) => s.fee)).toEqual([50_000, 80_000, 65_000, 70_000, 70_000]);
    const bought = ana.negotiations().items.find((n) => n.playerId === target.id)!.attempts[0]!;
    expect(bought.status).toBe('accepted');
    expect(bought.fee).toBe(70_000);
  }, 60_000);
});
