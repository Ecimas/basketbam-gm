import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { SignJWT } from 'jose';
import type { Overview } from '@basketbam/game';
import { GameServer } from '../src/game-server';
import { MemoryStore, SqlStore, type Store } from '../src/store';
import { createHttpServer } from '../src/http';
import { Accounts } from '../src/accounts';
import { makeVerifier } from '../src/auth';
import { nextGameTime, parseTimes, previousGameTime } from '../src/schedule';

const opts = { worldId: 'test', seed: 7, tiers: 2, inactiveDays: 14 };
const brand = (name: string) => ({ name, abbrev: name.slice(0, 3), color: '#C2410C' });

async function pgStore(): Promise<{ store: Store; db: PGlite }> {
  const db = new PGlite();
  for (const f of ['20261205150000_game_server.sql', '20261205160000_accounts.sql']) {
    await db.exec(readFileSync(new URL(`../../../supabase/migrations/${f}`, import.meta.url), 'utf8'));
  }
  return { store: new SqlStore(db), db };
}

describe('game server', () => {
  it('lets two people join one world, act, play days and survive a restart', async () => {
    const { store, db } = await pgStore();
    const s = await GameServer.start(store, opts);
    expect(await s.call('ana', 'hasSave', [])).toBe(false);
    const free = (await s.call('ana', 'starterClubs', [])) as { id: string }[];
    expect(free.length).toBe(32);

    expect(await s.call('ana', 'startGame', [free[0]!.id, brand('Vilkai')])).toEqual({ ok: true });
    // The same club can't be taken twice, and names are unique.
    expect(await s.call('ben', 'startGame', [free[0]!.id, brand('Ereliai')])).toEqual({ ok: false, reason: 'clubTaken' });
    expect(await s.call('ben', 'startGame', [free[1]!.id, brand('vilkai')])).toEqual({ ok: false, reason: 'nameTaken' });
    expect(await s.call('ben', 'startGame', [free[1]!.id, brand('Ereliai')])).toEqual({ ok: true });
    expect(((await s.call('ana', 'starterClubs', [])) as unknown[]).length).toBe(30);
    expect(s.info().managers).toBe(2);

    const ov = (await s.call('ana', 'overview', [])) as Overview;
    expect(ov.team.name).toBe('Vilkai');
    const benOv = (await s.call('ben', 'overview', [])) as Overview;
    expect(benOv.team.name).toBe('Ereliai');

    // People cannot start game days themselves online.
    await expect(s.call('ana', 'playDay', [])).rejects.toThrow('scheduled');
    // Unknown and private methods are refused.
    await expect(s.call('ana', 'constructor', [])).rejects.toThrow('unknownMethod');

    // An offer, then two game days.
    const m = (await s.call('ana', 'market', [{ scope: 'freeAgents', position: 'any', maxAge: 40, maxFee: null, sort: 'ovr' }])) as { rows: { id: string; salaryDemand: number }[] };
    let offered = false;
    for (const r of m.rows.slice(0, 5)) {
      const res = (await s.call('ana', 'submitOffer', [r.id, 0, Math.round(r.salaryDemand * 1.2), 2])) as { ok: boolean };
      if (res.ok) {
        offered = true;
        break;
      }
    }
    await s.call('ben', 'setTactics', [{ pace: 'fast', bogus: 1 }]);
    await s.playDay();
    await s.playDay();
    const after = (await s.call('ana', 'overview', [])) as Overview;
    expect(after.day).toBe(2);
    expect(after.lastResults.length).toBe(2);
    if (offered) expect(after.news.some((n) => n.kind === 'offerAccepted' || n.kind === 'offerRejected')).toBe(true);

    // A later action that is only in the journal (no snapshot yet).
    await s.call('ana', 'autoLineup', []);
    await s.call('ben', 'resetGame', []);
    expect(await s.call('ben', 'hasSave', [])).toBe(false);
    const rows = await db.query<{ user_id: string }>('select user_id from public.managers');
    expect(rows.rows.map((r) => r.user_id)).toEqual(['ana']);

    // Restart from the database: snapshot + journal give the same world.
    const s2 = await GameServer.start(store, opts);
    expect(JSON.stringify(s2.world.save)).toBe(JSON.stringify(s.world.save));
    expect(await s2.call('ana', 'hasSave', [])).toBe(true);
    expect(await s2.call('ben', 'hasSave', [])).toBe(false);
  }, 120_000);

  it('frees the club of an inactive manager on a game day', async () => {
    let now = Date.UTC(2026, 11, 1);
    const s = await GameServer.start(new MemoryStore(), { ...opts, now: () => now });
    const free = (await s.call('ana', 'starterClubs', [])) as { id: string }[];
    await s.call('ana', 'startGame', [free[0]!.id, brand('Vilkai')]);
    now += 10 * 86_400_000;
    await s.playDay();
    expect(await s.call('ana', 'hasSave', [])).toBe(true);
    now += 15 * 86_400_000;
    await s.playDay();
    expect(await s.call('ana', 'hasSave', [])).toBe(false);
  }, 60_000);
});

