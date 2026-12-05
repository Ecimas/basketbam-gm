/**
 * Online mode: sign-in (Supabase Auth) and calls to the game server.
 *
 * Configured at build time:
 *   VITE_API_URL            game server, e.g. https://basketbam-server.example.com
 *   VITE_SUPABASE_URL       https://<ref>.supabase.co
 *   VITE_SUPABASE_KEY       the project's publishable (anon) key
 *   VITE_AUTH_DEV=1         local testing against a server with AUTH_DEV=1 (name only, no password)
 * Without VITE_API_URL the game runs offline in the browser as before.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { GameApi } from './client';

const env = import.meta.env as Record<string, string | undefined>;
// A bare host (as Render's blueprint passes it) gets https:// in front.
const rawApi = env.VITE_API_URL?.trim().replace(/\/+$/, '') ?? '';
export const API_URL = rawApi && !/^https?:\/\//.test(rawApi) ? `https://${rawApi}` : rawApi;
export const ONLINE = API_URL !== '';
const DEV_AUTH = env.VITE_AUTH_DEV === '1';

export interface Account {
  /** Shown in the UI (email or dev name). */
  label: string;
  token: () => Promise<string | null>;
}

export type SignResult = { ok: true; needsConfirm?: boolean } | { ok: false; message: string };

export interface Auth {
  dev: boolean;
  current(): Promise<Account | null>;
  signIn(email: string, password: string): Promise<SignResult>;
  signUp(email: string, password: string): Promise<SignResult>;
  signOut(): Promise<void>;
  onChange(fn: () => void): () => void;
}

const DEV_KEY = 'devUser';

function devAuth(): Auth {
  const listeners = new Set<() => void>();
  const fire = () => listeners.forEach((f) => f());
  return {
    dev: true,
    async current() {
      const name = localStorage.getItem(DEV_KEY);
      return name ? { label: name, token: async () => `dev:${name}` } : null;
    },
    async signIn(name) {
      const n = name.trim().toLowerCase();
      if (!/^[a-z0-9_-]{2,32}$/.test(n)) return { ok: false, message: 'a-z, 0-9, 2–32' };
      localStorage.setItem(DEV_KEY, n);
      fire();
      return { ok: true };
    },
    async signUp(name, pw) {
      return this.signIn(name, pw);
    },
    async signOut() {
      localStorage.removeItem(DEV_KEY);
      fire();
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

function supabaseAuth(sb: SupabaseClient): Auth {
  return {
    dev: false,
    async current() {
      const { data } = await sb.auth.getSession();
      const s = data.session;
      if (!s) return null;
      return {
        label: s.user.email ?? s.user.id,
        // getSession refreshes the token when it is about to expire.
        token: async () => (await sb.auth.getSession()).data.session?.access_token ?? null,
      };
    },
    async signIn(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
      return error ? { ok: false, message: error.message } : { ok: true };
    },
    async signUp(email, password) {
      const { data, error } = await sb.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: location.origin + location.pathname } });
      if (error) return { ok: false, message: error.message };
      return { ok: true, needsConfirm: !data.session };
    },
    async signOut() {
      await sb.auth.signOut();
    },
    onChange(fn) {
      const { data } = sb.auth.onAuthStateChange(() => fn());
      return () => data.subscription.unsubscribe();
    },
  };
}

let auth: Auth | null = null;
export function getAuth(): Auth {
  if (auth) return auth;
  if (DEV_AUTH) auth = devAuth();
  else {
    const url = env.VITE_SUPABASE_URL;
    const key = env.VITE_SUPABASE_KEY;
    if (!url || !key) throw new Error('VITE_SUPABASE_URL and VITE_SUPABASE_KEY are needed for online mode');
    auth = supabaseAuth(createClient(url, key));
  }
  return auth;
}

export class ServerError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(code);
  }
}

/** The same methods as the local game, sent to the server as JSON. */
export function createRemoteApi(account: Account, onUnauthorized: () => void): GameApi {
  return new Proxy({} as GameApi, {
    get(_t, method) {
      if (typeof method !== 'string' || method === 'then') return undefined;
      return async (...args: unknown[]) => {
        const token = await account.token();
        let res: Response;
        try {
          res = await fetch(`${API_URL}/api/call`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}` },
            body: JSON.stringify({ method, args }),
          });
        } catch {
          throw new ServerError('network', 0);
        }
        const body = (await res.json().catch(() => ({}))) as { result?: unknown; error?: string };
        if (res.status === 401) onUnauthorized();
        if (!res.ok) throw new ServerError(body.error ?? 'serverError', res.status);
        return body.result;
      };
    },
  });
}
