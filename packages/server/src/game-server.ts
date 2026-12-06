/**
 * The online game: one shared world in memory, many people.
 *
 * Every call runs through one queue, so two people never change the world at
 * the same time. Every change is written to the journal before the answer goes
 * back; snapshots are taken after each game day and every few minutes.
 */
import type { MatchCommand } from '@basketbam/engine';
import { ACTION_METHODS, GameWorld, QUERY_METHODS, teamName, type ActionResult, type ServerInfo, type Branding } from '@basketbam/game';
import type { JournalEntry, Store } from './store.js';

export interface GameServerOptions {
  worldId: string;
  /** Seed for a brand-new world (only used the first time). */
  seed: number;
  tiers: number;
  /** Clubs whose manager did nothing for this many days go back to the AI. */
  inactiveDays: number;
  /** When the next game day will run (shown to players). */
  nextDayAt?: () => number | null;
  /** Testing: any person with a club may play the next game day right away. */
  playNow?: boolean;
  /** Real time per live possession in ms (default 8000: a game lasts ~20 minutes). */
  liveStepMs?: number;
  now?: () => number;
  log?: (msg: string) => void;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

const QUERIES = new Set<string>(QUERY_METHODS);
const ACTIONS = new Set<string>(ACTION_METHODS);

export class GameServer {
  private g!: GameWorld;
  private lastActionId = 0;
  private lastDayAt: number | null = null;
  private dirty = false;
  /** Journal entries written since the last snapshot. */
  private sinceSnapshot = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly now: () => number;
  private readonly log: (msg: string) => void;

  private constructor(
    private store: Store,
    private readonly opts: GameServerOptions,
  ) {
    this.now = opts.now ?? Date.now;
    this.log = opts.log ?? (() => undefined);
  }

  /** Load the world (snapshot + journal replay), or create it the first time. */
  static async start(store: Store, opts: GameServerOptions): Promise<GameServer> {
    const s = new GameServer(store, opts);
    const loaded = await store.loadWorld(opts.worldId);
    if (!loaded) {
      s.g = GameWorld.create(opts.seed, opts.tiers);
      await store.createWorld(opts.worldId, opts.seed, s.g.save);
      // Game days count from now: a new world does not "catch up" days from before it existed.
      s.lastDayAt = s.now();
      await store.setLastDayAt(opts.worldId, s.lastDayAt);
      s.log(`created world ${opts.worldId} (seed ${opts.seed}, ${opts.tiers} tiers)`);
    } else {
      s.g = new GameWorld(loaded.world.save);
      s.lastActionId = loaded.world.lastActionId;
      s.lastDayAt = loaded.world.lastDayAt;
      for (const e of loaded.journal) {
        try {
          s.apply(e);
        } catch (err) {
          s.log(`replay of action ${e.id} (${e.method}) failed: ${err instanceof Error ? err.message : String(err)}`);
        }
        s.lastActionId = e.id;
        if (e.method === 'playDay' || e.method === 'startLive') s.lastDayAt = e.at;
      }
      s.dirty = loaded.journal.length > 0;
      s.sinceSnapshot = loaded.journal.length;
      s.log(`loaded world ${opts.worldId}: day ${s.g.save.day}, season ${s.g.world.season}, ${loaded.journal.length} actions replayed`);
    }
    s.g.clock = s.now;
    if (opts.liveStepMs) s.g.liveStepMs = opts.liveStepMs;
    return s;
  }

  /** Serverless: each request brings its own database connection (inside its transaction). */
  useStore(store: Store): void {
    this.store = store;
  }

  /**
   * Serverless: bring a cached world up to date with what other instances wrote.
   * Returns false when the cache is too old to catch up (load it again instead).
   */
  async catchUp(): Promise<boolean> {
    const r = await this.store.since(this.opts.worldId, this.lastActionId);
    if (r === null || this.lastActionId < r.minCovered) return false;
    for (const e of r.journal) {
      try {
        this.apply(e);
      } catch (err) {
        this.log(`replay of action ${e.id} (${e.method}) failed: ${err instanceof Error ? err.message : String(err)}`);
      }
      this.lastActionId = e.id;
      this.sinceSnapshot += 1;
    }
    this.lastDayAt = r.lastDayAt;
    return true;
  }

  get world(): GameWorld {
    return this.g;
  }

  get lastGameDayAt(): number | null {
    return this.lastDayAt;
  }