describe('serverless (many short-lived instances)', () => {
  it('keeps two cached instances in step through the journal', async () => {
    const { store } = await pgStore();
    const a = await GameServer.start(store, opts);
    const b = await GameServer.start(store, opts);
    const free = (await a.call('ana', 'starterClubs', [])) as { id: string }[];
    await a.call('ana', 'startGame', [free[0]!.id, brand('Vilkai')]);
    // b has not seen it yet; after catching up it has.
    expect(await b.catchUp()).toBe(true);
    expect(await b.call('ana', 'hasSave', [])).toBe(true);
    await b.call('ben', 'startGame', [free[1]!.id, brand('Ereliai')]);
    await b.playDay();
    expect(await a.catchUp()).toBe(true);
    expect(JSON.stringify(a.world.save)).toBe(JSON.stringify(b.world.save));
  }, 60_000);

  it('has name + password accounts with their own tokens', async () => {
    const { store, db } = await pgStore();
    void store;
    const secret = 's'.repeat(40);
    const acc = new Accounts((fn) => fn(db), secret);
    const up = await acc.signUp('Jonas', 'slaptas1');
    expect(up.ok).toBe(true);
    expect(await acc.signUp('jonas', 'kitas123')).toEqual({ ok: false, reason: 'nameTaken' });
    expect(await acc.signUp('a b', 'kitas123')).toEqual({ ok: false, reason: 'badName' });
    expect(await acc.signIn('JONAS', 'blogas')).toEqual({ ok: false, reason: 'wrongLogin' });
    const inn = await acc.signIn('jonas', 'slaptas1');
    expect(inn.ok).toBe(true);
    const verify = makeVerifier({ ownSecret: secret });
    const id = await verify(inn.ok ? inn.token : '');
    expect(id).toMatch(/^acc_/);
    expect(await verify(up.ok ? up.token : '')).toBe(id);
    expect(await makeVerifier({ ownSecret: 'x'.repeat(40) })(inn.ok ? inn.token : '')).toBeNull();
  });
});

describe('play now (testing)', () => {
  it('lets a person with a club play the next day when turned on', async () => {
    const s = await GameServer.start(new MemoryStore(), { ...opts, playNow: true });
    expect(s.info().playNow).toBe(true);
    await expect(s.call('ana', 'playDay', [])).rejects.toThrow('noClub');
    const free = (await s.call('ana', 'starterClubs', [])) as { id: string }[];
    await s.call('ana', 'startGame', [free[0]!.id, brand('Vilkai')]);
    const day = s.info().day;
    // The first press starts the day live, the second plays the rest at once.
    const started = (await s.call('ana', 'playDay', [])) as { played: boolean; live?: boolean };
    expect(started.live).toBe(true);
    expect(s.info().day).toBe(day);
    const r = (await s.call('ana', 'playDay', [])) as { played: boolean; news: unknown[] };
    expect(r.played).toBe(true);
    expect(Array.isArray(r.news)).toBe(true);
    expect(s.info().day).toBe(day + 1);
  });
});

describe('scheduled game days', () => {
  it('plays each due slot once, however often it is asked', async () => {
    let now = Date.UTC(2026, 11, 5, 9);
    const s = await GameServer.start(new MemoryStore(), { ...opts, now: () => now });
    // The world was made at 09:00; the 08:00 slot is before it and is not played.
    expect((await s.playDueDay(Date.UTC(2026, 11, 5, 8))).skipped).toBe(true);
    now = Date.UTC(2026, 11, 5, 10, 5);
    const slot = Date.UTC(2026, 11, 5, 10);
    const [a, b] = await Promise.all([s.playDueDay(slot), s.playDueDay(slot)]);
    expect([a.skipped, b.skipped].sort()).toEqual([false, true]);
    expect(s.world.save.day).toBe(1);
  }, 60_000);
});

