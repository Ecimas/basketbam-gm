/**
 * Simple game accounts: a name and a password, no email needed.
 * Handy for testing with friends; Supabase Auth (email) still works alongside.
 * Passwords are stored as scrypt hashes; the server signs its own tokens.
 */
import { randomBytes, randomUUID, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { SignJWT } from 'jose';
import type { Sql } from './store.js';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export const TOKEN_ISSUER = 'basketbam';

export type AuthResult = { ok: true; token: string; name: string } | { ok: false; reason: string };

export class Accounts {
  private readonly key: Uint8Array;

  constructor(
    private readonly run: <T>(fn: (sql: Sql) => Promise<T>) => Promise<T>,
    secret: string,
  ) {
    if (secret.length < 32) throw new Error('AUTH_SECRET must be at least 32 characters');
    this.key = new TextEncoder().encode(secret);
  }

  async signUp(name: unknown, password: unknown): Promise<AuthResult> {
    const n = cleanName(name);
    if (!n) return { ok: false, reason: 'badName' };
    if (typeof password !== 'string' || password.length < 6 || password.length > 200) return { ok: false, reason: 'badPassword' };
    const salt = randomBytes(16);
    const hash = await scrypt(password, salt, 32);
    const id = `acc_${randomUUID()}`;
    const inserted = await this.run((sql) =>
      sql.query<{ user_id: string }>(
        `insert into public.accounts (user_id, name_key, name, pass_hash) values ($1, $2, $3, $4)
           on conflict (name_key) do nothing returning user_id`,
        [id, n.toLowerCase(), n, `scrypt:${salt.toString('base64')}:${hash.toString('base64')}`],
      ),
    );
    if (inserted.rows.length === 0) return { ok: false, reason: 'nameTaken' };
    return { ok: true, token: await this.token(id, n), name: n };
  }

  async signIn(name: unknown, password: unknown): Promise<AuthResult> {
    const n = cleanName(name);
    if (!n || typeof password !== 'string') return { ok: false, reason: 'wrongLogin' };
    const r = await this.run((sql) =>
      sql.query<{ user_id: string; name: string; pass_hash: string }>('select user_id, name, pass_hash from public.accounts where name_key = $1', [n.toLowerCase()]),
    );
    const row = r.rows[0];
    if (!row) return { ok: false, reason: 'wrongLogin' };
    const [, saltB64, hashB64] = row.pass_hash.split(':');
    const want = Buffer.from(hashB64 ?? '', 'base64');
    const got = await scrypt(password, Buffer.from(saltB64 ?? '', 'base64'), want.length || 32);
    if (want.length === 0 || !timingSafeEqual(want, got)) return { ok: false, reason: 'wrongLogin' };
    return { ok: true, token: await this.token(row.user_id, row.name), name: row.name };
  }

  private token(userId: string, name: string): Promise<string> {
    return new SignJWT({ name })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(TOKEN_ISSUER)
      .setAudience(TOKEN_ISSUER)
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime('90d')
      .sign(this.key);
  }
}

/** 3–20 letters (any language), digits, _ . - */
export function cleanName(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const n = name.trim();
  return /^[\p{L}\p{N}_.-]{3,20}$/u.test(n) ? n : null;
}
