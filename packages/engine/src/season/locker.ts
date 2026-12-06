import { clamp, type Rng } from '../rng.js';
import { rosterOf } from '../ai/rotation.js';
import { addExpense } from '../finance.js';
import { moraleOf } from './honours.js';
import type { League, Player, Team } from '../types.js';

/*
 * Locker room (clubs run by people; AI clubs have none, so their results stay as before).
 *
 * - Bonds between team-mates (-100..100): seasons together, the same academy,
 *   similar age make friends; two players fighting for the same spot and two
 *   big egos make rivals. Events and choices add to it.
 * - Friends on court together play a little better, rivals a little worse.
 * - Leaders (the captain and natural leaders) calm the room after losses and
 *   help the young ones.
 * - Mood (0..100) follows morale, bonds and results. It moves chemistry and
 *   how well training works.
 * - Now and then something happens (late to training, a fight, a star wants a
 *   bigger role, the captain suggests a team dinner); the manager picks an answer.
 * - Very unhappy players complain to the press: fans' mood drops every game day
 *   until he is happier again.
 */

export type LockerEventKind = 'late' | 'fight' | 'role' | 'complaint' | 'dinner';
export type LockerChoice = 'fine' | 'talk' | 'ignore' | 'promise' | 'pay';

export const LOCKER_CHOICES: Record<LockerEventKind, LockerChoice[]> = {
  late: ['fine', 'talk', 'ignore'],
  fight: ['fine', 'talk', 'ignore'],
  role: ['promise', 'talk', 'ignore'],
  complaint: ['talk', 'fine', 'ignore'],
  dinner: ['pay', 'ignore'],
};

export interface LockerEvent {
  id: number;
  kind: LockerEventKind;
  a: string;
  b?: string;
  /** Game days left to answer (then it is ignored). */
  daysLeft: number;
}

export interface LockerLogEntry {
  season: number;
  round: number;
  kind: LockerEventKind;
  choice: LockerChoice;
  a: string;
  b?: string;
  /** Talks can fail. */
  failed?: boolean;
}

export interface LockerRoom {
  mood: number;
  /** Event-made changes to a pair's bond, key "a|b" (ids sorted). */
  extra: Record<string, number>;
  /** Added to every bond (team dinners, the room as a whole). */
  team: number;
  event?: LockerEvent;
  nextEventId: number;
  log: LockerLogEntry[];
  /** Players who complained to the press and are still unhappy. */
  complaining: string[];
  /** Last results, 1 = win (newest last). */
  results: number[];
  /** Mood after each game day (newest last), for the trend. */
  moodLog: number[];
}

export const LOCKER = {
  friend: 20,
  rival: -20,
  /** Shooting edge per bond point with a team-mate in the game squad (top 8). */
  edgePerBond: 0.000015,
  edgeMax: 0.006,
  /** Chemistry target moves by this per mood point away from 50. */
  chemistryPerMood: 0.25,
  /** Training growth per mood point away from 50 (±0.1 at the extremes). */
  growthPerMood: 0.002,
  eventChance: 0.16,
  eventDays: 2,
  complainMorale: 28,
  complainOver: 40,
  /** Fans' mood lost every game day per complaining player. */
  complainFans: 1.5,
  dinnerCost: 8_000,
  /** How fast the mood follows its target per game day. */
  follow: 0.3,
};

export function newLocker(): LockerRoom {
  return { mood: 55, extra: {}, team: 0, nextEventId: 1, log: [], complaining: [], results: [], moodLog: [] };
}

