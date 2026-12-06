import { describe, expect, it } from 'vitest';
import { GameWorld } from '../src';

const brand = (name: string) => ({ name, abbrev: name.slice(0, 3), color: '#1D4ED8' });

describe('contracts ending page', () => {
  it('reports every ending contract and collapses them into one home item', () => {
    const g = GameWorld.create(31, 2);
    const [a] = g.freeClubs();
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    const c = g.session(a!.id);
    const total = c.overview().totalRounds;
    for (let i = 0; i < Math.ceil(total / 2) + 1; i++) g.playDay();

    const r = c.contracts();
    expect(r.ending.length).toBeGreaterThan(0);
    for (const x of r.ending) {
      expect(x.player.yearsLeft).toBeLessThanOrEqual(1);
      expect(x.coach.notes.length).toBeGreaterThan(0);
      expect(x.scout.notes.length).toBeGreaterThan(0);
      expect(['extend', 'sell', 'letGo']).toContain(x.advice);
      expect(x.sale.hi).toBeGreaterThanOrEqual(x.sale.lo);
    }
    const items = c.overview().decisions.filter((d) => d.kind === 'contracts' || d.kind === 'expiring');
    expect(items.length).toBe(1);
    expect(items[0]!.count).toBe(r.ending.length);

    // Deciding (let go, or listing for sale) takes him off the home item.
    const [first, second] = r.ending;
    expect(c.setLetGo(first!.player.id, true)).toEqual({ ok: true });
    expect(c.contracts().ending.find((x) => x.player.id === first!.player.id)!.lettingGo).toBe(true);
    if (second && !second.onLoan) c.toggleListed(second.player.id);
    const left = r.ending.length - (second && !second.onLoan ? 2 : 1);
    const d = c.overview().decisions.find((x) => x.kind === 'contracts');
    expect(d?.count ?? 0).toBe(left);
    expect(c.setLetGo(first!.player.id, false)).toEqual({ ok: true });
  });
});
