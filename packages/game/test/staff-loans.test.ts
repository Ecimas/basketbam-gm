import { describe, expect, it } from 'vitest';
import { GameWorld } from '../src';

const brand = (name: string) => ({ name, abbrev: name.slice(0, 3), color: '#1D4ED8' });

describe('staff loans', () => {
  it('a trainee lent to a computer club learns faster and comes back at season end; people can borrow and recall', () => {
    const g = GameWorld.create(5, 2);
    const [a, b] = g.freeClubs();
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    expect(g.join('ben', b!.id, brand('Ereliai')).ok).toBe(true);
    const ana = g.session(a!.id);
    const ben = g.session(b!.id);
    const cands = ana.staffAcademy().candidates;
    const [t1, t2] = [cands[0]!.id, cands[1]!.id];
    expect(ana.hireTrainee(t1).ok).toBe(true);
    expect(ana.hireTrainee(t2).ok).toBe(true);

    // To a computer club.
    expect(ana.setStaffLoanListed(t1, true).ok).toBe(true);
    for (let i = 0; i < 12 && !ana.staffDeal(t1)!.bids.length; i++) g.playDay();
    const req = ana.staffDeal(t1)!.bids[0]!;
    expect(req.loan).toBe(true);
    expect(ana.respondStaffBid(req.id, true).ok).toBe(true);
    expect(ana.staffLoansOut().map((l) => l.id)).toEqual([t1]);
    expect(ana.recallStaff(t1)).toEqual({ ok: false, reason: 'tooEarly' });

    // To another person, then recalled.
    expect(ana.setStaffLoanListed(t2, true).ok).toBe(true);
    const role2 = cands[1]!.role;
    const held = ben.training().staff.find((s) => s.role === role2);
    if (held) ben.fireStaff(held.id);
    expect(ben.staffExchange().find((r) => r.id === t2)?.loanFee).toBeGreaterThan(0);
    expect(ben.borrowStaff(t2).ok).toBe(true);
    expect(ben.training().staff.find((s) => s.id === t2)?.onLoan).toBe(true);
    for (let i = 0; i < 6; i++) g.playDay();
    expect(ana.recallStaff(t2).ok).toBe(true);
    expect(ben.training().staff.some((s) => s.id === t2)).toBe(false);
    expect(ana.staffAcademy().trainees.some((x) => x.id === t2)).toBe(true);

    // Season end: t1 comes home, having learned.
    const start = ana.staffLoansOut()[0]!.skillStart;
    let r = g.playDay();
    while (!r.seasonEnded) r = g.playDay();
    expect(ana.staffLoansOut().length).toBe(0);
    const back = ana.staffAcademy().trainees.find((x) => x.id === t1)!;
    expect(back.skill).toBeGreaterThan(start);
  }, 180_000);
});
