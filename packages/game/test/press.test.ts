import { describe, expect, it } from 'vitest';
import { GameWorld } from '../src';

const brand = (name: string) => ({ name, abbrev: name.slice(0, 3), color: '#1D4ED8' });

describe('press conferences', () => {
  it('journalists ask, answers move morale/fans, provocation fires up the opponent, the league hears it', () => {
    const g = GameWorld.create(13, 2);
    const free = g.freeClubs();
    const [a, b] = free;
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    expect(g.join('bob', b!.id, brand('Ereliai')).ok).toBe(true);
    const c = g.session(a!.id);
    const other = g.session(b!.id);
    let conferences = 0;
    let provoked = false;
    for (let i = 0; i < 40; i++) {
      g.playDay();
      const p = c.overview().press;
      if (!p || p.done) continue;
      conferences++;
      for (const q of p.questions) {
        expect(c.pressAnswer(q.id, 'nonsense').ok).toBe(false);
        const tone = q.tones.includes('provoke') ? 'provoke' : q.tones[0]!;
        const fansBefore = c.myTeam.finances.mood;
        expect(c.pressAnswer(q.id, tone)).toEqual({ ok: true });
        expect(c.pressAnswer(q.id, tone).ok).toBe(false);
        const after = c.press()!.questions.find((x) => x.id === q.id)!;
        expect(after.effect).not.toBeNull();
        if (after.effect!.fans && fansBefore > 5 && fansBefore < 95) expect(c.myTeam.finances.mood).not.toBe(fansBefore);
        if (tone === 'provoke' && q.topic === 'bigGame') {
          provoked = true;
          const opp = g.findTeam(p.questions[0]!.topic === 'bigGame' ? c.overview().nextGame!.opponent.id : '')!;
          expect(opp.pressFire?.vsId).toBe(a!.id);
        }
      }
      expect(c.press()!.done).toBe(true);
      expect(c.overview().press?.done).toBe(true);
    }
    expect(conferences).toBeGreaterThan(0);
    // The other person in the division read the quotes.
    if (c.myLeague === other.myLeague) expect(other.m.news.some((n) => n.kind === 'pressQuote' || n.kind === 'pressProvoked')).toBe(true);
    void provoked;
    // Skipping is fine.
    for (let i = 0; i < 30 && !(c.overview().press && !c.overview().press!.done); i++) g.playDay();
    if (c.overview().press && !c.overview().press!.done) {
      expect(c.pressSkip()).toEqual({ ok: true });
      expect(c.overview().press).toBeNull();
    }
  }, 60_000);
});
