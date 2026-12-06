import { Rng, clamp, type RngState } from '../rng.js';
import { startEnergy } from '../condition.js';
import type { Player, Position, StatLine, Tactics, Team } from '../types.js';
import { POSITIONS } from '../types.js';
import { RULES } from '../constants.js';
import { emptyStats } from '../stats.js';
import { finishing, heightRating, offensiveRating, positionDistance } from '../ratings.js';
import { NEUTRAL_CHEMISTRY, chemistryEdge } from '../staff.js';
import type { MatchPlan, ShotZone } from '../opponent.js';
import type { DepthChart, DepthFatigue, DepthFouls } from '../depth.js';

/** Leadership the captain adds on court (0..1 trait scale; see season/honours.ts). */
const CAPTAIN_LEAD = 0.2;

/*
 * Match simulation, one possession at a time.
 *
 * A match is a plain JSON object (LiveMatch). The server can save it after any
 * step and resume later, so a live game can run in real time (for example one
 * possession every few seconds) while managers watch.
 *
 *   const m = createLiveMatch(home, away, seed, { home: 0 });
 *   while (!m.finished) {
 *     const { events } = stepMatch(m);          // one possession + play-by-play
 *     queueCommand(m, 0, { type: 'sub', outId, inId }); // from a manager watching
 *   }
 *   const result = finishMatch(m);
 *
 * Commands wait in a queue and take effect at the next stoppage (dead ball,
 * end of a period, or a timeout). Sides that nobody controls are run by the
 * AI coach (control: 'ai'): it handles fatigue, fouls and late-game lineups.
 * simulateMatch() runs a whole match at once with the same code (used for
 * AI-only games and for balance runs).
 */

export interface MatchTeamInput {
  team: Team;
  /** Healthy players in rotation order (0-4 starters). */
  players: Player[];
  tactics: Tactics;
  /** Team chemistry 0..100 (50 = neutral). */
  chemistry?: number;
  /** Captain (leads on court: fewer turnovers). */
  captainId?: string;
  /** Small per-player shooting edge from morale and the captaincy. */
  edges?: Record<string, number>;
  /** Game plan against this opponent (who to stop, which area to protect). */
  plan?: MatchPlan;
  /** A person's depth chart: who starts and comes in at each position, minutes, sub habits. */
  depth?: DepthChart;
}

export type MatchEventType =
  | 'made2'
  | 'made3'
  | 'miss2'
  | 'miss3'
  | 'ft'
  | 'ftMiss'
  | 'turnover'
  | 'steal'
  | 'block'
  | 'oreb'
  | 'dreb'
  | 'foul'
  | 'sub'
  | 'timeout'
  | 'tactics'
  | 'periodEnd'
  | 'gameEnd';

export interface MatchEvent {
  period: number;
  /** Seconds left in the period. */
  clock: number;
  side: 0 | 1;
  type: MatchEventType;
  playerId?: string;
  otherId?: string;
  shot?: ShotType;
  score: [number, number];
}

export type ShotType = 'inside' | 'mid' | 'three';

export interface MatchResult {
  score: [number, number];
  periods: [number, number][];
  overtimes: number;
  box: [Record<string, StatLine>, Record<string, StatLine>];
  possessions: [number, number];
  events: MatchEvent[];
}

export interface MatchOptions {
  /** Index of home side (0 or 1) or null for neutral. */
  home?: 0 | 1 | null;
  /** Keep every event in match.events (always returned per step anyway). */
  log?: boolean;
  /** Late-game: stars stay on the floor in close games. */
  clutch?: boolean;
}

/** Orders a manager can give while watching. All wait for the next stoppage. */
export type MatchCommand =
  | { type: 'sub'; outId: string; inId: string }
  | { type: 'tactics'; tactics: Tactics }
  | { type: 'timeout' }
  /** 'ai' hands the bench back to the AI coach (e.g. the manager went offline). */
  | { type: 'control'; control: SideControl };

export type SideControl = 'ai' | 'manual';

interface OnCourt {
  p: Player;
  stats: StatLine;
  energy: number;
  fouls: number;
  /** Index in the roster (= rotation order). */
  rotIndex: number;
  /** Shooting edge from morale / captaincy (missing = 0). */
  edge?: number;
  /** Game second he last came on court (depth chart sides only). */
  inAt?: number;
}

/** A depth chart as the match uses it (roster indices instead of ids). */
export interface LiveDepth {
  /** Per position PG..C: roster indices in order (1st, 2nd, 3rd). */
  order: number[][];
  /** Target seconds per roster index (missing = no target). */
  target: Record<string, number>;
  fatigue: DepthFatigue;
  fouls: DepthFouls;
}

export interface LiveSide {
  teamId: string;
  tactics: Tactics;
  /** "Form of the day": small random shooting boost or slump for the whole team. */
  form: number;
  roster: OnCourt[];
  /** Roster indices of the 5 players on court, slot i ~ POSITIONS[i]. */
  slots: number[];
  teamFoulsPeriod: number;
  /** 'ai': the AI coach subs. 'manual': only forced subs (foul-outs). */
  control: SideControl;
  captainId?: string;
  timeoutsLeft: number;
  pending: MatchCommand[];
  /** This side's defensive game plan. */
  plan?: MatchPlan;
  /** Depth chart (people's clubs); without it the AI coach uses the rotation order. */
  depth?: LiveDepth;
}

export interface LiveMatch {
  sides: [LiveSide, LiveSide];
  home: 0 | 1 | null;
  log: boolean;
  /** Own RNG state, so a saved match resumes with the same future. */
  rng: RngState;
  /** 0-based; 4+ are overtimes. */
  period: number;
  /** Seconds left in the current period. */
  clock: number;
  /** True before the first possession of a period. */
  periodStarting: boolean;
  offense: 0 | 1;
  firstPossession: 0 | 1;
  score: [number, number];
  periodStartScore: [number, number];
  periods: [number, number][];
  possessions: [number, number];
  /** The last possession ended with the ball dead (made basket, foul, FTs, ball out of bounds). */
  deadBall: boolean;
  events: MatchEvent[];
  finished: boolean;
}

