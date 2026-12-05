import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { ApiError, type GameServer } from './game-server.js';
import type { Verify } from './auth.js';
import type { Accounts } from './accounts.js';

export interface HttpOptions {
  /** The running world (long-lived server), or a function that lends it for one request (serverless). */
  game: GameServer | (<T>(fn: (g: GameServer) => Promise<T>) => Promise<T>);
  /** Name + password accounts (optional). */
  accounts?: Accounts;
  verify: Verify;
  /** Allowed browser origins ("*" for any). */
  corsOrigins: string[];
  /** Secret for admin calls (e.g. play a game day now). Empty = admin API off. */
  adminToken?: string;
  /** Plays a game day if one is due (for an outside scheduler that wakes a sleeping server). */
  /** Latest scheduled game-day time; enables POST /api/admin/tick. */
  dueAt?: () => number;
  log?: (msg: string) => void;
}

const MAX_BODY = 64 * 1024;
/** Calls per person per minute. Plenty for a person tapping around, stops scripts hammering the server. */
const RATE_PER_MIN = 240;

/**
 * Tiny JSON API:
 *   GET  /health                 → "ok"
 *   GET  /api/info               → ServerInfo (public)
 *   POST /api/call  {method, args} with "Authorization: Bearer <token>" → {result}
 *   POST /api/admin/play-day     with "X-Admin-Token" → plays a game day now
 *   POST /api/admin/tick         → plays a game day only if one is due (wake-up ping, no token)
 *   POST /api/auth/sign-up | /api/auth/sign-in  {name, password} → {ok, token, name}
 */
export function createHttpServer(o: HttpOptions): Server {
  return createServer(createHandler(o));
}

export function createHandler(o: HttpOptions): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const withGame = <T>(fn: (g: GameServer) => Promise<T>): Promise<T> => (typeof o.game === 'function' ? o.game(fn) : fn(o.game));
  const hits = new Map<string, { n: number; reset: number }>();
  const log = o.log ?? (() => undefined);

  const limited = (key: string, max = RATE_PER_MIN): boolean => {
    const now = Date.now();
    const h = hits.get(key);
    if (!h || h.reset < now) {
      hits.set(key, { n: 1, reset: now + 60_000 });
      if (hits.size > 10_000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
      return false;
    }
    h.n += 1;
    return h.n > max;
  };

  return async (req, res) => {
    cors(req, res, o.corsOrigins);
    if (req.method === 'OPTIONS') return send(res, 204);
    const url = new URL(req.url ?? '/', 'http://x');
    try {
      if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, 'ok');
      if (req.method === 'GET' && url.pathname === '/api/info') return json(res, 200, await withGame(async (g) => g.info()));

      if (req.method === 'POST' && (url.pathname === '/api/auth/sign-up' || url.pathname === '/api/auth/sign-in')) {
        if (!o.accounts) return json(res, 404, { error: 'notFound' });
        const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0]!.trim();
        if (limited(`auth:${ip}`, 20)) return json(res, 429, { error: 'tooManyRequests' });
        const body = (await readJson(req)) as { name?: unknown; password?: unknown };
        const r = url.pathname.endsWith('sign-up') ? await o.accounts.signUp(body?.name, body?.password) : await o.accounts.signIn(body?.name, body?.password);
        return json(res, 200, r);
      }

      if (req.method === 'POST' && url.pathname === '/api/call') {
        const token = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
        const userId = await o.verify(token);
        if (!userId) return json(res, 401, { error: 'unauthorized' });
        if (limited(userId)) return json(res, 429, { error: 'tooManyRequests' });
        const body = (await readJson(req)) as { method?: unknown; args?: unknown };
        if (typeof body?.method !== 'string') return json(res, 400, { error: 'badRequest' });
        const method = body.method;
        const result = await withGame((g) => g.call(userId, method, Array.isArray(body.args) ? body.args : []));
        return json(res, 200, { result: result ?? null });
      }

      if (req.method === 'POST' && url.pathname === '/api/admin/play-day') {
        if (!o.adminToken || req.headers['x-admin-token'] !== o.adminToken) return json(res, 403, { error: 'forbidden' });
        return json(res, 200, await withGame((g) => g.playDay()));
      }
      if (req.method === 'POST' && url.pathname === '/api/admin/tick') {
        // No token needed: it only plays a day that is already due by the schedule,
        // so anyone calling it can at most make an on-time game day happen.
        const dueAt = o.dueAt;
        if (!dueAt) return json(res, 404, { error: 'notFound' });
        return json(res, 200, await withGame((g) => g.playDueDay(dueAt())));
      }
      return json(res, 404, { error: 'notFound' });
    } catch (err) {
      if (err instanceof ApiError) return json(res, err.status, { error: err.code });
      if (err instanceof SyntaxError) return json(res, 400, { error: 'badJson' });
      if (err instanceof Error && err.message === 'bodyTooLarge') return json(res, 413, { error: 'bodyTooLarge' });
      log(`error on ${req.method} ${url.pathname}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
      return json(res, 500, { error: 'serverError' });
    }
  };
}

function cors(req: IncomingMessage, res: ServerResponse, allowed: string[]): void {
  const origin = req.headers.origin;
  if (!origin) return;
  if (allowed.includes('*') || allowed.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Max-Age', '600');
  }
}

function send(res: ServerResponse, status: number, body?: string): void {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(body);
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('bodyTooLarge'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}
