/**
 * Live game days: the games of clubs run by people are played in real time.
 *
 * When a game day is due, the match inputs (squads, depth charts, plans) are
 * frozen and each game gets its own seed. From then on the state of a game at
 * any moment is a pure function of the clock and the orders the managers gave
 * (each tagged with the possession it applies before), so every server
 * instance and every replay of the journal sees the same game. When all games
 * are over, the normal game day runs and takes these results instead of
 * simulating the games again.
 */
import {
  createLiveMatch,
  finishMatch,
  hash01,
  matchInput,
  nextDayGames,
  onCourtIds,
  playerCondition,
  queueCommand,
  stepMatch,
  type LiveMatch,
  type MatchCommand,
  type MatchResult,
  type MatchTeamInput,
  type Player,
  type World,
} from '@basketbam/engine';

/** Real time per possession: a game of ~150 possessions lasts about 20 minutes. */
export const LIVE_STEP_MS = 8000;
/** Manual bench control lapses after this many possessions without an order (the coach takes over again). */
export const MANUAL_LAPSE_STEPS = 40;
/** At most this many orders per side and game (keeps the save small). */
export const MAX_ORDERS = 200;

export interface LiveOrder {
  /** Applies before this possession (0-based). */
  step: number;
  side: 0 | 1;
  cmd: MatchCommand;
}

export interface LiveGameSave {
  gameId: string;
  leagueId: string;
  homeId: string;
  awayId: string;
  playoff: boolean;
  round: number;
  seed: number;
  inputs: [MatchTeamInput, MatchTeamInput];
  orders: LiveOrder[];
}

export interface LiveDaySave {
  startedAt: number;
  stepMs: number;
  games: LiveGameSave[];
}

/** Freeze today's games of clubs run by people. Null when none of them plays today. */
export function planLiveDay(world: World, managed: Set<string>, at: number, day: number, stepMs = LIVE_STEP_MS): LiveDaySave | null {
  const games: LiveGameSave[] = [];
  for (const d of world.divisions) {
    const lg = d.league;
    for (const g of nextDayGames(lg)) {
      if (!managed.has(g.homeId) && !managed.has(g.awayId)) continue;
      const home = lg.teams.find((t) => t.id === g.homeId);
      const away = lg.teams.find((t) => t.id === g.awayId);
      if (!home || !away) continue;
      const h = matchInput(lg, home, away);
      const a = matchInput(lg, away, home);
      // A club that needs one-game trialists plays the normal way.
      if (h.extra || a.extra) continue;
      games.push({
        gameId: g.id,
        leagueId: lg.id,
        homeId: g.homeId,
        awayId: g.awayId,
        playoff: g.playoff,
        round: g.round,
        seed: Math.floor(hash01('live', g.id, day) * 0x7fffffff),
        inputs: [clone(h.input), clone(a.input)],
        orders: [],
      });
    }
  }
  return games.length ? { startedAt: at, stepMs, games } : null;
}

function clone<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

/** Possessions played by `now` (the first one ends one step after the start). */
export function stepsAt(day: LiveDaySave, now: number): number {
  return Math.max(0, Math.floor((now - day.startedAt) / day.stepMs));
}

/** Plays the game from the start for up to `limit` possessions, applying orders on the way. */
function run(g: LiveGameSave, limit: number, log: boolean): { m: LiveMatch; steps: number } {
  const m = createLiveMatch(g.inputs[0], g.inputs[1], g.seed, { home: 0, log });
  const lastOrder: [number, number] = [0, 0];
  const orders = [...g.orders].sort((a, b) => a.step - b.step);
  let o = 0;
  let n = 0;
  const due = () => {
    while (o < orders.length && orders[o]!.step <= n) {
      const ord = orders[o]!;
      queueCommand(m, ord.side, ord.cmd);
      lastOrder[ord.side] = ord.step;
      o++;
    }
    // A manager who stopped giving orders hands the bench back to the coach.
    for (const side of [0, 1] as const) {
      if (m.sides[side].control === 'manual' && n - lastOrder[side] >= MANUAL_LAPSE_STEPS) queueCommand(m, side, { type: 'control', control: 'ai' });
    }
  };
  while (n < limit && !m.finished) {
    due();
    stepMatch(m);
    n++;
  }
  // Orders given just now show as waiting (they would be queued first thing next step anyway).
  if (!m.finished) due();
  return { m, steps: n };
}

// Replays are cheap (~150 possessions) but polled often: keep the latest per game object.
interface Memo {
  orders: number;
  count?: number;
  at: Map<number, LiveMatch>;
}
const memo = new WeakMap<LiveGameSave, Memo>();
function memoOf(g: LiveGameSave): Memo {
  let x = memo.get(g);
  if (!x || x.orders !== g.orders.length) memo.set(g, (x = { orders: g.orders.length, at: new Map() }));
  return x;
}

/** The game after `steps` possessions (Infinity = to the end). Read only: do not change it. */
export function replayLive(g: LiveGameSave, steps: number): LiveMatch {
  const x = memoOf(g);
  const hit = x.at.get(steps);
  if (hit) return hit;
  const { m } = run(g, steps, true);
  x.at.set(steps, m);
  if (x.at.size > 4) x.at.delete(x.at.keys().next().value!);
  return m;
}

/** Possessions the whole game takes with the orders given so far. */
export function stepCount(g: LiveGameSave): number {
  const x = memoOf(g);
  x.count ??= run(g, Number.POSITIVE_INFINITY, false).steps;
  return x.count;
}

/** True when every live game has been played out by `now`. */
export function liveDayOver(day: LiveDaySave, now: number): boolean {
  const steps = stepsAt(day, now);
  return day.games.every((g) => steps >= stepCount(g));
}

/** When the last game ends (with the orders so far). */
export function liveDayEndsAt(day: LiveDaySave): number {
  return day.startedAt + Math.max(0, ...day.games.map(stepCount)) * day.stepMs;
}

export function liveGameEndsAt(day: LiveDaySave, g: LiveGameSave): number {
  return day.startedAt + stepCount(g) * day.stepMs;
}

/** The final result for the game day (the whole game with every order). */
export function liveResult(g: LiveGameSave): MatchResult {
  return finishMatch(replayLive(g, Number.POSITIVE_INFINITY));
}

/** Players of both squads by id (frozen at the start). */
export function livePlayers(g: LiveGameSave): Map<string, Player> {
  return new Map([...g.inputs[0].players, ...g.inputs[1].players].map((p) => [p.id, p]));
}

export function liveStarters(g: LiveGameSave): [string[], string[]] {
  const m = createLiveMatch(g.inputs[0], g.inputs[1], g.seed, { home: 0 });
  return [onCourtIds(m, 0), onCourtIds(m, 1)];
}

/**
 * Add a manager's order. It applies before the next possession (the engine then
 * waits for a dead ball for subs and tactics). Returns an error code or null.
 */
export function addLiveOrder(day: LiveDaySave, g: LiveGameSave, side: 0 | 1, cmd: MatchCommand, at: number): string | null {
  const step = stepsAt(day, at);
  if (step >= stepCount(g)) return 'liveOver';
  if (g.orders.filter((o) => o.side === side).length >= MAX_ORDERS) return 'tooManyOrders';
  // Check it against the game as it stands (unknown player, no timeouts left...).
  const m = replayLive(g, step);
  const probe = JSON.parse(JSON.stringify(m)) as LiveMatch;
  const err = queueCommand(probe, side, cmd);
  if (err) return 'badOrder';
  g.orders.push({ step, side, cmd });
  return null;
}

export { onCourtIds, playerCondition };
