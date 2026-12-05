import { Rng, clamp } from '../rng.js';
import type { Player, Position, StatLine, Tactics, Team } from '../types.js';
import { POSITIONS } from '../types.js';
import { RULES } from '../constants.js';
import { emptyStats } from '../stats.js';
import { finishing, heightRating, offensiveRating, positionDistance } from '../ratings.js';

export interface MatchTeamInput {
  team: Team;
  /** Healthy players in rotation order (0-4 starters). */
  players: Player[];
  tactics: Tactics;
}

export type MatchEventType = 'made2' | 'made3' | 'miss2' | 'miss3' | 'ft' | 'ftMiss' | 'turnover' | 'steal' | 'block' | 'oreb' | 'dreb' | 'foul' | 'sub' | 'periodEnd';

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
  log?: boolean;
  /** Late-game: stars stay on the floor in close games. */
  clutch?: boolean;
}

interface OnCourt {
  p: Player;
  stats: StatLine;
  energy: number;
  fouls: number;
  rotIndex: number;
}

interface Side {
  input: MatchTeamInput;
  /** "Form of the day": small random shooting boost or slump for the whole team. */
  form: number;
  roster: OnCourt[];
  slots: OnCourt[]; // 5 players on court, slot i ~ POSITIONS[i]
  teamFoulsPeriod: number;
}

const PACE_SECONDS: Record<Tactics['pace'], number> = { slow: 19.6, normal: 18.0, fast: 16.4 };

const ENERGY_DRAIN = 0.00062;
const ENERGY_RECOVER = 0.0008;
const SUB_OUT_ENERGY = 0.8;
const SUB_IN_ENERGY = 0.93;

export function simulateMatch(a: MatchTeamInput, b: MatchTeamInput, rng: Rng, opts: MatchOptions = {}): MatchResult {
  const sides: [Side, Side] = [makeSide(a), makeSide(b)];
  for (const s of sides) s.form = rng.normal(0, 0.022);
  const home = opts.home === undefined ? 0 : opts.home;
  const score: [number, number] = [0, 0];
  const periods: [number, number][] = [];
  const events: MatchEvent[] = [];
  const possessions: [number, number] = [0, 0];
  const log = opts.log ?? false;
  let period = 0;
  let offense: 0 | 1 = rng.chance(0.5) ? 0 : 1;
  const firstPossession = offense;

  const emit = (e: Omit<MatchEvent, 'score' | 'period'>) => {
    if (log) events.push({ ...e, period: period + 1, score: [score[0], score[1]] });
  };

  while (true) {
    const isOt = period >= 4;
    let clock: number = isOt ? RULES.overtimeSeconds : RULES.quarterSeconds;
    const before: [number, number] = [score[0], score[1]];
    sides[0].teamFoulsPeriod = 0;
    sides[1].teamFoulsPeriod = 0;
    // Alternate first possession by quarter.
    offense = (period % 2 === 0 ? firstPossession : 1 - firstPossession) as 0 | 1;

    while (clock > 0) {
      const late = period >= 3 && clock < 240 && Math.abs(score[0] - score[1]) <= 10;
      for (const s of sides) substitutions(s, late, emit, clock);

      const off = sides[offense];
      const def = sides[1 - offense] as Side;
      const meanLen = (PACE_SECONDS[off.input.tactics.pace] + PACE_SECONDS[def.input.tactics.pace]) / 2;
      let length = clamp(rng.normal(meanLen, 4.5), 4, 24);
      if (clock < 24 && clock - length < 0) length = clock;
      const elapsed = Math.min(length, clock);
      clock -= elapsed;
      possessions[offense] += 1;

      const pts = runPossession(off, def, offense, rng, home === offense, emit, clock, late);
      score[offense] += pts;
      for (const oc of off.slots) oc.stats.pm += pts;
      for (const oc of def.slots) oc.stats.pm -= pts;

      // Time and fatigue.
      for (const s of sides) tick(s, elapsed);
      offense = (1 - offense) as 0 | 1;
    }
    periods.push([score[0] - before[0], score[1] - before[1]]);
    emit({ side: 0, type: 'periodEnd', clock: 0 });
    period += 1;
    if (period >= 4 && score[0] !== score[1]) break;
    if (period >= 12) break; // safety net; practically unreachable
  }

  const box: [Record<string, StatLine>, Record<string, StatLine>] = [{}, {}];
  sides.forEach((s, i) => {
    for (const oc of s.roster) {
      if (oc.stats.min > 0) {
        oc.stats.min = Math.round(oc.stats.min / 6) / 10; // seconds -> minutes, 0.1 precision
        oc.stats.gp = 1;
      }
      box[i as 0 | 1][oc.p.id] = oc.stats;
    }
  });
  return { score, periods, overtimes: Math.max(0, period - 4), box, possessions, events };
}

