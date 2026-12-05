import { gunzipSync, gzipSync } from 'node:zlib';
import type { WorldSave } from '@basketbam/game';

/** One change to a world, as written to the journal. */
export interface JournalEntry {
  id: number;
  at: number;
  userId: string | null;
  method: string;
  args: unknown[];
}

export interface LoadedWorld {
  save: WorldSave;
  lastActionId: number;
  lastDayAt: number | null;
}

/**
 * Where the server keeps worlds. The world itself lives in memory while the
 * server runs; the store holds snapshots plus a journal of every action since
 * the last snapshot, so nothing a person did is lost if the process stops.
 */
export interface Store {
  createWorld(id: string, seed: number, save: WorldSave): Promise<void>;
  /** Latest snapshot plus the journal written after it. */
  loadWorld(id: string): Promise<{ world: LoadedWorld; journal: JournalEntry[] } | null>;
  append(worldId: string, e: Omit<JournalEntry, 'id'>): Promise<number>;
  /**
   * Journal written after `afterId`, plus the oldest action id still covered by
   * a kept snapshot (older journal is deleted) and the last game-day time.
   */
  since(worldId: string, afterId: number): Promise<{ journal: JournalEntry[]; minCovered: number; lastDayAt: number | null } | null>;
  snapshot(worldId: string, save: WorldSave, lastActionId: number): Promise<void>;
  setLastDayAt(worldId: string, at: number): Promise<void>;
  syncManagers(worldId: string, rows: { userId: string; teamId: string; clubName: string; lastActive: number }[]): Promise<void>;
  close(): Promise<void>;
}

/** Keeps everything in memory (tests and quick local runs). */
export class MemoryStore implements Store {
  private worlds = new Map<string, { snap: Buffer; lastActionId: number; lastDayAt: number | null; journal: JournalEntry[] }>();
  private nextId = 1;
  managers: { userId: string; teamId: string; clubName: string }[] = [];

  async createWorld(id: string, _seed: number, save: WorldSave): Promise<void> {
    this.worlds.set(id, { snap: pack(save), lastActionId: 0, lastDayAt: null, journal: [] });
  }
  async loadWorld(id: string) {
    const w = this.worlds.get(id);
    if (!w) return null;
    return {
      world: { save: unpack(w.snap), lastActionId: w.lastActionId, lastDayAt: w.lastDayAt },
      journal: w.journal.filter((e) => e.id > w.lastActionId).map((e) => structuredClone(e)),
    };
  }
  async append(worldId: string, e: Omit<JournalEntry, 'id'>): Promise<number> {
    const w = this.worlds.get(worldId);
    if (!w) throw new Error('no world');
    const id = this.nextId++;
    w.journal.push({ ...structuredClone(e), id });
    return id;
  }
  async since(worldId: string, afterId: number) {
    const w = this.worlds.get(worldId);
    if (!w) return null;
    return { journal: w.journal.filter((e) => e.id > afterId).map((e) => structuredClone(e)), minCovered: 0, lastDayAt: w.lastDayAt };
  }
  async snapshot(worldId: string, save: WorldSave, lastActionId: number): Promise<void> {
    const w = this.worlds.get(worldId);
    if (!w) throw new Error('no world');
    w.snap = pack(save);
    w.lastActionId = lastActionId;
  }
  async setLastDayAt(worldId: string, at: number): Promise<void> {
    const w = this.worlds.get(worldId);
    if (w) w.lastDayAt = at;
  }
  async syncManagers(_worldId: string, rows: { userId: string; teamId: string; clubName: string }[]): Promise<void> {
    this.managers = rows.map((r) => ({ userId: r.userId, teamId: r.teamId, clubName: r.clubName }));
  }
  async close(): Promise<void> {}
}

/** The bit of a Postgres client the store needs (node-postgres Pool and PGlite both fit). */
export interface Sql {
  query<R = Record<string, unknown>>(text: string, params?: unknown[]): Promise<{ rows: R[] }>;
}

const KEEP_SNAPSHOTS = 6;

/** Postgres (Supabase in production). Tables come from supabase/migrations. */
export class SqlStore implements Store {
  constructor(
    private readonly sql: Sql,
    private readonly onClose: () => Promise<void> = async () => {},
  ) {}

  async createWorld(id: string, seed: number, save: WorldSave): Promise<void> {
    await this.sql.query('insert into public.worlds (id, seed) values ($1, $2)', [id, seed]);
    await this.snapshot(id, save, 0);
  }

