import { describe, expect, it } from 'vitest';
import { generateLeague, playRound, playToSeasonEnd, rosterOf, setCaptain, takeOverTeam } from '../src';

describe('captain, team of the round, awards, value change', () => {
  it('a game day picks a balanced best five, moves values and morale; the season gives awards', () => {
    const lg = generateLeague({ seed: 9 });
    const me = lg.teams[0]!;
    takeOverTeam(lg, me.id, 'u1', { name: 'Vilkai', abbrev: 'VIL', colors: ['#1D4ED8', '#fff'] });
    const cap = rosterOf(lg, me.id)[0]!;
    setCaptain(lg, me, cap.id);
    expect(me.captainId).toBe(cap.id);
    expect(cap.morale).toBeGreaterThan(50);

    playRound(lg);
    const rt = lg.roundTeams!.at(-1)!;
    expect(rt.players).toHaveLength(5);
    // Best first, and positions balanced when possible: 2 guards, 2 forwards, 1 centre.
    expect(rt.players.map((p) => p.pir)).toEqual([...rt.players.map((p) => p.pir)].sort((a, b) => b - a));
    expect(rt.players.filter((p) => p.position === 'C')).toHaveLength(1);
    for (const x of rt.players) {
      expect(lg.players[x.id]!.honours!.rounds).toBe(1);
      expect(lg.players[x.id]!.buzz).toBeGreaterThan(0);
    }
    // Values refresh every game day and remember the previous value.
    expect(Object.values(lg.players).some((p) => p.valuePrev !== undefined && p.valuePrev !== p.marketValue)).toBe(true);
    // Players who played have a morale; AI clubs picked a captain.
    expect(Object.values(lg.players).filter((p) => p.morale !== undefined).length).toBeGreaterThan(50);
    expect(lg.teams.filter((t) => t.controller === 'ai').every((t) => !!t.captainId)).toBe(true);

    const summary = playToSeasonEnd(lg);
    expect(summary.awards!.map((a) => a.kind).sort()).toEqual(['defender', 'mvp', 'young']);
    const mvp = summary.awards!.find((a) => a.kind === 'mvp')!;
    expect(lg.players[mvp.playerId]!.honours!.awards.some((a) => a.kind === 'mvp' && a.season === lg.season)).toBe(true);
    const young = summary.awards!.find((a) => a.kind === 'young')!;
    expect(lg.players[young.playerId]!.age).toBeLessThan(22);
  }, 60_000);
});
