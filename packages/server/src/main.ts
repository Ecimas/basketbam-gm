/**
 * Starts the Basketbam GM game server.
 *
 * Environment:
 *   DATABASE_URL         Postgres connection string (Supabase: Project settings → Database).
 *                        Without it the world lives in memory only (for local tries).
 *   SUPABASE_URL         https://<ref>.supabase.co — used to check sign-in tokens.
 *   SUPABASE_JWT_SECRET  only for projects still on the legacy HS256 JWT secret.
 *   AUTH_DEV=1           local development: accept "dev:<name>" tokens. Never in production.
 *   PORT                 default 8787
 *   CORS_ORIGINS         comma list of allowed web origins, default "*"
 *   WORLD_ID             default "main";  WORLD_SEED, WORLD_TIERS for a new world
 *   GAME_TIMES           local game-day times, default "12:00,20:00"
 *   GAME_TZ              default "Europe/Vilnius"
 *   INACTIVE_DAYS        default 14
 *   ADMIN_TOKEN          enables POST /api/admin/play-day and /api/admin/tick
 *   DATABASE_SSL=0       turn off TLS to the database (local Postgres only)
 */
import pg from 'pg';
import { makeVerifier } from './auth.js';
import { GameServer } from './game-server.js';
import { createHttpServer } from './http.js';
import { nextGameTime, parseTimes, previousGameTime } from './schedule.js';
import { MemoryStore, SqlStore, type Store } from './store.js';

const env = process.env;
const log = (m: string) => console.log(`${new Date().toISOString()} ${m}`);

const times = parseTimes(env.GAME_TIMES ?? '12:00,20:00');
const tz = env.GAME_TZ ?? 'Europe/Vilnius';
const SNAPSHOT_EVERY_MS = 5 * 60_000;

async function main(): Promise<void> {
  let store: Store;
  if (env.DATABASE_URL) {
    const pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 4, ssl: env.DATABASE_SSL === '0' ? false : { rejectUnauthorized: false } });
    store = new SqlStore(pool, () => pool.end());
    log('using Postgres');
  } else {
    store = new MemoryStore();
    log('WARNING: no DATABASE_URL, the world is kept in memory only');
  }
  if (env.AUTH_DEV === '1') log('WARNING: AUTH_DEV=1, anyone can sign in as anyone (local development only)');

  let nextAt = nextGameTime(Date.now(), times, tz);
  const game = await GameServer.start(store, {
    worldId: env.WORLD_ID ?? 'main',
    seed: Number(env.WORLD_SEED ?? Math.floor(Math.random() * 1e9)),
    tiers: Number(env.WORLD_TIERS ?? 3),
    inactiveDays: Number(env.INACTIVE_DAYS ?? 14),
    nextDayAt: () => nextAt,
    playNow: env.PLAY_NOW === '1',
    liveStepMs: env.LIVE_STEP_MS ? Number(env.LIVE_STEP_MS) : undefined,
    log,
  });

  // Plays the latest scheduled game day if it has not been played yet. Used by the
  // timer, on start (the server was down or asleep at 20:00) and by outside pings.
  const tick = () => game.playDueDay(previousGameTime(Date.now(), times, tz));
  const first = await tick();
  if (!first.skipped) log('played a game day that was missed while the server was offline');

  const schedule = () => {
    nextAt = nextGameTime(Date.now(), times, tz);
    log(`next game day at ${new Date(nextAt).toISOString()}`);
    // setTimeout can't wait longer than ~24.8 days; game days are hours apart.
    setTimeout(async () => {
      try {
        await tick();
      } catch (e) {
        log(`game day failed: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
      }
      schedule();
    }, Math.max(1000, nextAt - Date.now()));
  };
  schedule();
  setInterval(() => game.flush().catch((e) => log(`snapshot failed: ${String(e)}`)), SNAPSHOT_EVERY_MS);

  const server = createHttpServer({
    game,
    verify: makeVerifier({ supabaseUrl: env.SUPABASE_URL, jwtSecret: env.SUPABASE_JWT_SECRET, dev: env.AUTH_DEV === '1' }),
    // Bare hosts (as Render's blueprint passes them) mean https://host.
    corsOrigins: (env.CORS_ORIGINS ?? '*')
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean)
      .map((s) => (s === '*' || /^https?:\/\//.test(s) ? s : `https://${s}`)),
    adminToken: env.ADMIN_TOKEN,
    dueAt: () => previousGameTime(Date.now(), times, tz),
    log,
  });
  const port = Number(env.PORT ?? 8787);
  server.listen(port, () => log(`listening on :${port}`));

  const stop = async () => {
    log('shutting down, saving the world');
    server.close();
    await game.flush();
    await store.close();
    process.exit(0);
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