function makeSide(input: MatchTeamInput): Side {
  const roster = input.players.map((p, i) => ({ p, stats: emptyStats(), energy: 1, fouls: 0, rotIndex: i }));
  const slots = roster.slice(0, 5);
  for (const s of slots) s.stats.gs = 1;
  return { input, roster, slots, teamFoulsPeriod: 0, form: 0 };
}

function tick(s: Side, seconds: number): void {
  const onCourt = new Set(s.slots);
  for (const oc of s.roster) {
    if (onCourt.has(oc)) {
      oc.stats.min += seconds;
      const drain = ENERGY_DRAIN * (1.35 - oc.p.attrs.stamina / 100);
      oc.energy = Math.max(0.3, oc.energy - drain * seconds);
    } else {
      oc.energy = Math.min(1, oc.energy + ENERGY_RECOVER * seconds);
    }
  }
}

function available(s: Side, oc: OnCourt): boolean {
  return oc.fouls < RULES.foulOut && !s.slots.includes(oc);
}

function substitutions(s: Side, late: boolean, emit: (e: Omit<MatchEvent, 'score' | 'period'>) => void, clock: number): void {
  const rotationLimit = Math.max(RULES.rotationSize, 0);
  for (let i = 0; i < 5; i++) {
    const cur = s.slots[i] as OnCourt;
    const slotPos = POSITIONS[i] as Position;
    const fouledOut = cur.fouls >= RULES.foulOut;
    const tired = cur.energy < (late ? 0.55 : SUB_OUT_ENERGY);
    // Foul trouble: sit starters with 4 fouls until late.
    const foulTrouble = !late && cur.fouls >= 4 && cur.rotIndex < 5;

    // Bring a rested better player back.
    const better = s.roster.find(
      (oc) => available(s, oc) && oc.rotIndex < cur.rotIndex && oc.energy >= (late ? 0.75 : 0.95) && positionDistance(oc.p.position, slotPos) <= 1 && !(oc.fouls >= 4 && !late && oc.rotIndex < 5),
    );
    if (better && !fouledOut && !tired) {
      swap(s, i, better, emit, clock);
      continue;
    }
    if (!fouledOut && !tired && !foulTrouble) continue;

    const candidates = s.roster.filter(
      (oc) => available(s, oc) && (oc.rotIndex < rotationLimit || fouledOut) && oc.energy >= (fouledOut ? 0 : SUB_IN_ENERGY) && !(oc.fouls >= 4 && !late),
    );
    if (candidates.length === 0) {
      if (fouledOut) {
        const any = s.roster.filter((oc) => available(s, oc));
        if (any.length > 0) swap(s, i, any[0] as OnCourt, emit, clock);
      }
      continue;
    }
    candidates.sort((x, y) => subScore(y, slotPos) - subScore(x, slotPos));
    swap(s, i, candidates[0] as OnCourt, emit, clock);
  }
}

function subScore(oc: OnCourt, pos: Position): number {
  return oc.p.ovr - positionDistance(oc.p.position, pos) * 6 - oc.rotIndex * 0.8 + oc.energy * 10;
}

function swap(s: Side, slot: number, incoming: OnCourt, emit: (e: Omit<MatchEvent, 'score' | 'period'>) => void, clock: number): void {
  const out = s.slots[slot] as OnCourt;
  s.slots[slot] = incoming;
  emit({ side: 0, type: 'sub', playerId: incoming.p.id, otherId: out.p.id, clock });
}