export interface StepResult {
  events: MatchEvent[];
  /** Game seconds played in this step. */
  elapsed: number;
  finished: boolean;
}

export const TIMEOUTS_PER_GAME = 5;
const TIMEOUT_SECONDS_REST = 60;

const PACE_SECONDS: Record<Tactics['pace'], number> = { slow: 19.6, normal: 18.0, fast: 16.4 };

const ENERGY_DRAIN = 0.00062;
const ENERGY_RECOVER = 0.0008;
const SUB_OUT_ENERGY = 0.8;
const SUB_IN_ENERGY = 0.93;

type Emit = (e: Omit<MatchEvent, 'score' | 'period'>) => void;

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Whole match at once (AI games, balance runs). Uses the caller's RNG. */
export function simulateMatch(a: MatchTeamInput, b: MatchTeamInput, rng: Rng, opts: MatchOptions = {}): MatchResult {
  const m = initMatch(a, b, rng, { state: 0 }, opts);
  while (!m.finished) stepWith(m, rng);
  return finishMatch(m);
}

/** A match to be played step by step, with its own seeded RNG. */
export function createLiveMatch(a: MatchTeamInput, b: MatchTeamInput, seed: number, opts: MatchOptions = {}): LiveMatch {
  const state: RngState = { state: seed >>> 0 };
  return initMatch(a, b, new Rng(state), state, opts);
}

/** Plays one possession (with any due commands and AI subs before it). */
export function stepMatch(m: LiveMatch): StepResult {
  return stepWith(m, new Rng(m.rng));
}

/**
 * Queue a manager's command. Returns an error text if it can never be valid
 * (unknown player, no timeouts left); otherwise null.
 */
export function queueCommand(m: LiveMatch, side: 0 | 1, cmd: MatchCommand): string | null {
  if (m.finished) return 'Rungtynės baigtos';
  const s = m.sides[side];
  if (cmd.type === 'sub') {
    const out = s.roster.find((oc) => oc.p.id === cmd.outId);
    const inn = s.roster.find((oc) => oc.p.id === cmd.inId);
    if (!out || !inn) return 'Nežinomas žaidėjas';
    if (inn.fouls >= RULES.foulOut) return 'Žaidėjas išnaudojo pražangas';
  }
  if (cmd.type === 'timeout') {
    const queued = s.pending.filter((c) => c.type === 'timeout').length;
    if (s.timeoutsLeft - queued <= 0) return 'Neliko minutės pertraukėlių';
  }
  // A new control or tactics order replaces an older queued one.
  if (cmd.type === 'tactics' || cmd.type === 'control') s.pending = s.pending.filter((c) => c.type !== cmd.type);
  if (cmd.type === 'control') {
    // Control is not a play on the court: it applies at once.
    s.control = cmd.control;
    return null;
  }
  s.pending.push(cmd);
  return null;
}

/** Box score and totals. Does not change the match. */
export function finishMatch(m: LiveMatch): MatchResult {
  const box: [Record<string, StatLine>, Record<string, StatLine>] = [{}, {}];
  m.sides.forEach((s, i) => {
    for (const oc of s.roster) {
      const st = { ...oc.stats };
      if (st.min > 0) {
        st.min = Math.round(st.min / 6) / 10; // seconds -> minutes, 0.1 precision
        st.gp = 1;
      }
      box[i as 0 | 1][oc.p.id] = st;
    }
  });
  return {
    score: [m.score[0], m.score[1]],
    periods: m.periods.map((p) => [p[0], p[1]] as [number, number]),
    overtimes: Math.max(0, m.period - 4),
    box,
    possessions: [m.possessions[0], m.possessions[1]],
    events: m.events,
  };
}

/** Player ids on court for a side, slot order PG..C. */
export function onCourtIds(m: LiveMatch, side: 0 | 1): string[] {
  const s = m.sides[side];
  return s.slots.map((i) => (s.roster[i] as OnCourt).p.id);
}

/** Energy 0.3..1 and fouls per player, for the live view. */
export function playerCondition(m: LiveMatch, side: 0 | 1): { id: string; energy: number; fouls: number; onCourt: boolean }[] {
  const s = m.sides[side];
  return s.roster.map((oc) => ({ id: oc.p.id, energy: oc.energy, fouls: oc.fouls, onCourt: s.slots.includes(oc.rotIndex) }));
}

// ---------------------------------------------------------------------------
// Match flow
// ---------------------------------------------------------------------------

function initMatch(a: MatchTeamInput, b: MatchTeamInput, rng: Rng, rngState: RngState, opts: MatchOptions): LiveMatch {
  const sides: [LiveSide, LiveSide] = [makeSide(a), makeSide(b)];
  sides.forEach((s, i) => {
    s.form = rng.normal(0, 0.022) + chemistryEdge((i === 0 ? a : b).chemistry ?? NEUTRAL_CHEMISTRY);
  });
  const first: 0 | 1 = rng.chance(0.5) ? 0 : 1;
  return {
    sides,
    home: opts.home === undefined ? 0 : opts.home,
    log: opts.log ?? false,
    rng: rngState,
    period: 0,
    clock: RULES.quarterSeconds,
    periodStarting: true,
    offense: first,
    firstPossession: first,
    score: [0, 0],
    periodStartScore: [0, 0],
    periods: [],
    possessions: [0, 0],
    deadBall: true,
    events: [],
    finished: false,
  };
}

