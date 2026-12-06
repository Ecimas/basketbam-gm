import { describe, expect, it } from 'vitest';
import { fameOf, legendLevel } from '@basketbam/engine';
import { GameWorld } from '../src';

const brand = (name: string) => ({ name, abbrev: name.slice(0, 3), color: '#1D4ED8' });

describe('hall of fame', () => {
  it('keeps records, careers and the trophy shelf; legends can be honoured', () => {
    const g = GameWorld.create(5, 2);
    const [a] = g.freeClubs();
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    const c = g.session(a!.id);
    g.playDay();
    let f = c.fame();
    expect(f.clubRecords.find((r) => r.key === 'gamePts')!.value).toBeGreaterThan(0);
    expect(f.leagueRecords.find((r) => r.key === 'gamePts')!.value).toBeGreaterThanOrEqual(f.clubRecords.find((r) => r.key === 'gamePts')!.value);
    expect(f.future.length).toBeGreaterThan(0);
    // Every player wears a number, no two the same.
    const nums = c.myLeague.teams.map((t) => Object.values(c.myLeague.players).filter((p) => p.teamId === t.id && p.status === 'roster').map((p) => p.number));
    for (const list of nums) {
      expect(list.every((n) => n !== undefined)).toBe(true);
      expect(new Set(list).size).toBe(list.length);
    }

    let guard = 0;
    while (!g.playDay().seasonEnded && guard++ < 200) {
      /* play the season out */
    }
    // Somebody in the world won the title; careers were written down.
    const shelves = g.world.divisions.flatMap((d) => d.league.teams.map((t) => fameOf(t)));
    expect(shelves.filter((s) => s.trophies.some((t) => t.kind === 'title')).length).toBe(g.world.divisions.length);
    expect(shelves.filter((s) => s.trophies.some((t) => t.kind === 'promoted')).length).toBeGreaterThan(0);
    f = c.fame();
    expect(c.fame().careerRecords.length).toBeGreaterThan(0);
    expect(f.legends.length).toBe(0);
    expect(c.legendNight().ok).toBe(false);

    // Make one former player a great legend who has retired.
    const team = c.myTeam;
    const fame = fameOf(team);
    const [id, al] = Object.entries(fame.alumni).find(([pid]) => g.findPlayer(pid))!;
    Object.assign(al, { seasons: 9, trophies: 3, awards: 1, gp: 270, pir: 270 * 14, number: 77 });
    expect(legendLevel(al)).toBe(2);
    const found = g.findPlayer(id)!;
    expect(c.retireJersey(id)).toEqual({ ok: false, reason: 'stillPlaying' });
    found.p.status = 'retired';
    found.p.teamId = null;
    delete found.lg.players[id];
    f = c.fame();
    const l = f.legends.find((x) => x.playerId === id)!;
    expect(l.canRetireJersey).toBe(true);
    expect(l.canHire).toBe(true);
    const mood = team.finances.mood;
    expect(c.retireJersey(id)).toEqual({ ok: true });
    expect(team.finances.mood).toBeGreaterThan(mood);
    expect(c.fame().jerseys.map((j) => j.number)).toEqual([77]);
    expect(c.legendNight()).toEqual({ ok: true });
    expect(c.legendNight().ok).toBe(false);
    team.finances.cash = 10_000_000;
    const staffBefore = (team.staff ?? []).length;
    expect(c.hireLegend(id)).toEqual({ ok: true });
    const hired = c.myStaffMembers().find((s) => s.formerPlayerId === id);
    expect(hired).toBeDefined();
    expect((team.staff ?? []).length).toBeLessThanOrEqual(staffBefore + 1);
    expect(c.hireLegend(id).ok).toBe(false);
    // Nobody wears 77 any more.
    g.playDay();
    expect(Object.values(c.myLeague.players).some((p) => p.teamId === team.id && p.number === 77)).toBe(false);
  }, 60_000);
});
