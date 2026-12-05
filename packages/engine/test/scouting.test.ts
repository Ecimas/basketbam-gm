import { describe, expect, it } from 'vitest';
import { generateLeague, scoutAccuracy, scoutRange, scoutedPotential, scoutedTraits } from '../src';

describe('scouting', () => {
  it('an average scout keeps the old error; a better one is closer', () => {
    expect(scoutAccuracy(50)).toBe(1);
    expect(scoutAccuracy(100)).toBeCloseTo(0.4);
    const lg = generateLeague({ seed: 3 });
    const [a, b] = lg.teams;
    const young = Object.values(lg.players).filter((p) => p.age < 23 && p.teamId === b!.id);
    expect(young.length).toBeGreaterThan(0);
    let errAvg = 0;
    let errTop = 0;
    for (const p of young) {
      expect(scoutRange(a!, p, 90)).toBeLessThan(scoutRange(a!, p, 50));
      expect(scoutedPotential(a!, p)).toBe(scoutedPotential(a!, p, 50));
      errAvg += Math.abs(scoutedPotential(a!, p, 50) - p.pot);
      errTop += Math.abs(scoutedPotential(a!, p, 95) - p.pot);
      expect(Math.abs(scoutedPotential(a!, p, 95) - p.pot)).toBeLessThanOrEqual(Math.ceil(scoutRange(a!, p, 95)) + 1);
    }
    expect(errTop).toBeLessThanOrEqual(errAvg);
  });

  it('hidden traits need a good enough scout', () => {
    const lg = generateLeague({ seed: 4 });
    const [a, b] = lg.teams;
    const other = Object.values(lg.players).find((p) => p.teamId === b!.id)!;
    const own = Object.values(lg.players).find((p) => p.teamId === a!.id)!;
    expect(scoutedTraits(a!, other, 50)).toEqual([]);
    expect(scoutedTraits(a!, own, 50)).toHaveLength(6);
    expect(scoutedTraits(a!, other, 80)).toHaveLength(6);
    // A perfect scout reads the true band.
    for (const x of scoutedTraits(a!, other, 100)) {
      const v = other.traits[x.key];
      expect(x.level).toBe(v < 0.35 ? 'low' : v > 0.65 ? 'high' : 'mid');
    }
  });
});