function makeSide(input: MatchTeamInput): LiveSide {
  const roster: OnCourt[] = input.players.map((p, i) => ({ p, stats: emptyStats(), energy: startEnergy(p), fouls: 0, rotIndex: i }));
  if (input.edges) for (const oc of roster) if (input.edges[oc.p.id]) oc.edge = input.edges[oc.p.id];
  const depth = input.depth ? liveDepth(input.depth, roster) : undefined;
  const slots = depth ? depthStarters(depth, roster) : roster.slice(0, 5).map((oc) => oc.rotIndex);
  for (const i of slots) {
    (roster[i] as OnCourt).stats.gs = 1;
    if (depth) (roster[i] as OnCourt).inAt = 0;
  }
  return {
    teamId: input.team.id,
    tactics: { ...input.tactics },
    roster,
    slots,
    teamFoulsPeriod: 0,
    form: 0,
    control: 'ai',
    ...(input.captainId ? { captainId: input.captainId } : {}),
    timeoutsLeft: TIMEOUTS_PER_GAME,
    pending: [],
    ...(input.plan ? { plan: { ...input.plan } } : {}),
    ...(depth ? { depth } : {}),
  };
}

function liveDepth(d: DepthChart, roster: OnCourt[]): LiveDepth {
  const idx = new Map(roster.map((oc) => [oc.p.id, oc.rotIndex]));
  const order = POSITIONS.map((_, i) => (d.chart[i] ?? []).map((id) => idx.get(id)).filter((x): x is number => x !== undefined));
  const target: Record<string, number> = {};
  for (const [id, min] of Object.entries(d.minutes)) {
    const k = idx.get(id);
    if (k !== undefined) target[k] = min * 60;
  }
  return { order, target, fatigue: d.fatigue, fouls: d.fouls };
}

/** Starters from the chart: first available in each position, holes filled by the best fit. */
function depthStarters(d: LiveDepth, roster: OnCourt[]): number[] {
  const used = new Set<number>();
  const slots: number[] = [];
  for (let i = 0; i < 5; i++) {
    let pick = (d.order[i] ?? []).find((k) => !used.has(k));
    if (pick === undefined) {
      const pos = POSITIONS[i] as Position;
      const rest = roster.filter((oc) => !used.has(oc.rotIndex)).sort((x, y) => subScore(y, pos) - subScore(x, pos));
      pick = rest[0]?.rotIndex;
    }
    if (pick === undefined) break;
    used.add(pick);
    slots.push(pick);
  }
  return slots;
}

function stepWith(m: LiveMatch, rng: Rng): StepResult {
  if (m.finished) return { events: [], elapsed: 0, finished: true };
  const stepEvents: MatchEvent[] = [];
  const emit: Emit = (e) => {
    const ev = { ...e, period: m.period + 1, score: [m.score[0], m.score[1]] as [number, number] };
    stepEvents.push(ev);
    if (m.log) m.events.push(ev);
  };
  const sides = m.sides;

  if (m.periodStarting) {
    m.clock = m.period >= 4 ? RULES.overtimeSeconds : RULES.quarterSeconds;
    m.periodStartScore = [m.score[0], m.score[1]];
    sides[0].teamFoulsPeriod = 0;
    sides[1].teamFoulsPeriod = 0;
    // Alternate first possession by quarter.
    m.offense = (m.period % 2 === 0 ? m.firstPossession : 1 - m.firstPossession) as 0 | 1;
    m.periodStarting = false;
    m.deadBall = true;
  }

  // Managers' orders: at a dead ball everything queued applies; a timeout can
  // also be called by the team that has the ball.
  handleCommands(m, emit);

  const late = m.period >= 3 && m.clock < 240 && Math.abs(m.score[0] - m.score[1]) <= 10;
  const gameSec = gameSeconds(m);
  sides.forEach((s, i) =>
    s.depth && s.control === 'ai' ? depthSubstitutions(s, s.depth, i as 0 | 1, late, emit, m.clock, gameSec, m.period) : substitutions(s, i as 0 | 1, late, emit, m.clock),
  );

  const offense = m.offense;
  const off = sides[offense];
  const def = sides[1 - offense] as LiveSide;
  const meanLen = (PACE_SECONDS[off.tactics.pace] + PACE_SECONDS[def.tactics.pace]) / 2;
  let length = clamp(rng.normal(meanLen, 4.5), 4, 24);
  if (m.clock < 24 && m.clock - length < 0) length = m.clock;
  const elapsed = Math.min(length, m.clock);
  m.clock -= elapsed;
  m.possessions[offense] += 1;

  // Last shots: a close game in its final seconds goes to the planned closer.
  const final = m.period >= 3 && m.clock < 35 && Math.abs(m.score[0] - m.score[1]) <= 6;
  const outcome = runPossession(off, def, offense, rng, m.home === offense, emit, m.clock, late, final);
  const pts = outcome.points;
  m.score[offense] += pts;
  for (const oc of court(off)) oc.stats.pm += pts;
  for (const oc of court(def)) oc.stats.pm -= pts;
  m.deadBall = outcome.dead;

  for (const s of sides) tick(s, elapsed);
  m.offense = (1 - offense) as 0 | 1;

  if (m.clock <= 0) {
    m.periods.push([m.score[0] - m.periodStartScore[0], m.score[1] - m.periodStartScore[1]]);
    emit({ side: 0, type: 'periodEnd', clock: 0 });
    m.period += 1;
    m.periodStarting = true;
    m.deadBall = true;
    if ((m.period >= 4 && m.score[0] !== m.score[1]) || m.period >= 12) {
      m.finished = true;
      emit({ side: m.score[0] > m.score[1] ? 0 : 1, type: 'gameEnd', clock: 0 });
    }
  }
  return { events: stepEvents, elapsed, finished: m.finished };
}

