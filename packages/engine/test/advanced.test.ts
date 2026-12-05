import { describe, expect, it } from 'vitest';
import { emptyStats, pir, teamAdvanced } from '../src';

describe('advanced stats', () => {
  it('PIR follows the EuroLeague formula', () => {
    const s = { ...emptyStats(), gp: 1, pts: 20, fgm: 7, fga: 15, tpm: 2, tpa: 5, ftm: 4, fta: 5, orb: 2, drb: 5, ast: 3, stl: 1, blk: 1, tov: 2, pf: 3, fd: 4, blka: 1 };
    // 20+7+3+1+1+4 = 36; minus 8 missed FG, 1 missed FT, 2 TO, 1 blocked, 3 fouls = 15
    expect(pir(s)).toBe(21);
  });
  it('team ratings per 100 possessions', () => {
    const own = { ...emptyStats(), pts: 80, fgm: 30, fga: 65, tpm: 8, tpa: 24, ftm: 12, fta: 16, orb: 10, drb: 25, tov: 12, min: 200 };
    const opp = { ...emptyStats(), pts: 72, fgm: 27, fga: 63, tpm: 6, tpa: 20, ftm: 12, fta: 18, orb: 9, drb: 24, tov: 14, min: 200 };
    const a = teamAdvanced(own, opp, 72, 72, 1);
    expect(a.ortg).toBeCloseTo(111.11, 1);
    expect(a.drtg).toBe(100);
    expect(a.pace).toBe(72);
    expect(a.efg).toBeCloseTo(34 / 65, 6);
    expect(a.orbPct).toBeCloseTo(10 / 34, 6);
  });
});
