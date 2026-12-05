import { describe, expect, it } from 'vitest';
import { balanceVenues, generateLeague } from '../src';

function venues(lg: { teams: { id: string }[]; schedule: { round: number; homeId: string; awayId: string; playoff: boolean }[] }) {
  let worst = 0;
  const homes: number[] = [];
  for (const t of lg.teams) {
    const gs = lg.schedule.filter((g) => !g.playoff && (g.homeId === t.id || g.awayId === t.id)).sort((a, b) => a.round - b.round);
    let run = 0;
    let prev = '';
    for (const g of gs) {
      const v = g.homeId === t.id ? 'h' : 'a';
      run = v === prev ? run + 1 : 1;
      prev = v;
      worst = Math.max(worst, run);
    }
    homes.push(gs.filter((g) => g.homeId === t.id).length);
  }
  return { worst, minHome: Math.min(...homes), maxHome: Math.max(...homes) };
}

describe('schedule', () => {
  it('spreads home and away games evenly', () => {
    for (const seed of [1, 7, 42]) {
      const lg = generateLeague({ seed } as never);
      const v = venues(lg);
      expect(v.worst).toBeLessThanOrEqual(3);
      expect(v.minHome).toBe(15);
      expect(v.maxHome).toBe(15);
      // Every pair plays once at each club.
      const seen = new Set(lg.schedule.map((g) => `${g.homeId}>${g.awayId}`));
      expect(seen.size).toBe(lg.schedule.length);
    }
  });

  it('fixes a lopsided season in progress without touching played games', () => {
    const lg = generateLeague({ seed: 3 } as never);
    const me = lg.teams[0]!.id;
    for (const g of lg.schedule) if (g.awayId === me) [g.homeId, g.awayId] = [g.awayId, g.homeId];
    const played = lg.schedule.filter((g) => g.round < 3);
    for (const g of played) g.result = {} as never;
    const before = played.map((g) => `${g.homeId}>${g.awayId}`);
    balanceVenues(lg.schedule);
    expect(played.map((g) => `${g.homeId}>${g.awayId}`)).toEqual(before);
    const mine = lg.schedule.filter((g) => g.homeId === me || g.awayId === me);
    expect(mine.filter((g) => g.homeId === me).length).toBe(15);
  });
});