function handleCommands(m: LiveMatch, emit: Emit): void {
  let stoppage = m.deadBall;
  // Timeouts first: one creates a stoppage for both teams.
  for (const side of [0, 1] as const) {
    const s = m.sides[side];
    const idx = s.pending.findIndex((c) => c.type === 'timeout');
    if (idx < 0) continue;
    if (!(stoppage || m.offense === side)) continue;
    s.pending.splice(idx, 1);
    if (s.timeoutsLeft <= 0) continue;
    s.timeoutsLeft -= 1;
    stoppage = true;
    emit({ side, type: 'timeout', clock: m.clock });
    for (const t of m.sides) for (const oc of t.roster) oc.energy = Math.min(1, oc.energy + ENERGY_RECOVER * TIMEOUT_SECONDS_REST);
  }
  if (!stoppage) return;
  for (const side of [0, 1] as const) {
    const s = m.sides[side];
    const keep: MatchCommand[] = [];
    for (const cmd of s.pending) {
      if (cmd.type === 'tactics') {
        s.tactics = { ...cmd.tactics };
        emit({ side, type: 'tactics', clock: m.clock });
      } else if (cmd.type === 'sub') {
        const out = s.roster.find((oc) => oc.p.id === cmd.outId);
        const inn = s.roster.find((oc) => oc.p.id === cmd.inId);
        if (!out || !inn) continue;
        const slot = s.slots.indexOf(out.rotIndex);
        if (slot < 0 || s.slots.includes(inn.rotIndex) || inn.fouls >= RULES.foulOut) continue; // no longer valid
        s.control = 'manual';
        swap(s, side, slot, inn, emit, m.clock);
      } else if (cmd.type === 'timeout') {
        keep.push(cmd);
      }
    }
    s.pending = keep;
  }
}

function court(s: LiveSide): OnCourt[] {
  return s.slots.map((i) => s.roster[i] as OnCourt);
}

function tick(s: LiveSide, seconds: number): void {
  for (const oc of s.roster) {
    if (s.slots.includes(oc.rotIndex)) {
      oc.stats.min += seconds;
      const drain = ENERGY_DRAIN * (1.35 - oc.p.attrs.stamina / 100);
      oc.energy = Math.max(0.3, oc.energy - drain * seconds);
    } else {
      oc.energy = Math.min(1, oc.energy + ENERGY_RECOVER * seconds);
    }
  }
}

function available(s: LiveSide, oc: OnCourt): boolean {
  return oc.fouls < RULES.foulOut && !s.slots.includes(oc.rotIndex);
}

function substitutions(s: LiveSide, side: 0 | 1, late: boolean, emit: Emit, clock: number): void {
  const rotationLimit = Math.max(RULES.rotationSize, 0);
  for (let i = 0; i < 5; i++) {
    const cur = s.roster[s.slots[i] as number] as OnCourt;
    const slotPos = POSITIONS[i] as Position;
    const fouledOut = cur.fouls >= RULES.foulOut;

    if (s.control === 'manual') {
      // The manager decides; only a fouled-out player must leave.
      if (fouledOut) {
        const any = s.roster.filter((oc) => available(s, oc));
        any.sort((x, y) => subScore(y, slotPos) - subScore(x, slotPos));
        if (any.length > 0) swap(s, side, i, any[0] as OnCourt, emit, clock);
      }
      continue;
    }

    const tired = cur.energy < (late ? 0.55 : SUB_OUT_ENERGY);
    // Foul trouble: sit starters with 4 fouls until late.
    const foulTrouble = !late && cur.fouls >= 4 && cur.rotIndex < 5;

    // Bring a rested better player back.
    const better = s.roster.find(
      (oc) => available(s, oc) && oc.rotIndex < cur.rotIndex && oc.energy >= (late ? 0.75 : 0.95) && positionDistance(oc.p.position, slotPos) <= 1 && !(oc.fouls >= 4 && !late && oc.rotIndex < 5),
    );
    if (better && !fouledOut && !tired) {
      swap(s, side, i, better, emit, clock);
      continue;
    }
    if (!fouledOut && !tired && !foulTrouble) continue;

    const candidates = s.roster.filter(
      (oc) => available(s, oc) && (oc.rotIndex < rotationLimit || fouledOut) && oc.energy >= (fouledOut ? 0 : SUB_IN_ENERGY) && !(oc.fouls >= 4 && !late),
    );
    if (candidates.length === 0) {
      if (fouledOut) {
        const any = s.roster.filter((oc) => available(s, oc));
        if (any.length > 0) swap(s, side, i, any[0] as OnCourt, emit, clock);
      }
      continue;
    }
    candidates.sort((x, y) => subScore(y, slotPos) - subScore(x, slotPos));
    swap(s, side, i, candidates[0] as OnCourt, emit, clock);
  }
}

/** Seconds of regulation played so far (overtime counts as the end). */
function gameSeconds(m: LiveMatch): number {
  const q = RULES.quarterSeconds;
  return m.period >= 4 ? 4 * q : m.period * q + (q - m.clock);
}

/** Energy at which tired players come off / are fresh enough to go in / to win back their place. */
const DEPTH_ENERGY: Record<DepthFatigue, { out: number; in: number; back: number }> = {
  early: { out: 0.86, in: 0.95, back: 0.97 },
  normal: { out: SUB_OUT_ENERGY, in: SUB_IN_ENERGY, back: 0.95 },
  late: { out: 0.7, in: 0.86, back: 0.9 },
};
/** Minutes plan: off when this far ahead of it, back only when not ahead. */
const AHEAD_OFF = 100;
const MIN_STINT = 150;

/**
 * Substitutions that follow a person's depth chart. In each position the
 * first in line plays when he can; the second takes over when he is tired, in
 * foul trouble or ahead of his minutes; the third comes in when neither of
 * them can. Minutes targets: a player who is ahead of his plan sits, one who
 * is behind gets the next turn. In a close finish the best (first) players
 * play and targets no longer count.
 */