export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function pairHash(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

function seasonsTogether(a: Player, b: Player): number {
  const seasons = new Map(a.history.map((h) => [h.season, h.teamId]));
  let n = 0;
  for (const h of b.history) if (h.teamId && seasons.get(h.season) === h.teamId) n++;
  return n;
}

export interface BondParts {
  value: number;
  together: number;
  academy: boolean;
  age: boolean;
  spot: boolean;
  ego: boolean;
  events: number;
}

/** Bond between two team-mates, with the reasons. `spotRivals` = same position and close level among the top 10. */
export function bondParts(locker: LockerRoom, a: Player, b: Player, spotRivals: boolean): BondParts {
  const key = pairKey(a.id, b.id);
  const together = seasonsTogether(a, b);
  const academy = !!a.academyTeamId && a.academyTeamId === b.academyTeamId;
  const age = Math.abs(a.age - b.age) <= 3;
  const ego = a.traits.ambition > 0.72 && b.traits.ambition > 0.72;
  const events = locker.extra[key] ?? 0;
  const value =
    Math.min(30, together * 9) + (academy ? 15 : 0) + (age ? 8 : 0) - (spotRivals ? 22 : 0) - (ego ? 12 : 0) + (pairHash(key) - 0.5) * 72 + events + locker.team;
  return { value: Math.round(clamp(value, -100, 100)), together, academy, age, spot: spotRivals, ego, events };
}

/** The club's main players, best first (rotation order where set). */
function mainPlayers(league: League, team: Team, n = 10): Player[] {
  const roster = rosterOf(league, team.id);
  const byId = new Map(roster.map((p) => [p.id, p]));
  const ordered = team.rotation.map((id) => byId.get(id)).filter((p): p is Player => !!p);
  for (const p of roster.sort((x, y) => y.ovr - x.ovr)) if (!ordered.includes(p)) ordered.push(p);
  return ordered.slice(0, n);
}

function spotRivalSet(main: Player[]): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i < main.length; i++)
    for (let j = i + 1; j < main.length; j++) {
      const a = main[i]!;
      const b = main[j]!;
      if (a.position === b.position && Math.abs(a.ovr - b.ovr) <= 5) out.add(pairKey(a.id, b.id));
    }
  return out;
}

export interface Bond {
  a: string;
  b: string;
  parts: BondParts;
}

/** All bonds among the club's main players (top 10). */
export function lockerBonds(league: League, team: Team): Bond[] {
  const locker = team.locker;
  if (!locker) return [];
  const main = mainPlayers(league, team);
  const rivals = spotRivalSet(main);
  const out: Bond[] = [];
  for (let i = 0; i < main.length; i++)
    for (let j = i + 1; j < main.length; j++) {
      const a = main[i]!;
      const b = main[j]!;
      out.push({ a: a.id, b: b.id, parts: bondParts(locker, a, b, rivals.has(pairKey(a.id, b.id))) });
    }
  return out;
}

/** Extra shooting edges from bonds with the other players of the game squad's top 8. */
export function lockerEdges(league: League, team: Team, squad: Player[]): Record<string, number> | undefined {
  const locker = team.locker;
  if (!locker) return undefined;
  const top = squad.slice(0, 8);
  const rivals = spotRivalSet(top);
  const out: Record<string, number> = {};
  for (const p of top) {
    let sum = 0;
    for (const q of top) if (q !== p) sum += bondParts(locker, p, q, rivals.has(pairKey(p.id, q.id))).value;
    const e = clamp(sum * LOCKER.edgePerBond, -LOCKER.edgeMax, LOCKER.edgeMax);
    if (Math.abs(e) >= 0.0001) out[p.id] = Math.round(e * 10000) / 10000;
  }
  return out;
}

export function lockerChemistryShift(team: Team): number {
  return team.locker ? (team.locker.mood - 50) * LOCKER.chemistryPerMood : 0;
}

export function lockerGrowth(team: Team | undefined): number {
  return team?.locker ? (team.locker.mood - 50) * LOCKER.growthPerMood : 0;
}

/** Natural leaders: the captain and players with strong leadership. */
export function leadersOf(league: League, team: Team): Player[] {
  return rosterOf(league, team.id).filter((p) => p.id === team.captainId || p.traits.leadership >= 0.72);
}

function addMorale(p: Player | undefined, d: number): void {
  if (p) p.morale = Math.round(clamp(moraleOf(p) + d, 0, 100) * 10) / 10;
}

function addBond(locker: LockerRoom, a: string, b: string, d: number): void {
  const k = pairKey(a, b);
  locker.extra[k] = clamp((locker.extra[k] ?? 0) + d, -80, 80);
}

