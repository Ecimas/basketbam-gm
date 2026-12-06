import { describe, expect, it } from 'vitest';
import { GameWorld } from '../src';

const brand = (name: string) => ({ name, abbrev: name.slice(0, 3), color: '#1D4ED8' });

describe('locker room', () => {
  it('mood moves, events come with choices, AI clubs have none', () => {
    const g = GameWorld.create(9, 2);
    const [a] = g.freeClubs();
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    const c = g.session(a!.id);
    let l = c.locker();
    expect(l.players.length).toBeGreaterThan(5);
    expect(l.mood).toBeGreaterThan(0);
    let answered = 0;
    for (let i = 0; i < 30; i++) {
      g.playDay();
      l = c.locker();
      if (l.event) {
        expect(c.overview().locker?.event?.id).toBe(l.event.id);
        expect(c.lockerChoice(l.event.id, 'nonsense').ok).toBe(false);
        c.myTeam.finances.cash = Math.max(c.myTeam.finances.cash, 100_000);
        expect(c.lockerChoice(l.event.id, l.event.choices[0]!).ok).toBe(true);
        expect(c.locker().event).toBeNull();
        answered++;
      }
    }
    expect(answered).toBeGreaterThan(0);
    expect(c.locker().log.length).toBe(Math.min(10, answered));
    expect(c.locker().moodLog.length).toBeGreaterThan(5);
    // Only people's clubs have a locker room.
    const others = c.myLeague.teams.filter((t) => t.id !== a!.id);
    expect(others.every((t) => !t.locker)).toBe(true);
    expect(g.leave('ana').ok).toBe(true);
    expect(c.myLeague.teams.find((t) => t.id === a!.id)!.locker).toBeUndefined();
  }, 60_000);
});