function depthSubstitutions(s: LiveSide, d: LiveDepth, side: 0 | 1, late: boolean, emit: Emit, clock: number, gameSec: number, period: number): void {
  const e = DEPTH_ENERGY[d.fatigue];
  const progress = Math.min(1, gameSec / (4 * RULES.quarterSeconds));
  const ahead = (oc: OnCourt): number | null => {
    const t = d.target[oc.rotIndex];
    return t === undefined ? null : oc.stats.min - t * progress;
  };
  const used = (oc: OnCourt) => {
    const t = d.target[oc.rotIndex];
    return t !== undefined && oc.stats.min >= t;
  };
  const over = (oc: OnCourt) => !late && (used(oc) || (ahead(oc) ?? 0) > AHEAD_OFF);
  const foulLimit = d.fouls === 'risky' ? 99 : d.fouls === 'careful' ? ([2, 3, 4, 4][period] ?? 4) : 4;
  const foulTrouble = (oc: OnCourt) => !late && oc.fouls >= foulLimit && oc.fouls < RULES.foulOut;
  // A player behind his minutes goes back in a little less rested.
  const slack = (oc: OnCourt) => {
    const behind = -(ahead(oc) ?? 0);
    return behind > 60 ? 0.07 + Math.min(0.14, behind / 1500) : 0;
  };
  const ready = (oc: OnCourt, energy: number) => available(s, oc) && !foulTrouble(oc) && !over(oc) && oc.energy >= energy - slack(oc);
  const stint = (oc: OnCourt) => gameSec - (oc.inAt ?? -1e9);

  for (let i = 0; i < 5; i++) {
    const cur = s.roster[s.slots[i] as number] as OnCourt;
    const slotPos = POSITIONS[i] as Position;
    const order = (d.order[i] ?? []).map((k) => s.roster[k] as OnCourt);
    const rank = order.indexOf(cur);
    const curRank = rank < 0 ? 99 : rank;
    const fouledOut = cur.fouls >= RULES.foulOut;
    // A player behind his minutes plays on a little longer before he is "tired".
    // The further behind, the more tired he may get (playing tired costs a little on the court).
    const tired = cur.energy < (late ? 0.55 : e.out - slack(cur));
    const settled = stint(cur) >= MIN_STINT || late;
    const curOver = over(cur);
    const mustGo = fouledOut;
    const shouldGo = tired || foulTrouble(cur) || (curOver && settled);

    if (!mustGo) {
      // A player higher in line who is fresh (and not ahead of his minutes) wins his place back.
      const back = order
        .slice(0, curRank)
        .find((oc) => ready(oc, late ? 0.75 : e.back) && (late || (ahead(oc) ?? -1) < 0));
      if (back && (settled || shouldGo)) {
        swap(s, side, i, back, emit, clock, gameSec);
        continue;
      }
      // Someone lower in line is behind his minutes: give him a turn.
      if (!late && settled && (ahead(cur) ?? 0) >= 0) {
        const owed = order.slice(curRank + 1).find((oc) => ready(oc, e.in) && (ahead(oc) ?? 0) < -AHEAD_OFF);
        if (owed) {
          swap(s, side, i, owed, emit, clock, gameSec);
          continue;
        }
      }
    }
    if (!mustGo && !shouldGo) continue;

    // Next in line who can play now.
    let next = order.find((oc) => oc !== cur && ready(oc, e.in));
    if (!next) {
      // Nobody in line is free: keep playing unless he really can't.
      const exhausted = cur.energy < (late ? 0.45 : e.out - 0.25);
      if (!mustGo && !foulTrouble(cur) && !exhausted) continue;
      // Someone in line even if ahead of his minutes, then anyone registered, best fit first.
      next =
        order.find((oc) => oc !== cur && available(s, oc) && !foulTrouble(oc) && oc.energy >= e.in && d.target[oc.rotIndex] !== 0) ??
        s.roster
          .filter((oc) => !order.includes(oc) && ready(oc, e.in) && d.target[oc.rotIndex] !== 0)
          .sort((x, y) => subScore(y, slotPos) - subScore(x, slotPos))[0];
    }
    if (!next && mustGo) {
      const any = s.roster.filter((oc) => available(s, oc)).sort((x, y) => subScore(y, slotPos) - subScore(x, slotPos));
      next = any[0];
    }
    if (next) swap(s, side, i, next, emit, clock, gameSec);
  }
}

function subScore(oc: OnCourt, pos: Position): number {
  return oc.p.ovr - positionDistance(oc.p.position, pos) * 6 - oc.rotIndex * 0.8 + oc.energy * 10;
}

function swap(s: LiveSide, side: 0 | 1, slot: number, incoming: OnCourt, emit: Emit, clock: number, gameSec?: number): void {
  const out = s.roster[s.slots[slot] as number] as OnCourt;
  s.slots[slot] = incoming.rotIndex;
  if (gameSec !== undefined) incoming.inAt = gameSec;
  emit({ side, type: 'sub', playerId: incoming.p.id, otherId: out.p.id, clock });
}

// ---------------------------------------------------------------------------
// One possession
// ---------------------------------------------------------------------------

function avgAttr(players: OnCourt[], f: (p: Player) => number): number {
  return players.reduce((sum, oc) => sum + f(oc.p), 0) / players.length;
}

/** Fatigue lowers effectiveness smoothly. */
function fatigueF(oc: OnCourt): number {
  return 0.86 + 0.14 * oc.energy;
}

interface PossessionOutcome {
  points: number;
  /** Ball dead afterwards (a stoppage where orders can take effect). */
  dead: boolean;
}

