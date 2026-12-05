import { createRemoteJWKSet, decodeProtectedHeader, jwtVerify, type JWTPayload } from 'jose';

export interface AuthConfig {
  /** e.g. https://abcd.supabase.co — tokens signed with the project's signing keys (JWKS). */
  supabaseUrl?: string;
  /** Legacy HS256 JWT secret of the Supabase project (only if the project still uses it). */
  jwtSecret?: string;
  /** Local development only: accept "dev:<name>" as a token. Never turn on in production. */
  dev?: boolean;
}

export type Verify = (token: string) => Promise<string | null>;

/** Returns a function that turns a bearer token into a user id (or null if invalid). */
export function makeVerifier(cfg: AuthConfig): Verify {
  const base = cfg.supabaseUrl?.replace(/\/+$/, '');
  const jwks = base ? createRemoteJWKSet(new URL(`${base}/auth/v1/.well-known/jwks.json`)) : null;
  const secret = cfg.jwtSecret ? new TextEncoder().encode(cfg.jwtSecret) : null;
  const opts = { audience: 'authenticated', ...(base ? { issuer: `${base}/auth/v1` } : {}) };

  return async (token) => {
    if (!token) return null;
    if (cfg.dev && token.startsWith('dev:')) {
      const name = token.slice(4).trim().toLowerCase();
      return /^[a-z0-9_-]{2,32}$/.test(name) ? `dev:${name}` : null;
    }
    try {
      const alg = decodeProtectedHeader(token).alg;
      let payload: JWTPayload;
      if (alg === 'HS256') {
        if (!secret) return null;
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