/** Where the mood is heading: morale, bonds, results, leaders, complaints. */
export function moodTarget(league: League, team: Team): number {
  const locker = team.locker!;
  const roster = rosterOf(league, team.id);
  if (roster.length === 0) return 50;
  const morale = roster.reduce((s, p) => s + moraleOf(p), 0) / roster.length;
  const bonds = lockerBonds(league, team);
  const bond = bonds.length ? bonds.reduce((s, b) => s + b.parts.value, 0) / bonds.length : 0;
  const res = locker.results.length ? locker.results.reduce((a, b) => a + b, 0) / locker.results.length : 0.5;
  const leaders = leadersOf(league, team).length;
  return clamp(morale * 0.5 + (50 + bond) * 0.2 + res * 100 * 0.2 + 5 + Math.min(6, leaders * 2) - locker.complaining.length * 5, 0, 100);
}

export interface LockerDayNews {
  newEvent?: LockerEvent;
  complained?: string[];
  autoIgnored?: LockerEvent;
}

/**
 * Once per game day for a club with a locker room (after its game, if it played).
 * `won` = null on a day without a game.
 */
export function lockerDay(league: League, team: Team, rng: Rng, won: boolean | null): LockerDayNews {
  const locker = (team.locker ??= newLocker());
  const out: LockerDayNews = {};
  const roster = rosterOf(league, team.id);
  const ids = new Set(roster.map((p) => p.id));
  if (won !== null) {
    locker.results = [...locker.results, won ? 1 : 0].slice(-6);
    // Leaders calm the room after a loss and look after the young ones.
    if (!won) {
      const leaders = leadersOf(league, team).filter((p) => p.injuryGames === 0 || p.id === team.captainId);
      const calm = Math.min(2.5, leaders.reduce((s, p) => s + 0.4 + p.traits.leadership * 0.8, 0));
      if (calm > 0) for (const p of roster) addMorale(p, calm * (p.age <= 21 ? 1.3 : 1));
    }
  }
  // Unanswered events: after a while nobody answers, which counts as ignoring.
  if (locker.event) {
    if (!ids.has(locker.event.a) || (locker.event.b && !ids.has(locker.event.b))) delete locker.event;
    else if (won !== null && --locker.event.daysLeft <= 0) {
      out.autoIgnored = locker.event;
      applyChoice(league, team, 'ignore', rng);
    }
  }
  // Complaints to the press.
  locker.complaining = locker.complaining.filter((id) => ids.has(id) && moraleOf(league.players[id]!) < LOCKER.complainOver);
  const unhappy = roster.filter((p) => moraleOf(p) < LOCKER.complainMorale && !locker.complaining.includes(p.id));
  for (const p of unhappy) {
    if (rng.chance(0.35 + p.traits.ambition * 0.3)) {
      locker.complaining.push(p.id);
      (out.complained ??= []).push(p.id);
    }
  }
  if (locker.complaining.length) team.finances.mood = clamp(team.finances.mood - LOCKER.complainFans * locker.complaining.length, 0, 100);

  // Something happens now and then (more often when the mood is bad).
  if (!locker.event && won !== null && roster.length >= 5) {
    const chance = LOCKER.eventChance * (locker.mood < 35 ? 1.6 : locker.mood > 70 ? 0.8 : 1);
    if (rng.chance(chance)) {
      const ev = pickEvent(league, team, rng);
      if (ev) {
        locker.event = ev;
        out.newEvent = ev;
      }
    }
  }
  const target = moodTarget(league, team);
  locker.mood = Math.round((locker.mood + (target - locker.mood) * LOCKER.follow) * 10) / 10;
  if (won !== null) locker.moodLog = [...locker.moodLog, locker.mood].slice(-14);
  return out;
}