describe('live game days', () => {
  it('starts people’s games live, takes orders, and plays the day when they are over', async () => {
    let now = Date.UTC(2026, 11, 5, 9);
    const store = new MemoryStore();
    const s = await GameServer.start(store, { ...opts, now: () => now });
    const free = (await s.call('ana', 'starterClubs', [])) as { id: string }[];
    await s.call('ana', 'startGame', [free[0]!.id, brand('Vilkai')]);
    now = Date.UTC(2026, 11, 5, 10, 0, 5);
    const slot = Date.UTC(2026, 11, 5, 10);
    const started = await s.playDueDay(slot);
    expect(started.live).toBe(true);
    expect(s.world.save.day).toBe(0);
    // Asking again does not start it twice.
    expect((await s.playDueDay(slot)).skipped).toBe(true);

    now += 40 * 8000;
    type Live = { report: { gameId: string; score: [number, number] }; steps: number; bench: { side: 0 | 1; players: { id: string; onCourt: boolean }[] } | null; onCourt: [string[], string[]] };
    const live = (await s.call('ana', 'liveGame', [])) as Live;
    expect(live.steps).toBe(40);
    const side = live.bench!.side;
    const inn = live.bench!.players.find((p) => !p.onCourt)!.id;
    expect(await s.call('ana', 'liveCommand', [live.report.gameId, { type: 'control', control: 'manual' }])).toEqual({ ok: true });
    expect(await s.call('ana', 'liveCommand', [live.report.gameId, { type: 'sub', outId: live.onCourt[side][1], inId: inn }])).toEqual({ ok: true });

    // A restart in the middle replays the same game with the same orders.
    now += 10 * 8000;
    const before = (await s.call('ana', 'liveGame', [])) as Live;
    const s2 = await GameServer.start(store, { ...opts, now: () => now });
    const after = (await s2.call('ana', 'liveGame', [])) as Live;
    expect(after.report.score).toEqual(before.report.score);
    expect(after.onCourt[side]).toContain(inn);

    // After the end, the next request runs the game day with the watched result.
    now = s2.world.liveEndsAt()! + 1000;
    const end = (await s2.call('ana', 'overview', [])) as Overview;
    expect(end.live).toBeNull();
    expect(s2.world.save.day).toBe(1);
    const rep = (await s2.call('ana', 'gameReport', [live.report.gameId])) as { score: [number, number] };
    const final = s2.world.save.reports![live.report.gameId]!;
    expect(rep.score).toEqual(final.score);
    // The evening slot starts the next live day.
    now = Date.UTC(2026, 11, 5, 18, 0, 5);
    expect((await s2.playDueDay(Date.UTC(2026, 11, 5, 18))).live).toBe(true);
  }, 60_000);
});

describe('http api', () => {
  it('needs a valid token and answers calls', async () => {
    const game = await GameServer.start(new MemoryStore(), opts);
    const server = createHttpServer({ game, verify: makeVerifier({ dev: true }), corsOrigins: ['https://game.example'], adminToken: 'secret' });
    await new Promise<void>((r) => server.listen(0, r));
    const port = (server.address() as { port: number }).port;
    const base = `http://127.0.0.1:${port}`;
    const call = (token: string | null, method: string, args: unknown[] = []) =>
      fetch(`${base}/api/call`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://game.example', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ method, args }),
      });
    try {
      expect((await call(null, 'hasSave')).status).toBe(401);
      expect((await call('garbage', 'hasSave')).status).toBe(401);
      const r = await call('dev:ana', 'hasSave');
      expect(r.status).toBe(200);
      expect(r.headers.get('access-control-allow-origin')).toBe('https://game.example');
      expect(await r.json()).toEqual({ result: false });
      expect((await call('dev:ana', 'overview')).status).toBe(409);
      expect((await call('dev:ana', 'playDay')).status).toBe(403);
      const info = await (await fetch(`${base}/api/info`)).json();
      expect(info.mode).toBe('online');
      expect((await fetch(`${base}/api/admin/play-day`, { method: 'POST' })).status).toBe(403);
      const day = await fetch(`${base}/api/admin/play-day`, { method: 'POST', headers: { 'X-Admin-Token': 'secret' } });
      expect((await day.json()).day).toBe(1);
    } finally {
      server.close();
    }
  }, 60_000);

  it('accepts Supabase HS256 tokens and rejects wrong ones', async () => {
    const secret = 'x'.repeat(40);
    const verify = makeVerifier({ jwtSecret: secret });
    const tok = (key: string, aud = 'authenticated') =>
      new SignJWT({ role: 'authenticated' }).setProtectedHeader({ alg: 'HS256' }).setSubject('user-1').setAudience(aud).setExpirationTime('1h').sign(new TextEncoder().encode(key));
    expect(await verify(await tok(secret))).toBe('user-1');
    expect(await verify(await tok('y'.repeat(40)))).toBeNull();
    expect(await verify(await tok(secret, 'anon'))).toBeNull();
    expect(await verify('dev:ana')).toBeNull();
  });
});

describe('schedule', () => {
  const times = parseTimes('12:00,20:00');
  it('finds the next game time in Vilnius time, across summer time', () => {
    // 5 Dec 2026, 15:00 UTC = 17:00 Vilnius (UTC+2) → 20:00 local = 18:00 UTC.
    expect(new Date(nextGameTime(Date.UTC(2026, 11, 5, 15), times, 'Europe/Vilnius')).toISOString()).toBe('2026-12-05T18:00:00.000Z');
    expect(new Date(previousGameTime(Date.UTC(2026, 11, 5, 15), times, 'Europe/Vilnius')).toISOString()).toBe('2026-12-05T10:00:00.000Z');
    // July (UTC+3): after 20:00 local → next day 12:00 local = 09:00 UTC.
    expect(new Date(nextGameTime(Date.UTC(2026, 6, 1, 18), times, 'Europe/Vilnius')).toISOString()).toBe('2026-07-02T09:00:00.000Z');
  });
});