  async loadWorld(id: string) {
    const w = await this.sql.query<{ last_day_at: Date | string | null }>('select last_day_at from public.worlds where id = $1', [id]);
    if (w.rows.length === 0) return null;
    const s = await this.sql.query<{ last_action_id: string | number; data: Uint8Array }>(
      'select last_action_id, data from public.world_snapshots where world_id = $1 order by id desc limit 1',
      [id],
    );
    const snap = s.rows[0];
    if (!snap) return null;
    const lastActionId = Number(snap.last_action_id);
    const j = await this.sql.query<{ id: string | number; at: Date | string; user_id: string | null; method: string; args: unknown }>(
      'select id, at, user_id, method, args from public.world_actions where world_id = $1 and id > $2 order by id',
      [id, lastActionId],
    );
    const lastDay = w.rows[0]?.last_day_at;
    return {
      world: { save: unpack(Buffer.from(snap.data)), lastActionId, lastDayAt: lastDay ? new Date(lastDay).getTime() : null },
      journal: j.rows.map(journalRow),
    };
  }

  async append(worldId: string, e: Omit<JournalEntry, 'id'>): Promise<number> {
    const r = await this.sql.query<{ id: string | number }>(
      'insert into public.world_actions (world_id, at, user_id, method, args) values ($1, $2, $3, $4, $5::jsonb) returning id',
      [worldId, new Date(e.at).toISOString(), e.userId, e.method, JSON.stringify(e.args)],
    );
    return Number(r.rows[0]!.id);
  }

  async since(worldId: string, afterId: number) {
    const w = await this.sql.query<{ last_day_at: Date | string | null; min_covered: string | number | null }>(
      `select w.last_day_at, (select min(last_action_id) from public.world_snapshots s where s.world_id = w.id) as min_covered
         from public.worlds w where w.id = $1`,
      [worldId],
    );
    const row = w.rows[0];
    if (!row) return null;
    const j = await this.sql.query<{ id: string | number; at: Date | string; user_id: string | null; method: string; args: unknown }>(
      'select id, at, user_id, method, args from public.world_actions where world_id = $1 and id > $2 order by id',
      [worldId, afterId],
    );
    return {
      journal: j.rows.map(journalRow),
      minCovered: Number(row.min_covered ?? 0),
      lastDayAt: row.last_day_at ? new Date(row.last_day_at).getTime() : null,
    };
  }

  async snapshot(worldId: string, save: WorldSave, lastActionId: number): Promise<void> {
    await this.sql.query('insert into public.world_snapshots (world_id, day, season, last_action_id, data) values ($1, $2, $3, $4, $5)', [
      worldId,
      save.day,
      save.world.season,
      lastActionId,
      pack(save),
    ]);
    // Old snapshots and the journal they cover are no longer needed.
    await this.sql.query(
      `delete from public.world_snapshots where world_id = $1 and id not in
         (select id from public.world_snapshots where world_id = $1 order by id desc limit ${KEEP_SNAPSHOTS})`,
      [worldId],
    );
    await this.sql.query(
      `delete from public.world_actions where world_id = $1 and id <=
         coalesce((select min(last_action_id) from public.world_snapshots where world_id = $1), 0)`,
      [worldId],
    );
  }

  async setLastDayAt(worldId: string, at: number): Promise<void> {
    await this.sql.query('update public.worlds set last_day_at = $2 where id = $1', [worldId, new Date(at).toISOString()]);
  }

  async syncManagers(worldId: string, rows: { userId: string; teamId: string; clubName: string; lastActive: number }[]): Promise<void> {
    await this.sql.query('delete from public.managers where world_id = $1', [worldId]);
    for (const r of rows) {
      await this.sql.query(
        'insert into public.managers (user_id, world_id, team_id, club_name, last_active_at) values ($1, $2, $3, $4, $5)',
        [r.userId, worldId, r.teamId, r.clubName, new Date(r.lastActive).toISOString()],
      );
    }
  }

  async close(): Promise<void> {
    await this.onClose();
  }
}

function journalRow(r: { id: string | number; at: Date | string; user_id: string | null; method: string; args: unknown }): JournalEntry {
  return {
    id: Number(r.id),
    at: new Date(r.at).getTime(),
    userId: r.user_id,
    method: r.method,
    args: (typeof r.args === 'string' ? JSON.parse(r.args) : r.args) as unknown[],
  };
}

export function pack(save: WorldSave): Buffer {
  return gzipSync(JSON.stringify(save), { level: 6 });
}

export function unpack(buf: Buffer): WorldSave {
  const s = JSON.parse(gunzipSync(buf).toString('utf8')) as WorldSave;
  if (s.v !== 2) throw new Error(`unknown save version ${String((s as { v?: unknown }).v)}`);
  return s;
}
