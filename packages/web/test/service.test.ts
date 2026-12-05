import { describe, expect, it } from 'vitest';
import { GameService } from '../src/game/service';
import { memoryStorage } from '../src/game/storage';

describe('local game service', () => {
  it('starts a game, plays days, makes offers and survives a season change', async () => {
    const storage = memoryStorage();
    const g = new GameService(storage);
    expect(await g.hasSave()).toBe(false);
    const clubs = g.starterClubs(42);
    expect(clubs.length).toBe(64);
    const res = await g.startGame(clubs[0]!.id, { name: 'Kalnava Vilkai', abbrev: 'KAL', color: '#1D4ED8' });
    expect(res.ok).toBe(true);

    const ov = g.overview();
    expect(ov.team.name).toBe('Kalnava Vilkai');
    expect(ov.nextGame).not.toBeNull();
    expect(g.roster().rotation.length).toBeGreaterThanOrEqual(13);

    const m = g.market({ scope: 'all', position: 'any', maxAge: 40, maxFee: null, sort: 'price' });
    expect(m.rows.length).toBeGreaterThan(0);
    const target = m.rows.find((r) => (r.askingFee ?? 0) > 0)!;
    const q = g.offerQuote(target.id)!;
    const offer = await g.submitOffer(target.id, q.askingFee!, Math.round(q.salaryDemand * 1.3), q.preferredYears);
    // Either queued or blocked by a real budget rule.
    if (offer.ok) expect(g.market({ scope: 'all', position: 'any', maxAge: 40, maxFee: null, sort: 'price' }).myOffers.length).toBe(1);

    const day = await g.playDay();
    expect(day.played).toBe(true);
    expect(day.myGame).not.toBeNull();
    if (offer.ok) expect(day.news.some((n) => n.kind === 'offerAccepted' || n.kind === 'offerRejected')).toBe(true);

    // A new service instance reloads the same game from storage.
    const g2 = new GameService(storage);
    expect(await g2.hasSave()).toBe(true);
    expect(g2.overview().day).toBe(1);

    let ended = false;
    for (let i = 0; i < 80 && !ended; i++) ended = (await g2.playDay()).seasonEnded;
    expect(ended).toBe(true);
    const after = g2.overview();
    expect(after.season).toBe(2);
    expect(after.phase).toBe('regular');
    expect(g2.standings().rows.length).toBe(16);
  }, 120_000);
});