  private serial<T>(fn: () => Promise<T> | T): Promise<T> {
    const run = this.queue.then(fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Apply one journal entry to the world (used live and when replaying). */
  private apply(e: Omit<JournalEntry, 'id'>): unknown {
    const g = this.g;
    if (e.method === 'playDay') {
      g.releaseInactive(e.at, this.opts.inactiveDays);
      return g.playDay();
    }
    if (e.method === 'startLive') return g.startLive(e.at);
    if (!e.userId) throw new Error(`journal entry ${e.method} without user`);
    if (e.method === 'join') {
      const [teamId, branding] = e.args as [string, Branding];
      return g.join(e.userId, teamId, branding, e.at);
    }
    if (e.method === 'leave') return g.leave(e.userId);
    if (e.method === 'liveCommand') {
      const teamId = g.clubOf(e.userId);
      if (!teamId) return { ok: false, reason: 'noClub' };
      const [gameId, cmd] = e.args as [string, MatchCommand];
      return g.liveCommand(teamId, gameId, cmd, e.at);
    }
    if (e.method === 'touch') {
      const id = g.clubOf(e.userId);
      if (id) g.session(id).m.lastActive = e.at;
      return undefined;
    }
    if (!ACTIONS.has(e.method)) throw new Error(`unknown journal method ${e.method}`);
    const teamId = g.clubOf(e.userId);
    if (!teamId) return { ok: false, reason: 'noClub' };
    const session = g.session(teamId);
    session.m.lastActive = e.at;
    return (session as unknown as Record<string, (...a: unknown[]) => unknown>)[e.method]!(...e.args);
  }

  /** Run a change: write it to the journal, then apply it. */
  private async change(userId: string | null, method: string, args: unknown[]): Promise<unknown> {
    const entry = { at: this.now(), userId, method, args };
    const id = await this.store.append(this.opts.worldId, entry);
    this.lastActionId = id;
    this.dirty = true;
    this.sinceSnapshot += 1;
    const result = this.apply(entry);
    // Keep the journal short so a cold start replays little.
    if (this.sinceSnapshot >= 200) await this.snapshotNow();
    return result;
  }

  info(): ServerInfo {
    const next = this.opts.nextDayAt?.() ?? null;
    return { mode: 'online', day: this.g.save.day, season: this.g.world.season, nextDayAt: next ? new Date(next).toISOString() : null, managers: this.g.managerCount(), playNow: !!this.opts.playNow };
  }

  /**
   * One API call from a signed-in person. Method names and arguments match the
   * browser's GameService, so the same screens work online.
   */
  call(userId: string, method: string, args: unknown[]): Promise<unknown> {
    if (!Array.isArray(args)) throw new ApiError(400, 'badArgs');
    return this.serial(async () => {
      const g = this.g;
      // Live games that are over: run the game day now, so everyone sees the results.
      await this.finishLiveIfOver();
      switch (method) {
        case 'serverInfo':
          return this.info();
        case 'hasSave':
          return g.clubOf(userId) !== null;
        case 'starterClubs':
          return g.freeClubs();
        case 'startGame': {
          const [teamId, branding] = args as [unknown, unknown];
          if (typeof teamId !== 'string' || !isBranding(branding)) throw new ApiError(400, 'badArgs');
          if (g.clubOf(userId)) return { ok: false, reason: 'hasClub' } satisfies ActionResult;
          const res = (await this.change(userId, 'join', [teamId, { name: branding.name, abbrev: branding.abbrev, color: branding.color }])) as ActionResult;
          if (res.ok) await this.syncManagers();
          return res;
        }
        case 'resetGame': {
          if (!g.clubOf(userId)) return undefined;
          await this.change(userId, 'leave', []);
          await this.syncManagers();
          return undefined;
        }
        case 'playDay': {
          if (!this.opts.playNow) throw new ApiError(403, 'scheduled');
          const myTeam = g.clubOf(userId);
          if (!myTeam) throw new ApiError(409, 'noClub');
          // Testing: the first press starts the day live, a second one plays the rest at once.
          if (!g.liveDay && (await this.startDay())) return { played: false, seasonEnded: false, news: [], myGame: null, live: true };
          const r = await this.playDayNow();
          const report = r.reports[myTeam];
          return report ?? { played: r.played, seasonEnded: r.seasonEnded, news: [], myGame: null };
        }
        case 'liveCommand': {
          const [gameId, cmd] = args as [unknown, unknown];
          if (typeof gameId !== 'string' || !cmd || typeof cmd !== 'object') throw new ApiError(400, 'badArgs');
          if (!g.clubOf(userId)) throw new ApiError(409, 'noClub');
          if (!g.liveDay) return { ok: false, reason: 'noLiveGame' } satisfies ActionResult;
          return this.change(userId, 'liveCommand', [gameId, cmd]);
        }
      }
      const teamId = g.clubOf(userId);
      if (!teamId) throw new ApiError(409, 'noClub');
      const session = g.session(teamId);
      if (QUERIES.has(method)) {
        // Being active counts even without changes (written down at most every 6 hours).
        if (this.now() - session.m.lastActive > 6 * 3_600_000) await this.change(userId, 'touch', []);
        else session.m.lastActive = this.now();
        return (session as unknown as Record<string, (...a: unknown[]) => unknown>)[method]!(...args);
      }
      if (ACTIONS.has(method)) return this.change(userId, method, args);
      throw new ApiError(404, 'unknownMethod');
    });
  }

  /** Play the next game day for everyone (called by the scheduler or an admin). */
  playDay(): Promise<{ played: boolean; seasonEnded: boolean; day: number }> {
    return this.serial(async () => {
      const { reports: _r, ...rest } = await this.playDayNow();
      return rest;
    });
  }

  /**
   * Start a game day only if the scheduled time `dueAt` has passed since the last
   * one. Safe to call many times (scheduler timer, wake-up pings, restarts): a
   * slot is never played twice. People's games then run live; the day itself is
   * played when they are over (on the next request or ping after that).
   */
  playDueDay(dueAt: number): Promise<{ played: boolean; seasonEnded: boolean; day: number; skipped: boolean; live?: boolean }> {
    return this.serial(async () => {
      const finished = await this.finishLiveIfOver();
      if (this.g.liveDay) return { played: false, seasonEnded: false, day: this.g.save.day, skipped: true, live: true };
      if (this.lastDayAt !== null && this.lastDayAt >= dueAt) {
        if (finished) return { played: finished.played, seasonEnded: finished.seasonEnded, day: finished.day, skipped: false };
        return { played: false, seasonEnded: false, day: this.g.save.day, skipped: true };
      }
      if (await this.startDay()) return { played: false, seasonEnded: false, day: this.g.save.day, skipped: false, live: true };
      const { reports: _r, ...rest } = await this.playDayNow();
      return { ...rest, skipped: false };
    });
  }

  /** Start today's games live. False when no person's club plays (then the day runs at once). */
  private async startDay(): Promise<boolean> {
    const t0 = this.now();
    const live = (await this.change(null, 'startLive', [])) as boolean;
    if (!live) return false;
    this.lastDayAt = t0;
    await this.store.setLastDayAt(this.opts.worldId, t0);
    await this.snapshotNow();
    this.log(`game day ${this.g.save.day + 1}: ${this.g.liveDay?.games.length ?? 0} games live until ${new Date(this.g.liveEndsAt() ?? t0).toISOString()}`);
    return true;
  }

  /** All live games are over: run the game day with their results. */
  private async finishLiveIfOver(): Promise<{ played: boolean; seasonEnded: boolean; day: number } | null> {
    if (!this.g.liveOver(this.now())) return null;
    const { reports: _r, ...rest } = await this.playDayNow();
    return rest;
  }

  private async playDayNow(): Promise<{ played: boolean; seasonEnded: boolean; day: number; reports: ReturnType<GameWorld['playDay']>['reports'] }> {
    {
      const t0 = this.now();
      const before = this.g.managerCount();
      const r = (await this.change(null, 'playDay', [])) as ReturnType<GameWorld['playDay']>;
      this.lastDayAt = t0;
      await this.store.setLastDayAt(this.opts.worldId, t0);
      await this.snapshotNow();
      if (this.g.managerCount() !== before) await this.syncManagers();
      this.log(`game day ${this.g.save.day} played (season ${this.g.world.season}${r.seasonEnded ? ', season closed' : ''})`);
      return { played: r.played, seasonEnded: r.seasonEnded, day: this.g.save.day, reports: r.reports };
    }
  }

  /** Save a snapshot if anything changed since the last one. */
  flush(): Promise<void> {
    return this.serial(async () => {
      if (this.dirty) await this.snapshotNow();
    });
  }

  private async snapshotNow(): Promise<void> {
    await this.store.snapshot(this.opts.worldId, this.g.save, this.lastActionId);
    this.dirty = false;
    this.sinceSnapshot = 0;
  }

  private async syncManagers(): Promise<void> {
    const rows = Object.values(this.g.save.managers).map((m) => {
      const t = this.g.findTeam(m.teamId);
      return { userId: m.userId, teamId: m.teamId, clubName: t ? teamName(t) : '?', lastActive: m.lastActive };
    });
    await this.store.syncManagers(this.opts.worldId, rows);
  }
}

function isBranding(b: unknown): b is Branding {
  if (!b || typeof b !== 'object') return false;
  const x = b as Record<string, unknown>;
  return typeof x.name === 'string' && typeof x.abbrev === 'string' && typeof x.color === 'string' && x.name.length <= 60 && x.abbrev.length <= 10 && x.color.length <= 10;
}
