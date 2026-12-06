import { describe, expect, it } from 'vitest';
import { GameWorld } from '../src';

const brand = (name: string) => ({ name, abbrev: name.slice(0, 3), color: '#1D4ED8' });

describe('negotiations history', () => {
  it('keeps every offer with the answer, the reasons and a suggested next offer', () => {
    const g = GameWorld.create(21, 2);
    const [a] = g.freeClubs();
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    const c = g.session(a!.id);
    expect(c.negotiations().items).toEqual([]);

    const room = c.offerQuote(c.market({ scope: 'freeAgents', position: 'any', maxAge: 40, maxFee: null, sort: 'ovr' }).rows[0]!.id)!.wageRoom;
    const all = g.world.divisions
      .flatMap((d) => Object.values(d.league.players).map((p) => ({ p, lg: d.league })))
      .filter(({ p, lg }) => p.status === 'roster' && p.teamId !== a!.id && lg.teams.find((t) => t.id === p.teamId)?.controller === 'ai')
      .map(({ p }) => c.offerQuote(p.id)!)
      .filter((q) => q.askingFee !== null && q.askingFee > 20_000 && q.salaryDemand < room / 2)
      .map((q) => ({ id: q.player.id, askingFee: q.askingFee, salaryDemand: q.salaryDemand, humanOwned: q.humanOwned }));
    // A fee far below the asking price: the club says no and names its price.
    const cheap = all.find((r) => r.askingFee !== null && r.askingFee > 20_000 && !r.humanOwned)!;
    expect(c.submitOffer(cheap.id, 10_000, cheap.salaryDemand, 2)).toEqual({ ok: true });
    // A free agent offered a tiny wage: he says no because of the money.
    const fa = g.world.divisions
      .flatMap((d) => Object.values(d.league.players))
      .filter((p) => p.status === 'freeAgent')
      .map((p) => c.offerQuote(p.id)!)
      .map((q) => ({ id: q.player.id, salaryDemand: q.salaryDemand }))
      .find((q) => q.salaryDemand > 45_000 && q.salaryDemand < room * 0.7)!;
    expect(c.submitOffer(fa.id, 0, 30_000, 2).ok).toBe(true);
    // An offer that is taken back.
    const other = all.find((r) => r.id !== cheap.id && r.askingFee !== null && !r.humanOwned)!;
    expect(c.submitOffer(other.id, other.askingFee!, other.salaryDemand, 2)).toEqual({ ok: true });
    const pendingId = c.negotiations().items.find((n) => n.playerId === other.id)!.attempts[0]!.id;
    expect(c.negotiations().items.find((n) => n.playerId === other.id)!.pending).toBe(true);
    c.cancelOffer(pendingId);

    g.playDay();
    const items = c.negotiations().items;
    expect(items.length).toBe(3);

    const club = items.find((n) => n.playerId === cheap.id)!;
    expect(club.attempts[0]!.status).toBe('rejected');
    expect(club.attempts[0]!.reason).toBe('feeTooLow');
    expect(club.attempts[0]!.askingFee).toBeGreaterThan(10_000);
    expect(club.club?.askingFee).toBeGreaterThan(10_000);
    expect(club.next?.kind).toBe('transfer');
    expect(club.next!.fee).toBe(club.club!.askingFee);

    const free = items.find((n) => n.playerId === fa.id)!;
    expect(free.attempts[0]!.status).toBe('rejected');
    expect(free.attempts[0]!.why).toContain('salary');
    expect(free.wishes!.salaryHi).toBeGreaterThan(free.wishes!.salaryLo);
    expect(free.next!.salary).toBeGreaterThan(30_000);

    expect(items.find((n) => n.playerId === other.id)!.attempts[0]!.status).toBe('withdrawn');

    // A new offer for the same player is added on top of the old one.
    expect(c.submitOffer(fa.id, 0, free.next!.salary, free.next!.years)).toEqual({ ok: true });
    const again = c.negotiations().items.find((n) => n.playerId === fa.id)!;
    expect(again.attempts.length).toBe(2);
    expect(again.attempts[0]!.status).toBe('pending');
  }, 60_000);

  it('records contract extensions with the answer', () => {
    const g = GameWorld.create(22, 2);
    const [a] = g.freeClubs();
    g.join('ana', a!.id, brand('Vilkai'));
    const c = g.session(a!.id);
    const p = c.roster().rotation[0]!;
    c.extend(p.id, 30_000, 5);
    const n = c.negotiations().items[0]!;
    expect(n.own).toBe(true);
    expect(n.attempts[0]!.kind).toBe('extension');
    expect(['accepted', 'rejected']).toContain(n.attempts[0]!.status);
    if (n.attempts[0]!.status === 'rejected') expect(n.attempts[0]!.why.length).toBeGreaterThan(0);
    if (n.attempts[0]!.status === 'rejected') expect(n.next?.kind).toBe('extension');
    else expect(n.next).toBeNull();
  });
});