function pickEvent(league: League, team: Team, rng: Rng): LockerEvent | undefined {
  const locker = team.locker!;
  const main = mainPlayers(league, team);
  const options: LockerEvent[] = [];
  const id = locker.nextEventId;
  const mk = (kind: LockerEventKind, a: string, b?: string): LockerEvent => ({ id, kind, a, ...(b ? { b } : {}), daysLeft: LOCKER.eventDays });
  // A fight between the worst-matched pair.
  const bonds = lockerBonds(league, team).sort((x, y) => x.parts.value - y.parts.value);
  const worst = bonds[0];
  if (worst && worst.parts.value <= -15) options.push(mk('fight', worst.a, worst.b));
  // A good player who sits too much wants a bigger role.
  const byOvr = [...main].sort((a, b) => b.ovr - a.ovr).slice(0, 5);
  const benched = byOvr.find((p) => main.indexOf(p) >= 5 && p.traits.ambition > 0.4);
  if (benched) options.push(mk('role', benched.id));
  // Someone is late to training.
  const lateOne = main.length ? rng.pick(main) : undefined;
  if (lateOne) options.push(mk('late', lateOne.id));
  // A very unhappy player.
  const sad = main.filter((p) => moraleOf(p) < 35).sort((a, b) => moraleOf(a) - moraleOf(b))[0];
  if (sad) options.push(mk('complaint', sad.id));
  // The captain suggests a team dinner.
  const cap = team.captainId && main.some((p) => p.id === team.captainId) ? team.captainId : undefined;
  if (cap) options.push(mk('dinner', cap));
  if (options.length === 0) return undefined;
  locker.nextEventId += 1;
  return rng.pick(options);
}

export interface ChoiceOutcome {
  ok: boolean;
  reason?: string;
  failed?: boolean;
}

/** Answer the open event. */
export function applyChoice(league: League, team: Team, choice: LockerChoice, rng: Rng): ChoiceOutcome {
  const locker = team.locker;
  const ev = locker?.event;
  if (!locker || !ev) return { ok: false, reason: 'gone' };
  if (!LOCKER_CHOICES[ev.kind].includes(choice)) return { ok: false, reason: 'badChoice' };
  const a = league.players[ev.a];
  const b = ev.b ? league.players[ev.b] : undefined;
  const all = rosterOf(league, team.id);
  let failed = false;
  const moodNow = (d: number) => (locker.mood = clamp(locker.mood + d, 0, 100));
  switch (ev.kind) {
    case 'late':
      if (choice === 'fine') {
        addMorale(a, -6);
        moodNow(3);
      } else if (choice === 'talk') {
        addMorale(a, 2);
        moodNow(1);
      } else moodNow(-3);
      break;
    case 'fight':
      if (choice === 'fine') {
        addMorale(a, -5);
        addMorale(b, -5);
        if (b) addBond(locker, ev.a, ev.b!, 10);
        moodNow(2);
      } else if (choice === 'talk') {
        failed = !rng.chance(0.7);
        if (b) addBond(locker, ev.a, ev.b!, failed ? -5 : 22);
        moodNow(failed ? -1 : 3);
      } else {
        if (b) addBond(locker, ev.a, ev.b!, -15);
        moodNow(-4);
      }
      break;
    case 'role':
      if (choice === 'promise') {
        addMorale(a, 12);
        // The ones who play now are not amused.
        for (const p of all.filter((x) => x.position === a?.position && x.id !== ev.a)) {
          addMorale(p, -4);
          addBond(locker, ev.a, p.id, -6);
        }
      } else if (choice === 'talk') {
        failed = !rng.chance(a ? 0.85 - a.traits.ambition * 0.4 : 0.5);
        addMorale(a, failed ? -5 : 4);
      } else addMorale(a, -10);
      break;
    case 'complaint':
      if (choice === 'talk') {
        addMorale(a, 12);
        moodNow(2);
      } else if (choice === 'fine') {
        addMorale(a, -8);
        team.finances.mood = clamp(team.finances.mood - 2, 0, 100);
        moodNow(1);
      } else moodNow(-2);
      break;
    case 'dinner':
      if (choice === 'pay') {
        if (team.finances.cash < LOCKER.dinnerCost) return { ok: false, reason: 'cash' };
        addExpense(team, 'teamEvents', LOCKER.dinnerCost);
        locker.team = clamp(locker.team + 3, -20, 20);
        for (const p of all) addMorale(p, 2);
        moodNow(5);
      } else {
        addMorale(a, -3);
        moodNow(-1);
      }
      break;
  }
  locker.log = [{ season: league.season, round: league.round, kind: ev.kind, choice, a: ev.a, ...(ev.b ? { b: ev.b } : {}), ...(failed ? { failed } : {}) }, ...locker.log].slice(0, 10);
  delete locker.event;
  return { ok: true, ...(failed ? { failed } : {}) };
}