function avgAttr(players: OnCourt[], f: (p: Player) => number): number {
  return players.reduce((sum, oc) => sum + f(oc.p), 0) / players.length;
}

/** Fatigue lowers effectiveness smoothly. */
function fatigueF(oc: OnCourt): number {
  return 0.86 + 0.14 * oc.energy;
}

function runPossession(
  off: Side,
  def: Side,
  sideIdx: 0 | 1,
  rng: Rng,
  isHome: boolean,
  emit: (e: Omit<MatchEvent, 'score' | 'period'>) => void,
  clock: number,
  clutch: boolean,
): number {
  const O = off.slots;
  const D = def.slots;
  const offT = off.input.tactics;
  const defT = def.input.tactics;

  // 1) Turnover?
  const handle = avgAttr(O, (p) => (p.attrs.handling + p.attrs.passing + p.attrs.offIq) / 3);
  const pressure = avgAttr(D, (p) => (p.attrs.steal + p.attrs.perimDef + p.attrs.defIq) / 3);
  const leader = Math.max(...O.map((oc) => oc.p.traits.leadership));
  let tovP = 0.155 - leader * 0.01 + (pressure - handle) * 0.0022 + (offT.pace === 'fast' ? 0.01 : 0) + (defT.defense === 'zone' ? -0.008 : 0);
  tovP = clamp(tovP, 0.06, 0.22);
  if (rng.chance(tovP)) {
    const loser = rng.weighted(O, (oc) => usage(oc) * (115 - oc.p.attrs.handling));
    loser.stats.tov += 1;
    if (rng.chance(0.55)) {
      const stealer = rng.weighted(D, (oc) => Math.pow(oc.p.attrs.steal, 2));
      stealer.stats.stl += 1;
      emit({ side: (1 - sideIdx) as 0 | 1, type: 'steal', playerId: stealer.p.id, otherId: loser.p.id, clock });
    } else {
      emit({ side: sideIdx, type: 'turnover', playerId: loser.p.id, clock });
    }
    return 0;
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
      return freeThrows(shooter, 2, rng, sideIdx, emit, clock, off, def);
    }
  }

  // 3) Shot attempts (offensive rebounds keep the possession alive).
  let points = 0;
  for (let attempt = 0; attempt < 4; attempt++) {
    const shooter = rng.weighted(O, (oc) => usage(oc));
    const type = chooseShot(shooter.p, offT, rng);
    const slot = O.indexOf(shooter);
    const matchup = D[slot] as OnCourt;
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
    if (type === 'three') {
      const d = defending(matchup, 'perim') - (zone ? 4 : 0);
      p = 0.32 + (a.three - 50) * 0.003 - (d - 50) * 0.0026;
      foulP = 0.016;
      blockP = 0.008;
    } else if (type === 'mid') {
      const d = defending(matchup, 'perim');
      p = 0.39 + (a.mid - 50) * 0.003 - (d - 50) * 0.0026;
      foulP = 0.07;
      blockP = 0.03;
    } else {
      const d = (defending(matchup, 'int') + defending(rimProtector, 'int')) / 2 + (zone ? 3 : 0);
      const size = (heightRating(shooter.p.heightCm, shooter.p.wingspanCm) - 50) * 0.0007 + (a.strength - matchup.p.attrs.strength) * 0.0006;
      p = 0.54 + (finishing(a) - 50) * 0.0034 - (d - 50) * 0.003 + size;
      foulP = 0.25;
      blockP = 0.07 * (rimProtector.p.attrs.block / 55);
    }
    p *= fatigueF(shooter);
    p += (a.offIq - 50) * 0.0006;
    if (clutch) p += (shooter.p.traits.composure - 0.5) * 0.05;
    if (assisted) p += 0.025;
    if (isHome) p += 0.02;
    p += off.form;
    p = clamp(p, 0.12, 0.82);

    const value = type === 'three' ? 3 : 2;
    const fouled = rng.chance(foulP);
    if (fouled) {
      const fouler = type === 'inside' && rng.chance(0.4) ? rimProtector : matchup;
      fouler.fouls += 1;
      fouler.stats.pf += 1;
      def.teamFoulsPeriod += 1;
      emit({ side: (1 - sideIdx) as 0 | 1, type: 'foul', playerId: fouler.p.id, clock });
      // Shooting fouls lower make chance (contact).
      const made = rng.chance(p * 0.55);
      if (made) {
        recordMake(shooter, type, value, assisted ? passer : null, sideIdx, emit, clock);
        return points + value + freeThrows(shooter, 1, rng, sideIdx, emit, clock, off, def, true);
      }
      // A missed shot on a foul does not count as a field-goal attempt.
      return points + freeThrows(shooter, value, rng, sideIdx, emit, clock, off, def);
    }

    if (rng.chance(p)) {
      recordMake(shooter, type, value, assisted ? passer : null, sideIdx, emit, clock);
      return points + value;
    }
    shooter.stats.fga += 1;
    if (type === 'three') shooter.stats.tpa += 1;
    // Miss (maybe blocked).
    if (rng.chance(blockP / Math.max(0.2, 1 - p))) {
      const blocker = type === 'inside' && rng.chance(0.6) ? rimProtector : rng.weighted(D, (oc) => Math.pow(oc.p.attrs.block, 2));
      blocker.stats.blk += 1;
      emit({ side: (1 - sideIdx) as 0 | 1, type: 'block', playerId: blocker.p.id, otherId: shooter.p.id, clock });
    }
    emit({ side: sideIdx, type: value === 3 ? 'miss3' : 'miss2', playerId: shooter.p.id, shot: type, clock });
    if (!rebound(off, def, sideIdx, rng, emit, clock, type === 'three' ? 0.92 : 1)) return points;
  }
  return points;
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

