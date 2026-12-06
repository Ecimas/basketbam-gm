import { describe, expect, it } from 'vitest';
import { GameService } from '../src/game/service';
import { memoryStorage } from '../src/game/storage';
import { COURT_H, COURT_W, buildScenes } from '../src/ui/replay';

describe('2D replay', () => {
  it('turns a played game into scenes that add up to the final score', async () => {
    const g = new GameService(memoryStorage());
    const clubs = g.starterClubs(7);
    await g.startGame(clubs[0]!.id, { name: 'Test Vilkai', abbrev: 'TST', color: '#1D4ED8' });
    const day = await g.playDay();
    const id = g.schedule().fixtures.find((f) => f.hasReport)!.gameId;
    const r = g.gameReport(id)!;
    expect(day.played).toBe(true);
    const scenes = buildScenes(r);
    expect(scenes.length).toBeGreaterThan(100);
    // Same game, same replay.
    expect(JSON.stringify(buildScenes(r))).toBe(JSON.stringify(scenes));
    expect(scenes.at(-1)!.score).toEqual(r.score);
    const pts: [number, number] = [0, 0];
    for (const s of scenes) {
      if (s.points) pts[s.side] += s.points;
      expect(s.onCourt[0].length).toBe(5);
      expect(s.onCourt[1].length).toBe(5);
      for (const p of Object.values(s.pos)) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThanOrEqual(COURT_W);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeLessThanOrEqual(COURT_H);
      }
    }
    expect(pts).toEqual(r.score);
    // Shot marks match field goals in the box score.
    const fga = r.box[0].reduce((a, b) => a + b.fga, 0) + r.box[1].reduce((a, b) => a + b.fga, 0);
    const marks = scenes.filter((s) => s.mark).length;
    expect(marks).toBeGreaterThan(fga * 0.85);
    expect(marks).toBeLessThanOrEqual(fga + 60);
  }, 60_000);
});
