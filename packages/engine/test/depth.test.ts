import { describe, expect, it } from 'vitest';
import { autoDepth, depthPlayers, depthProblem, generateLeague, playToSeasonEnd, takeOverTeam } from '../src/index.js';
import type { League, Team } from '../src/index.js';

function humanLeague(): { lg: League; t: Team } {
  const lg = generateLeague({ seed: 7 } as never);
  const t = lg.teams[0]!;
  takeOverTeam(lg, t.id, 'u', { name: 'X', abbrev: 'X', colors: ['#000', '#fff'] });
  return { lg, t };
}
const mpg = (lg: League, id: string) => {
  const s = lg.players[id]!.stats;
  return s.gp ? s.min / s.gp : 0;
};

describe('depth chart', () => {
  it("the coach's chart is valid: five different starters, at most 12 players", () => {
    const { lg, t } = humanLeague();
    const d = autoDepth(lg, t);
    expect(depthProblem(d)).toBeNull();
    expect(d.chart.every((l) => l.length >= 2)).toBe(true);
    expect(depthPlayers(d.chart).length).toBeLessThanOrEqual(12);
  });

  it('minutes targets are followed', () => {
    const { lg, t } = humanLeague();
    const d = autoDepth(lg, t);
    for (const l of d.chart) d.minutes[l[0]!] = 22;
    for (const l of d.chart) if (l[1] && d.minutes[l[1]] === undefined) d.minutes[l[1]] = 18;
    t.depth = d;
    playToSeasonEnd(lg);
    for (const l of d.chart) {
      const p = lg.players[l[0]!]!;
      if (p.stats.gp < 20) continue; // long injury
      expect(Math.abs(mpg(lg, p.id) - 22)).toBeLessThan(4);
    }
  }, 60_000);

  it('a player with 0 minutes only plays in an emergency', () => {
    const { lg, t } = humanLeague();
    const d = autoDepth(lg, t);
    const zero = d.chart[2]![1]!;
    d.minutes[zero] = 0;
    t.depth = d;
    playToSeasonEnd(lg);
    expect(mpg(lg, zero)).toBeLessThan(4);
  }, 60_000);
});