function chooseShot(p: Player, t: Tactics, rng: Rng): ShotType {
  const a = p.attrs;
  const wThree = Math.pow(a.three / 50, 2.4) * 0.3 * (t.focus === 'three' ? 1.35 : t.focus === 'inside' ? 0.8 : 1);
  const wMid = Math.pow(a.mid / 50, 2) * 0.2;
  const wInside = Math.pow(finishing(a) / 50, 2) * 0.42 * (t.focus === 'inside' ? 1.3 : t.focus === 'three' ? 0.85 : 1);
  const i = rng.weightedIndex([wThree, wMid, wInside]);
  return i === 0 ? 'three' : i === 1 ? 'mid' : 'inside';
}

function recordMake(
  shooter: OnCourt,
  type: ShotType,
  value: number,
  passer: OnCourt | null,
  sideIdx: 0 | 1,
  emit: (e: Omit<MatchEvent, 'score' | 'period'>) => void,
  clock: number,
): void {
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

function freeThrows(
  shooter: OnCourt,
  n: number,
  rng: Rng,
  sideIdx: 0 | 1,
  emit: (e: Omit<MatchEvent, 'score' | 'period'>) => void,
  clock: number,
  off: Side,
  def: Side,
  andOne = false,
): number {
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
    rebound(off, def, sideIdx, rng, emit, clock, 0.45);
  }
  void andOne;
  return pts;
}

/** Returns true if the offence got the rebound. */
function rebound(
  off: Side,
  def: Side,
  sideIdx: 0 | 1,
  rng: Rng,
  emit: (e: Omit<MatchEvent, 'score' | 'period'>) => void,
  clock: number,
  offFactor: number,
): boolean {
  // One rebounding attribute; it counts a little less on the offensive glass.
  const orb = avgAttr(off.slots, (p) => reboundPower(p) * 0.92);
  const drb = avgAttr(def.slots, (p) => reboundPower(p));
  const pOff = clamp((0.27 + (orb - drb) * 0.005) * offFactor, 0.08, 0.42);
  if (rng.chance(pOff)) {
    const r = rng.weighted(off.slots, (oc) => Math.pow(Math.max(5, reboundPower(oc.p)), 2));
    r.stats.orb += 1;
    emit({ side: sideIdx, type: 'oreb', playerId: r.p.id, clock });
    return true;
  }
  const r = rng.weighted(def.slots, (oc) => Math.pow(Math.max(5, reboundPower(oc.p)), 2));
  r.stats.drb += 1;
  emit({ side: (1 - sideIdx) as 0 | 1, type: 'dreb', playerId: r.p.id, clock });
  return false;
}
