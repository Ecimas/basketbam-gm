import { describe, expect, it } from 'vitest';
import { GameWorld } from '../src';

const brand = (name: string) => ({ name, abbrev: name.slice(0, 3), color: '#1D4ED8' });

describe('staff academy', () => {
  it('trainees learn on game days and can be promoted into the main staff', () => {
    const g = GameWorld.create(5, 2);
    const [a] = g.freeClubs();
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    const c = g.session(a!.id);
    const acad = c.staffAcademy();
    expect(acad.candidates.length).toBe(5);
    // Looking does not change anything.
    expect(c.staffAcademy()).toEqual(acad);
    for (const cand of acad.candidates.slice(0, 3)) expect(c.hireTrainee(cand.id).ok).toBe(true);
    expect(c.hireTrainee(acad.candidates[3]!.id)).toEqual({ ok: false, reason: 'traineeSlots' });
    expect(c.releaseTrainee(acad.candidates[2]!.id).ok).toBe(true);
    const t0 = c.staffAcademy().trainees[0]!;
    expect(t0.potLo).toBeLessThanOrEqual(t0.potHi);

    for (let i = 0; i < 15; i++) g.playDay();
    const t1 = c.staffAcademy().trainees.find((x) => x.id === t0.id)!;
    expect(t1.skill).toBeGreaterThan(t0.skill);

    expect(c.promoteTrainee(t0.id).ok).toBe(true);
    expect(c.staffAcademy().trainees.some((x) => x.id === t0.id)).toBe(false);
    const main = c.training().staff.find((s) => s.id === t0.id)!;
    expect(main.role).toBe(t0.role);
    expect(c.training().staff.filter((s) => s.role === t0.role).length).toBe(1);
  }, 120_000);
});