function runPossession(off: LiveSide, def: LiveSide, sideIdx: 0 | 1, rng: Rng, isHome: boolean, emit: Emit, clock: number, clutch: boolean, final = false): PossessionOutcome {
  const O = court(off);
  const D = court(def);
  const offT = off.tactics;
  const defT = def.tactics;
  const plan = def.plan;
  const planQ = plan?.quality ?? 0;
  const stopId = plan && O.some((oc) => oc.p.id === plan.stopPlayerId) ? plan.stopPlayerId : null;
  // Who guards whom: the defence's planned matchups when both are on the floor, else position by position.
  // A planned matchup swaps assignments: the defender he replaces takes the other man.
  const guard = new Map<OnCourt, OnCourt>();
  O.forEach((oc, i) => guard.set(oc, D[i] as OnCourt));
  if (plan?.matchups) {
    const fixed = new Set<OnCourt>();
    for (const oc of O) {
      const want = plan.matchups[oc.p.id];
      const d = want ? D.find((x) => x.p.id === want) : undefined;
      if (!d || fixed.has(oc)) continue;
      const other = O.find((x) => guard.get(x) === d);
      if (!other || fixed.has(other)) continue;
      guard.set(other, guard.get(oc) as OnCourt);
      guard.set(oc, d);
      fixed.add(oc);
    }
  }
  // The offence's plan: shot volume, who to play through, which defender to attack, the closer.
  const op = off.plan;
  const load = (oc: OnCourt): number => {
    if (!op) return 1;
    const role = op.roles?.[oc.p.id];
    let k = role?.volume === 'high' ? VOLUME_HIGH : role?.volume === 'low' ? VOLUME_LOW : 1;
    if (op.focusPlayerId === oc.p.id) k *= FOCUS_USAGE;
    if (op.attackPlayerId && guard.get(oc)?.p.id === op.attackPlayerId) k *= ATTACK_USAGE;
    return k;
  };
  const closer = final && op?.clutchPlayerId ? O.find((oc) => oc.p.id === op.clutchPlayerId) : undefined;

  // 1) Turnover?
  const handle = avgAttr(O, (p) => (p.attrs.handling + p.attrs.passing + p.attrs.offIq) / 3);
  const pressure = avgAttr(D, (p) => (p.attrs.steal + p.attrs.perimDef + p.attrs.defIq) / 3);
  const leader = Math.max(...O.map((oc) => oc.p.traits.leadership + (oc.p.id === off.captainId ? CAPTAIN_LEAD : 0)));
  let tovP = 0.155 - leader * 0.01 + (pressure - handle) * 0.0022 + (offT.pace === 'fast' ? 0.01 : 0) + (defT.defense === 'zone' ? -0.008 : 0);
  tovP = clamp(tovP, 0.06, 0.22);
  if (rng.chance(tovP)) {
    const loser = rng.weighted(O, (oc) => usage(oc) * (115 - oc.p.attrs.handling));
    loser.stats.tov += 1;
    if (rng.chance(0.55)) {
      const stealer = rng.weighted(D, (oc) => Math.pow(oc.p.attrs.steal, 2));
      stealer.stats.stl += 1;
      emit({ side: (1 - sideIdx) as 0 | 1, type: 'steal', playerId: stealer.p.id, otherId: loser.p.id, clock });
      return { points: 0, dead: false };
    }
    emit({ side: sideIdx, type: 'turnover', playerId: loser.p.id, clock });
    return { points: 0, dead: true };
  }

  // 2) Non-shooting defensive foul before the shot.
  if (rng.chance(0.13)) {
    const fouler = rng.weighted(D, (oc) => 130 - oc.p.attrs.defIq);
    fouler.fouls += 1;
    fouler.stats.pf += 1;
    def.teamFoulsPeriod += 1;
    emit({ side: (1 - sideIdx) as 0 | 1, type: 'foul', playerId: fouler.p.id, clock });
    if (def.teamFoulsPeriod > RULES.bonusFouls) {
      const shooter = rng.weighted(O, (oc) => oc.p.attrs.handling + oc.p.attrs.ft);
      shooter.stats.fd += 1;
      return { points: freeThrows(shooter, 2, rng, sideIdx, emit, clock, O, D), dead: true };
    }
    // No free throws: the foul was drawn by the ball handler (picked without dice, so results stay the same).
    O.reduce((best, oc) => (oc.p.attrs.handling > best.p.attrs.handling ? oc : best)).stats.fd += 1;
  }

  // 3) Shot attempts (offensive rebounds keep the possession alive).
  const points = 0;
  for (let attempt = 0; attempt < 4; attempt++) {
    const shooter = rng.weighted(O, (oc) => usage(oc) * (stopId === oc.p.id ? 1 - STOP_USAGE * planQ : 1) * load(oc) * (oc === closer ? CLOSER_USAGE : 1));
    const type = chooseShot(shooter.p, offT, rng, op?.roles?.[shooter.p.id]?.zone);
    const matchup = guard.get(shooter) as OnCourt;
    const rimProtector = D.reduce((best, oc) => (oc.p.attrs.intDef + oc.p.attrs.block > best.p.attrs.intDef + best.p.attrs.block ? oc : best));

    // Assist decided up front; it raises shot quality.
    const others = O.filter((oc) => oc !== shooter);
    const passer = rng.weighted(others, (oc) => Math.pow(oc.p.attrs.passing, 2.2));
    const astBase = type === 'three' ? 0.66 : type === 'mid' ? 0.36 : 0.4;
    const assisted = rng.chance(clamp(astBase * (0.6 + passer.p.attrs.passing / 120), 0.1, 0.95));

    const a = shooter.p.attrs;
    let p: number;
    let foulP: number;
    let blockP: number;
    const zone = defT.defense === 'zone';
    // Man-to-man: the man guarding him matters more, and a size mismatch is a real edge.
    const perimK = zone ? 0.0026 : 0.0032;
    const dist = positionDistance(shooter.p.position, matchup.p.position);
    const bigOnSmall = !zone && dist >= 2 && POSITIONS.indexOf(matchup.p.position) > POSITIONS.indexOf(shooter.p.position);
    const smallOnBig = !zone && dist >= 2 && POSITIONS.indexOf(matchup.p.position) < POSITIONS.indexOf(shooter.p.position);
    if (type === 'three') {
      const d = defending(matchup, 'perim') - (zone ? 4 : 0);
      p = 0.32 + (a.three - 50) * 0.003 - (d - 50) * perimK + (bigOnSmall ? MISMATCH : 0);
      foulP = 0.016;
      blockP = 0.008;
    } else if (type === 'mid') {
      const d = defending(matchup, 'perim');
      p = 0.39 + (a.mid - 50) * 0.003 - (d - 50) * perimK + (bigOnSmall ? MISMATCH : 0);
      foulP = 0.07;
      blockP = 0.03;
    } else {
      const own = zone ? 0.5 : 0.6;
      const d = defending(matchup, 'int') * own + defending(rimProtector, 'int') * (1 - own) + (zone ? 3 : 0);
      const size = (heightRating(shooter.p.heightCm, shooter.p.wingspanCm) - 50) * 0.0007 + (a.strength - matchup.p.attrs.strength) * 0.0006;
      p = 0.54 + (finishing(a) - 50) * 0.0034 - (d - 50) * 0.003 + size + (smallOnBig ? MISMATCH * 1.2 : 0);
      foulP = 0.25;
      blockP = 0.07 * (rimProtector.p.attrs.block / 55);
    }
    p += planEffect(plan, planQ, type, stopId, shooter.p.id);
    // A heavier load than usual: the defence keys on him and he forces shots.
    p -= clamp((load(shooter) - 1) * OVERLOAD, 0, 0.06);
    // Plays designed to attack the weak defender create a slightly better look.
    if (op?.attackPlayerId && matchup.p.id === op.attackPlayerId) p += ATTACK_SHOT;
    // A shot taken outside a player's comfort zone because the coach asked for it.
    const asked = op?.roles?.[shooter.p.id]?.zone;
    // The defence reads a predictable plan a little; a zone he is poor at costs more.
    if (asked && asked !== 'auto' && asked === type) p -= PREDICTABLE + FORCED_ZONE * zoneDiscomfort(shooter.p, type);
    p *= fatigueF(shooter);
    p += (a.offIq - 50) * 0.0006;
    if (clutch) p += (shooter.p.traits.composure - 0.5) * 0.05;
    if (assisted) p += 0.025;
    if (isHome) p += 0.02;
    p += off.form + (shooter.edge ?? 0);
    p = clamp(p, 0.12, 0.82);

    const value = type === 'three' ? 3 : 2;
    const fouled = rng.chance(foulP);
    if (fouled) {
      const fouler = type === 'inside' && rng.chance(0.4) ? rimProtector : matchup;
      fouler.fouls += 1;
      fouler.stats.pf += 1;
      shooter.stats.fd += 1;
      def.teamFoulsPeriod += 1;
      emit({ side: (1 - sideIdx) as 0 | 1, type: 'foul', playerId: fouler.p.id, clock });
      // Shooting fouls lower make chance (contact).
      const made = rng.chance(p * 0.55);
      if (made) {
        recordMake(shooter, type, value, assisted ? passer : null, sideIdx, emit, clock);
        return { points: points + value + freeThrows(shooter, 1, rng, sideIdx, emit, clock, O, D), dead: true };
      }
      // A missed shot on a foul does not count as a field-goal attempt.
      return { points: points + freeThrows(shooter, value, rng, sideIdx, emit, clock, O, D), dead: true };
    }

    if (rng.chance(p)) {
      recordMake(shooter, type, value, assisted ? passer : null, sideIdx, emit, clock);
      return { points: points + value, dead: true };
    }
    shooter.stats.fga += 1;
    if (type === 'three') shooter.stats.tpa += 1;
    // Miss (maybe blocked).
    if (rng.chance(blockP / Math.max(0.2, 1 - p))) {
      const blocker = type === 'inside' && rng.chance(0.6) ? rimProtector : rng.weighted(D, (oc) => Math.pow(oc.p.attrs.block, 2));
      blocker.stats.blk += 1;
      shooter.stats.blka += 1;
      emit({ side: (1 - sideIdx) as 0 | 1, type: 'block', playerId: blocker.p.id, otherId: shooter.p.id, clock });
    }
    emit({ side: sideIdx, type: value === 3 ? 'miss3' : 'miss2', playerId: shooter.p.id, shot: type, clock });
    if (!rebound(O, D, sideIdx, rng, emit, clock, type === 'three' ? 0.92 : 1)) return { points, dead: false };
  }
  // Four offensive rebounds in a row: the possession ends with a held ball.
  return { points, dead: true };
}

