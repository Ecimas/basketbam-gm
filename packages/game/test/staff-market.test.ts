import { describe, expect, it } from 'vitest';
import { GameWorld } from '../src';

const brand = (name: string) => ({ name, abbrev: name.slice(0, 3), color: '#1D4ED8' });

describe('staff market', () => {
  it('computer clubs bid for listed staff; another person can buy at the asking fee', () => {
    const g = GameWorld.create(5, 2);
    const [a, b] = g.freeClubs();
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    expect(g.join('ben', b!.id, brand('Ereliai')).ok).toBe(true);
    const ana = g.session(a!.id);
    const ben = g.session(b!.id);
    const cands = ana.staffAcademy().candidates;
    expect(ana.hireTrainee(cands[0]!.id).ok).toBe(true);
    expect(ana.hireTrainee(cands[1]!.id).ok).toBe(true);
    const [t1, t2] = [cands[0]!.id, cands[1]!.id];

    // Cheap listing: a computer club bids within a few days.
    const deal = ana.staffDeal(t1)!;
    expect(deal.value).toBeGreaterThan(0);
    expect(ana.setStaffListed(t1, deal.value).ok).toBe(true);
    for (let i = 0; i < 12 && !ana.staffDeal(t1)!.bids.length; i++) g.playDay();
    const bid = ana.staffDeal(t1)!.bids[0];
    expect(bid).toBeDefined();
    expect(ana.overview().decisions.some((d) => d.kind === 'staffBid')).toBe(true);
    const cash = ana.club().cash;
    expect(ana.respondStaffBid(bid!.id, true).ok).toBe(true);
    expect(ana.club().cash).toBe(cash + bid!.fee);
    expect(ana.staffAcademy().trainees.some((x) => x.id === t1)).toBe(false);

    // Person to person at the asking fee.
    expect(ana.setStaffListed(t2, 30_000).ok).toBe(true);
    const row = ben.staffExchange().find((r) => r.id === t2);
    expect(row?.fee).toBe(30_000);
    expect(ben.buyStaff(t2).ok).toBe(true);
    expect(ben.staffAcademy().trainees.some((x) => x.id === t2)).toBe(true);
    expect(ana.staffAcademy().trainees.some((x) => x.id === t2)).toBe(false);
    expect(ben.staffExchange().length).toBe(0);
  }, 120_000);
});
