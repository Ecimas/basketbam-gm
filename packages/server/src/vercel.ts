/**
 * The game server as one Vercel function (free Hobby plan).
 *
 * Nothing stays running between requests, so every request:
 *   1. opens a transaction and takes a lock (one change at a time, across all instances),
 *   2. brings the cached world up to date from the journal (or loads it),
 *   3. runs the call, writes the journal, commits.
 * Game days are started by a ping to /api/admin/tick (Supabase pg_cron).
 *
 * Environment (Vercel project settings):
 *   SUPABASE_PROJECT_REF, SUPABASE_REGION (default eu-central-1), DB_USER (default basketbam_server), DB_PASSWORD
 *     → connects through Supabase's shared pooler (the right pooler cluster is found automatically),
 *   or DATABASE_URL instead of those.
 *   SUPABASE_URL, SUPABASE_KEY   sign-in with Supabase Auth (optional)
 *   AUTH_SECRET                  name + password accounts
 *   ADMIN_TOKEN, GAME_TIMES, GAME_TZ, WORLD_ID, WORLD_SEED, WORLD_TIERS, INACTIVE_DAYS as in main.ts
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import pg from 'pg';
import { Accounts } from './accounts.js';
import { makeVerifier } from './auth.js';
import { ApiError, GameServer, type GameServerOptions } from './game-server.js';
import { createHandler } from './http.js';
import { nextGameTime, parseTimes, previousGameTime } from './schedule.js';
import { SqlStore, type Sql } from './store.js';

const env = process.env;
const log = (m: string) => console.log(m);
const times = parseTimes(env.GAME_TIMES ?? '12:00,20:00');
const tz = env.GAME_TZ ?? 'Europe/Vilnius';
/** Any fixed number: the lock that lets only one request change the world at a time. */
const WORLD_LOCK = 731_142;

let poolPromise: Promise<pg.Pool> | null = null;

async function tryPool(cfg: pg.PoolConfig): Promise<pg.Pool> {
  const pool = new pg.Pool({ max: 2, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 8_000, ...cfg });
  try {
    await pool.query('select 1');
    return pool;
  } catch (e) {
    await pool.end().catch(() => undefined);
    throw e;
  }
}

function getPool(): Promise<pg.Pool> {
  poolPromise ??= (async () => {
    const ssl = { rejectUnauthorized: false };
    if (env.DATABASE_URL) return tryPool({ connectionString: env.DATABASE_URL, ssl });
    const ref = env.SUPABASE_PROJECT_REF;
    const password = env.DB_PASSWORD;
    if (!ref || !password) throw new Error('set DATABASE_URL or SUPABASE_PROJECT_REF + DB_PASSWORD');
    const region = env.SUPABASE_REGION ?? 'eu-central-1';
    const user = `${env.DB_USER ?? 'basketbam_server'}.${ref}`;
    const errors: string[] = [];
    // The shared pooler has several clusters per region; the project lives on one of them.
    for (const host of [0, 1, 2, 3].map((n) => `aws-${n}-${region}.pooler.supabase.com`)) {
      try {
        const pool = await tryPool({ host, port: 5432, database: 'postgres', user, password, ssl });
        log(`database: connected through ${host}`);
        return pool;
      } catch (e) {
        errors.push(`${host}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    throw new Error(`no pooler host worked: ${errors.join(' | ')}`);
  })().catch((e) => {
    poolPromise = null;
    throw e;
  });
  return poolPromise;
}

async function inTransaction<T>(fn: (sql: Sql) => Promise<T>): Promise<T> {
  const client = await (await getPool()).connect();
  try {
    await client.query('begin');
    const r = await fn(client);
    await client.query('commit');
    return r;
  } catch (e) {
    await client.query('rollback').catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}

const opts: GameServerOptions = {
  worldId: env.WORLD_ID ?? 'main',
  seed: Number(env.WORLD_SEED ?? 20261205),
  tiers: Number(env.WORLD_TIERS ?? 3),
  inactiveDays: Number(env.INACTIVE_DAYS ?? 14),
  nextDayAt: () => nextGameTime(Date.now(), times, tz),
  playNow: env.PLAY_NOW === '1',
  liveStepMs: env.LIVE_STEP_MS ? Number(env.LIVE_STEP_MS) : undefined,
  log,
};

let cached: GameServer | null = null;

function withGame<T>(fn: (g: GameServer) => Promise<T>): Promise<T> {
  return inTransaction(async (sql) => {
    await sql.query('select pg_advisory_xact_lock($1)', [WORLD_LOCK]);
    const store = new SqlStore(sql);
    try {
      if (cached) {
        cached.useStore(store);
        if (!(await cached.catchUp())) cached = null;
      }
      cached ??= await GameServer.start(store, opts);
      return await fn(cached);
    } catch (e) {
      // After a failed change the cached world may not match the database any more.
      if (!(e instanceof ApiError)) cached = null;
      throw e;
    }
  });
}

const handler = createHandler({
  game: withGame,
  accounts: env.AUTH_SECRET ? new Accounts(inTransaction, env.AUTH_SECRET) : undefined,
  verify: makeVerifier({ supabaseUrl: env.SUPABASE_URL, supabaseKey: env.SUPABASE_KEY, ownSecret: env.AUTH_SECRET }),
  corsOrigins: (env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  adminToken: env.ADMIN_TOKEN,
  dueAt: () => previousGameTime(Date.now(), times, tz),
  log,
});

export default async function (req: IncomingMessage, res: ServerResponse): Promise<void> {
  // The route rewrite passes the original path as ?__path=… (see scripts/vercel-build.mjs).
  const url = new URL(req.url ?? '/', 'http://x');
  const p = url.searchParams.get('__path');
  if (p !== null) {
    url.searchParams.delete('__path');
    req.url = `/api/${p}${url.search}`;
  }
  return handler(req, res);
}