/** Game plan: the stopped player shoots less often and worse. */
const STOP_USAGE = 0.3;
const STOP_SHOT = 0.05;
/** Help defence on the stopped player leaves his teammates more room. */
const STOP_HELP = 0.01;
/** Protecting an area: those shots get harder, the rest easier. Against a league-average shot mix it roughly evens out. */
const AREA_TOUGHER = 0.04;
const PERIMETER_GIVE = 0.8;
const PAINT_GIVE = 0.5;

/** Change in make chance from the defence's game plan. */
function planEffect(plan: MatchPlan | undefined, q: number, type: ShotType, stopId: string | null, shooterId: string): number {
  if (!plan) return 0;
  let d = 0;
  if (stopId) d += shooterId === stopId ? -STOP_SHOT * q : STOP_HELP;
  const t = AREA_TOUGHER * q;
  if (plan.defend === 'perimeter') d += type === 'three' ? -t : t * PERIMETER_GIVE;
  else if (plan.defend === 'paint') d += type === 'inside' ? -t : t * PAINT_GIVE;
  return d;
}

/** Make chance gained against a defender two positions off (a guard on a centre or the reverse). */
const MISMATCH = 0.025;

// Offensive plan.
const VOLUME_HIGH = 1.5;
const VOLUME_LOW = 0.6;
const FOCUS_USAGE = 1.4;
const ATTACK_USAGE = 1.35;
const ATTACK_SHOT = 0.012;
const CLOSER_USAGE = 6;
/** Make chance lost per unit of extra load (1.5x usage -> -1.5 %). */
const OVERLOAD = 0.02;
const ZONE_MORE = 1.7;
const ZONE_LESS = 0.75;
/** Up to this much make chance lost when a player is pushed to a zone he is poor at. */
const FORCED_ZONE = 0.05;
const PREDICTABLE = 0.012;

