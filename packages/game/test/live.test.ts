import { describe, expect, it } from 'vitest';
import { GameWorld } from '../src/world';
import { LIVE_STEP_MS } from '../src/live';

const brand = (name: string) => ({ name, abbrev: name.slice(0, 3).toUpperCase(), color: '#1D4ED8' });

function world(seed: number) {
  const g = GameWorld.create(seed, 2);
  const free = g.freeClubs();
  expect(g.join('ana', free[0]!.id, brand('Vilkai')).ok).toBe(true);
  return { g, teamId: free[0]!.id };
}

describe('live game days', () => {
  it('plays people’s games in real time and records exactly what was watched', () => {
    const { g, teamId } = world(41);
    const t0 = 1_800_000_000_000;
    let now = t0;
    g.clock = () => now;
    expect(g.startLive(t0)).toBe(true);
    const c = g.session(teamId);

    // Nothing played at the start, a few possessions later the game moves.
    const first = c.liveGame()!;
    expect(first.steps).toBe(0);
    expect(first.report.events!.length).toBe(0);
    expect(c.overview().live?.gameId).toBe(first.report.gameId);
    now = t0 + 30 * LIVE_STEP_MS;
    const mid = c.liveGame()!;
    expect(mid.steps).toBe(30);
    expect(mid.report.events!.length).toBeGreaterThan(30);
    expect(mid.bench?.players.length).toBeGreaterThanOrEqual(8);
    expect(mid.onCourt[0].length).toBe(5);

    // An order from the manager: take the bench and sub a tired starter.
    const side = mid.bench!.side;
    const out = mid.onCourt[side][0]!;
    const inn = mid.bench!.players.find((p) => !p.onCourt)!.id;
    expect(g.liveCommand(teamId, first.report.gameId, { type: 'control', control: 'manual' }, now).ok).toBe(true);
    expect(g.liveCommand(teamId, first.report.gameId, { type: 'sub', outId: out, inId: inn }, now).ok).toBe(true);
    expect(g.liveCommand(teamId, first.report.gameId, { type: 'sub', outId: 'nobody', inId: inn }, now).ok).toBe(false);
    expect(g.liveCommand('someone-else', first.report.gameId, { type: 'timeout' }, now).ok).toBe(false);
    now += 6 * LIVE_STEP_MS;
    const after = c.liveGame()!;
    expect(after.bench!.control).toBe('manual');
    expect(after.onCourt[side]).toContain(inn);

    // Not over yet; then the game day runs with the live result.
    expect(g.liveOver(now)).toBe(false);
    now = g.liveEndsAt()! + 1;
    expect(g.liveOver(now)).toBe(true);
    const end = c.liveGame()!;
    expect(end.finished).toBe(true);
    const r = g.playDay();
    expect(r.played).toBe(true);
    expect(g.save.live).toBeUndefined();
    expect(c.liveGame()).toBeNull();
    const rep = c.gameReport(end.report.gameId)!;
    expect(rep.score).toEqual(end.report.score);
    expect(rep.events!.length).toBe(end.report.events!.length);
  });

  it('a day without people’s games is not live', () => {
    const g = GameWorld.create(5, 2);
    expect(g.startLive(Date.now())).toBe(false);
  });

  it('survives a save round trip mid-game', () => {
    const { g, teamId } = world(43);
    const t0 = 1_800_000_000_000;
    g.startLive(t0);
    g.clock = () => t0 + 50 * LIVE_STEP_MS;
    const a = g.session(teamId).liveGame()!;
    const g2 = new GameWorld(JSON.parse(JSON.stringify(g.save)));
    g2.clock = () => t0 + 50 * LIVE_STEP_MS;
    const b = g2.session(teamId).liveGame()!;
    expect(b.report.score).toEqual(a.report.score);
    expect(b.report.events!.length).toBe(a.report.events!.length);
  });
});
