import { describe, expect, it } from 'vitest';
import { GameWorld } from '../src';

const brand = (name: string) => ({ name, abbrev: name.slice(0, 3), color: '#1D4ED8' });

describe('staff contracts', () => {
  it('a staff member in his last season can be extended and then stays after the off-season', () => {
    const g = GameWorld.create(5, 2);
    const [a] = g.freeClubs();
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    const c = g.session(a!.id);
    const [r1, r2] = c.training().emptyRoles;
    const keep = c.staffMarket(r1!)!.candidates[0]!;
    const lose = c.staffMarket(r2!)!.candidates[0]!;
    expect(c.hireStaff(keep.id).ok).toBe(true);
    expect(c.hireStaff(lose.id).ok).toBe(true);

    // Two seasons: after the first one both have one year left.
    let r = g.playDay();
    while (!r.seasonEnded) r = g.playDay();
    g.playDay();
    expect(c.training().staff.find((s) => s.id === keep.id)!.contractYears).toBe(1);

    // Late in the season the home screen warns about both.
    for (let i = 0; i < 20; i++) g.playDay();
    const warn = c.overview().decisions.find((d) => d.kind === 'staffContracts');
    expect(warn?.count).toBe(2);

    const q = c.staffExtension(keep.id)!;
    expect(q.salaryDemand).toBeGreaterThanOrEqual(q.currentSalary);
    expect(c.extendStaff(keep.id, Math.round(q.salaryDemand * 0.8), q.preferredYears)).toEqual({ ok: false, reason: 'staffRefused' });
    expect(c.extendStaff(keep.id, q.salaryDemand, q.preferredYears).ok).toBe(true);
    expect(c.overview().decisions.find((d) => d.kind === 'staffContracts')?.count).toBe(1);

    r = g.playDay();
    while (!r.seasonEnded) r = g.playDay();
    g.playDay();
    const ids = c.training().staff.map((s) => s.id);
    expect(ids).toContain(keep.id);
    expect(ids).not.toContain(lose.id);
  }, 120_000);
});