/** 0 when the zone is the player's strength, up to 1 when he is clearly weak there. */
function zoneDiscomfort(p: Player, type: ShotType): number {
  const a = p.attrs;
  const v = type === 'three' ? a.three : type === 'mid' ? a.mid : finishing(a);
  const best = Math.max(a.three, a.mid, finishing(a));
  return clamp((best - v) / 30, 0, 1);
}

function reboundPower(p: Player): number {
  return p.attrs.rebound * 0.75 + p.attrs.strength * 0.1 + p.attrs.jumping * 0.05 + (heightRating(p.heightCm, p.wingspanCm) - 50) * 0.35 + 5;
}

/** Defensive quality with fatigue: the skill itself plus reading of the game. */
function defending(oc: OnCourt, kind: 'perim' | 'int'): number {
  const a = oc.p.attrs;
  const base = kind === 'perim' ? a.perimDef * 0.82 + a.defIq * 0.18 : a.intDef * 0.75 + a.defIq * 0.15 + (heightRating(oc.p.heightCm, oc.p.wingspanCm) - 50) * 0.1 + 5;
  return base * fatigueF(oc);
}

function usage(oc: OnCourt): number {
  return Math.pow(offensiveRating(oc.p.attrs) / 50, 2.2) * fatigueF(oc);
}

function chooseShot(p: Player, t: Tactics, rng: Rng, zone?: ShotZone): ShotType {
  const a = p.attrs;
  const z = (k: ShotType) => (!zone || zone === 'auto' ? 1 : zone === k ? ZONE_MORE : ZONE_LESS);
  const wThree = Math.pow(a.three / 50, 2.4) * 0.3 * (t.focus === 'three' ? 1.35 : t.focus === 'inside' ? 0.8 : 1) * z('three');
  const wMid = Math.pow(a.mid / 50, 2) * 0.2 * z('mid');
  const wInside = Math.pow(finishing(a) / 50, 2) * 0.42 * (t.focus === 'inside' ? 1.3 : t.focus === 'three' ? 0.85 : 1) * z('inside');
  const i = rng.weightedIndex([wThree, wMid, wInside]);
  return i === 0 ? 'three' : i === 1 ? 'mid' : 'inside';
}

function recordMake(shooter: OnCourt, type: ShotType, value: number, passer: OnCourt | null, sideIdx: 0 | 1, emit: Emit, clock: number): void {
  shooter.stats.fga += 1;
  shooter.stats.fgm += 1;
  if (type === 'three') {
    shooter.stats.tpa += 1;
    shooter.stats.tpm += 1;
  }
  shooter.stats.pts += value;
  if (passer) passer.stats.ast += 1;
  emit({ side: sideIdx, type: value === 3 ? 'made3' : 'made2', playerId: shooter.p.id, otherId: passer?.p.id, shot: type, clock });
}

function freeThrows(shooter: OnCourt, n: number, rng: Rng, sideIdx: 0 | 1, emit: Emit, clock: number, O: OnCourt[], D: OnCourt[]): number {
  let pts = 0;
  const p = clamp(0.4 + shooter.p.attrs.ft * 0.0058, 0.4, 0.92);
  let lastMade = true;
  for (let i = 0; i < n; i++) {
    shooter.stats.fta += 1;
    lastMade = rng.chance(p);
    if (lastMade) {
      shooter.stats.ftm += 1;
      shooter.stats.pts += 1;
      pts += 1;
    }
    emit({ side: sideIdx, type: lastMade ? 'ft' : 'ftMiss', playerId: shooter.p.id, clock });
  }
  if (!lastMade) {
    // Rebound on missed last free throw; offence rarely gets it, and play stops there either way.
    rebound(O, D, sideIdx, rng, emit, clock, 0.45);
  }
  return pts;
}

/** Returns true if the offence got the rebound. */
function rebound(O: OnCourt[], D: OnCourt[], sideIdx: 0 | 1, rng: Rng, emit: Emit, clock: number, offFactor: number): boolean {
  // One rebounding attribute; it counts a little less on the offensive glass.
  const orb = avgAttr(O, (p) => reboundPower(p) * 0.92);
  const drb = avgAttr(D, (p) => reboundPower(p));
  const pOff = clamp((0.27 + (orb - drb) * 0.005) * offFactor, 0.08, 0.42);
  if (rng.chance(pOff)) {
    const r = rng.weighted(O, (oc) => Math.pow(Math.max(5, reboundPower(oc.p)), 2));
    r.stats.orb += 1;
    emit({ side: sideIdx, type: 'oreb', playerId: r.p.id, clock });
    return true;
  }
  const r = rng.weighted(D, (oc) => Math.pow(Math.max(5, reboundPower(oc.p)), 2));
  r.stats.drb += 1;
  emit({ side: (1 - sideIdx) as 0 | 1, type: 'dreb', playerId: r.p.id, clock });
  return false;
}
