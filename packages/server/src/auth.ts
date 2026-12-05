import { createRemoteJWKSet, decodeJwt, decodeProtectedHeader, jwtVerify, type JWTPayload } from 'jose';
import { TOKEN_ISSUER } from './accounts.js';

export interface AuthConfig {
  /** e.g. https://abcd.supabase.co — tokens signed with the project's signing keys (JWKS). */
  supabaseUrl?: string;
  /** Legacy HS256 JWT secret of the Supabase project (only if the project still uses it). */
  jwtSecret?: string;
  /** Local development only: accept "dev:<name>" as a token. Never turn on in production. */
  dev?: boolean;
  /** Secret the game server signs its own account tokens with (see accounts.ts). */
  ownSecret?: string;
  /** Supabase publishable key: lets the server ask Supabase about a token it can't check itself. */
  supabaseKey?: string;
}

export type Verify = (token: string) => Promise<string | null>;

/** Returns a function that turns a bearer token into a user id (or null if invalid). */
export function makeVerifier(cfg: AuthConfig): Verify {
  const base = cfg.supabaseUrl?.replace(/\/+$/, '');
  const jwks = base ? createRemoteJWKSet(new URL(`${base}/auth/v1/.well-known/jwks.json`)) : null;
  const secret = cfg.jwtSecret ? new TextEncoder().encode(cfg.jwtSecret) : null;
  const opts = { audience: 'authenticated', ...(base ? { issuer: `${base}/auth/v1` } : {}) };
  const own = cfg.ownSecret ? new TextEncoder().encode(cfg.ownSecret) : null;
  // Answers from Supabase's /user endpoint, kept for a few minutes.
  const remembered = new Map<string, { sub: string; until: number }>();

  /** Projects on the legacy shared secret: ask Supabase whether the token is good. */
  const askSupabase = async (token: string): Promise<string | null> => {
    if (!base || !cfg.supabaseKey) return null;
    const hit = remembered.get(token);
    if (hit && hit.until > Date.now()) return hit.sub;
    const r = await fetch(`${base}/auth/v1/user`, { headers: { apikey: cfg.supabaseKey, Authorization: `Bearer ${token}` } });
    if (!r.ok) return null;
    const u = (await r.json()) as { id?: string };
    if (!u.id) return null;
    if (remembered.size > 5000) remembered.clear();
    remembered.set(token, { sub: u.id, until: Date.now() + 5 * 60_000 });
    return u.id;
  };

  return async (token) => {
    if (!token) return null;
    if (cfg.dev && token.startsWith('dev:')) {
      const name = token.slice(4).trim().toLowerCase();
      return /^[a-z0-9_-]{2,32}$/.test(name) ? `dev:${name}` : null;
    }
    try {
      const alg = decodeProtectedHeader(token).alg;
      let payload: JWTPayload;
      if (alg === 'HS256' && decodeJwt(token).iss === TOKEN_ISSUER) {
        if (!own) return null;
        payload = (await jwtVerify(token, own, { issuer: TOKEN_ISSUER, audience: TOKEN_ISSUER })).payload;
      } else if (alg === 'HS256') {
        if (!secret) return askSupabase(token);
        payload = (await jwtVerify(token, secret, opts)).payload;
      } else {
        if (!jwks) return null;
        payload = (await jwtVerify(token, jwks, opts)).payload;
      }
      return typeof payload.sub === 'string' && payload.sub ? payload.sub : null;
    } catch {
      return null;
    }
  };
}
