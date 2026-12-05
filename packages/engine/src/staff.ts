import { Rng, clamp, hash01 } from './rng.js';
import type { AttributeKey, League, Player, Team } from './types.js';
import { ATTRIBUTE_GROUPS } from './types.js';
import { FIRST_NAMES, LAST_NAMES } from './names.js';

/*
 * Staff, training and team chemistry.
 *
 * Phase 0 keeps everything optional: a club without staff, training settings
 * or chemistry gets neutral values (skill 50, normal load, facility level 5,
 * chemistry 50), so results stay the same as before. The game server fills
 * these in when the staff market and training screens exist.
 */

export type StaffRole =
  | 'headCoach'
  | 'assistantOffense'
  | 'assistantDefense'
  | 'shootingCoach'
  | 'bigMenCoach'
  | 'fitnessCoach'
  | 'medic'
  | 'academyHead'
  | 'youthCoach'
  | 'scout';

export const STAFF_ROLES: readonly StaffRole[] = [
  'headCoach',
  'assistantOffense',
  'assistantDefense',
  'shootingCoach',
  'bigMenCoach',
  'fitnessCoach',
  'medic',
  'academyHead',
  'youthCoach',
  'scout',
];

export interface StaffMember {
  id: string;
  firstName: string;
  lastName: string;
  age: number;
  role: StaffRole;
  /** 1..100, the one number that matters for the role. */
  skill: number;
  /** HIDDEN ceiling the skill grows towards while young. */
  potential: number;
  /** 0..100, how well known; drives wage demands and who accepts offers. */
  reputation: number;
  salary: number;
  contractYears: number;
  teamId: string | null;
  /** Set when a retired player became staff. */
  formerPlayerId?: string;
  /** Season of the last training course (one per season). */
  courseSeason?: number;
  /** Coaching licence 0..3 (C, B, A, Pro); missing = worked out from skill. */
  licence?: number;
  /** Experience towards the next skill point (from game days). */
  xp?: number;
  /** Game days left on a licence course (works at reduced strength meanwhile). */
  courseDaysLeft?: number;
  /** Head coach's speciality; missing = worked out from his id. */
  specialty?: CoachSpecialty;
}

export type CoachSpecialty = 'offense' | 'defense' | 'physical' | 'development';
export const COACH_SPECIALTIES: readonly CoachSpecialty[] = ['offense', 'defense', 'physical', 'development'];

/** Licence names and the highest skill each allows. */
export const LICENCE_NAMES = ['C', 'B', 'A', 'Pro'] as const;
export const LICENCE_CAP = [60, 72, 85, 99] as const;
/** Cost and game days of the course that gives licence i (index 0 is never bought). */
export const LICENCE_COURSE: readonly { cost: number; days: number }[] = [
  { cost: 0, days: 0 },
  { cost: 40_000, days: 3 },
  { cost: 90_000, days: 4 },
  { cost: 180_000, days: 6 },
];
/** Skill needed (below the current cap) before the next licence course. */
export const LICENCE_READY_GAP = 6;
/** Game-day experience needed for one skill point. */
export const XP_PER_POINT = 15;

export function licenceOf(s: StaffMember): number {
  if (s.licence !== undefined) return s.licence;
  const i = LICENCE_CAP.findIndex((c) => s.skill <= c);
  return i < 0 ? 3 : i;
}

export function licenceCap(s: StaffMember): number {
  return LICENCE_CAP[licenceOf(s)] as number;
}

/** Can start the next licence course now. */
export function licenceReady(s: StaffMember): boolean {
  const l = licenceOf(s);
  return l < 3 && !s.courseDaysLeft && s.skill >= licenceCap(s) - LICENCE_READY_GAP;
}

export function specialtyOf(s: StaffMember): CoachSpecialty {
  return s.specialty ?? (COACH_SPECIALTIES[Math.floor(hash01(s.id, 'specialty') * COACH_SPECIALTIES.length)] as CoachSpecialty);
}

/** Skill that counts today: a coach away on a licence course works at three quarters. */
export function effectiveSkill(s: StaffMember): number {
  return s.courseDaysLeft ? s.skill * 0.75 : s.skill;
}

/** One game day of experience; returns true when it turned into a skill point. */
export function gainStaffXp(s: StaffMember, amount = 1): boolean {
  s.xp = (s.xp ?? 0) + amount;
  if (s.xp < XP_PER_POINT) return false;
  s.xp -= XP_PER_POINT;
  // Experience lifts skill up to the licence cap and a little past natural talent.
  if (s.skill >= Math.min(licenceCap(s), s.potential + 5)) return false;
  s.skill += 1;
  return true;
}

/** Count down a licence course; returns true on the day it is finished. */
export function tickLicenceCourse(s: StaffMember): boolean {
  if (!s.courseDaysLeft) return false;
  s.courseDaysLeft -= 1;
  if (s.courseDaysLeft > 0) return false;
  s.licence = Math.min(3, licenceOf(s) + 1);
  s.potential = Math.min(99, s.potential + 4);
  s.reputation = Math.min(100, s.reputation + 5);
  return true;
}

export type TrainingLoad = 'light' | 'normal' | 'hard';
export type TrainingFocus = 'balanced' | 'physical' | 'shooting' | 'playmaking' | 'defense' | 'rebounding';

export interface TeamTraining {
  load: TrainingLoad;
  focus: TrainingFocus;
  /** 1..10 training centre; 5 is an ordinary gym. */
  facilityLevel: number;
  /** Per-player focus that overrides the team focus. */
  playerFocus?: Record<string, TrainingFocus>;
  /** Per-player load that overrides the team load ('rest' = recovery only). */
  playerLoad?: Record<string, PlayerLoad>;
}

export type PlayerLoad = TrainingLoad | 'rest';

export const DEFAULT_TRAINING: TeamTraining = { load: 'normal', focus: 'balanced', facilityLevel: 5 };
export const NEUTRAL_SKILL = 50;
export const NEUTRAL_CHEMISTRY = 50;

/** Which assistant coach develops which attribute group. */
const GROUP_COACH: Record<Exclude<TrainingFocus, 'balanced'>, StaffRole> = {
  physical: 'fitnessCoach',
  shooting: 'shootingCoach',
  playmaking: 'assistantOffense',
  defense: 'assistantDefense',
  rebounding: 'bigMenCoach',
};

export interface ProgressionMods {
  /** Added to the growth multiplier of young players (0 = neutral). */
  growth: number;
  /** Multiplies age decline of physical attributes (1 = neutral). */
  physicalDecline: number;
  /** Extra yearly attribute points for the focus group, taken evenly from the others. */
  focus: TrainingFocus;
  focusStrength: number;
}

export const NEUTRAL_MODS: ProgressionMods = { growth: 0, physicalDecline: 1, focus: 'balanced', focusStrength: 0 };

export interface InjuryMods {
  /** Multiplies the chance of an injury. */
  chance: number;
  /** Multiplies the length of an injury. */
  length: number;
}

/** Best skill on the club's staff for a role, or neutral 50 if nobody holds it. */
export function staffSkill(league: League, team: Team | undefined, role: StaffRole): number {
  if (!team?.staff || !league.staff) return NEUTRAL_SKILL;
  let best = -1;
  for (const id of team.staff) {
    const s = league.staff[id];
    if (s && s.role === role && effectiveSkill(s) > best) best = effectiveSkill(s);
  }
  return best < 0 ? NEUTRAL_SKILL : best;
}

/** The club's best staff member in a role, if any. */
export function staffMember(league: League, team: Team | undefined, role: StaffRole): StaffMember | undefined {
  if (!team?.staff || !league.staff) return undefined;
  let best: StaffMember | undefined;
  for (const id of team.staff) {
    const s = league.staff[id];
    if (s && s.role === role && (!best || effectiveSkill(s) > effectiveSkill(best))) best = s;
  }
  return best;
}

/** Which team focuses a head coach's speciality boosts. */
export const SPECIALTY_FOCUS: Record<CoachSpecialty, readonly TrainingFocus[]> = {
  offense: ['shooting', 'playmaking'],
  defense: ['defense', 'rebounding'],
  physical: ['physical'],
  development: [],
};

export function trainingOf(team: Team | undefined): TeamTraining {
  return team?.training ?? DEFAULT_TRAINING;
}

/** Development modifiers for one player from staff, load, focus and facilities. */
export function progressionMods(league: League, team: Team | undefined, p: Player): ProgressionMods {
  if (!team || (!team.staff && !team.training)) return NEUTRAL_MODS;
  const t = trainingOf(team);
  const academy = p.status === 'academy';
  const focus = t.playerFocus?.[p.id] ?? t.focus;
  const lead = academy ? staffSkill(league, team, 'academyHead') : staffSkill(league, team, 'headCoach');
  const group = academy ? staffSkill(league, team, 'youthCoach') : focus === 'balanced' ? NEUTRAL_SKILL : staffSkill(league, team, GROUP_COACH[focus]);
  const load = playerLoadOf(team, p.id);
  const loadGrowth = load === 'hard' ? 0.08 : load === 'light' ? -0.08 : load === 'rest' ? -0.25 : 0;
  const growth = (lead - 50) * 0.002 + (group - 50) * 0.003 + loadGrowth + (t.facilityLevel - 5) * 0.015;
  const fitness = staffSkill(league, team, 'fitnessCoach');
  // Head coach speciality: a matching focus works better; 'development' helps the young, 'physical' slows decline.
  const head = academy ? undefined : staffMember(league, team, 'headCoach');
  const spec = head ? specialtyOf(head) : null;
  const specFocus = spec !== null && SPECIALTY_FOCUS[spec].includes(focus) ? 0.15 : 0;
  const specGrowth = spec === 'development' && p.age <= 23 ? 0.03 : 0;
  const specDecline = spec === 'physical' ? 0.95 : 1;
  return {
    growth: clamp(growth + specGrowth, -0.3, 0.35),
    physicalDecline: clamp((1 - (fitness - 50) * 0.004) * specDecline, 0.75, 1.2),
    focus,
    focusStrength: focus === 'balanced' ? 0 : 0.6 + (group - 50) * 0.01 + specFocus,
  };
}

/** A player's own load, or the team's. */
export function playerLoadOf(team: Team | undefined, playerId: string): PlayerLoad {
  const t = trainingOf(team);
  return t.playerLoad?.[playerId] ?? t.load;
}

const LOAD_INJURY: Record<PlayerLoad, number> = { rest: 0.6, light: 0.8, normal: 1, hard: 1.3 };

/** Injury risk from training load, fitness coach and medics. */
export function injuryMods(league: League, team: Team | undefined, playerId?: string): InjuryMods {
  if (!team || (!team.staff && !team.training)) return { chance: 1, length: 1 };
  const load = LOAD_INJURY[playerId ? playerLoadOf(team, playerId) : trainingOf(team).load];
  const fitness = staffSkill(league, team, 'fitnessCoach');
  const medic = staffSkill(league, team, 'medic');
  return {
    chance: clamp(load * (1 - (fitness - 50) * 0.005), 0.5, 1.8),
    length: clamp(1 - (medic - 50) * 0.008, 0.6, 1.4),
  };
}

/** Attribute keys of a training focus group (empty for balanced). */
export function focusKeys(focus: TrainingFocus): readonly AttributeKey[] {
  return focus === 'balanced' ? [] : (ATTRIBUTE_GROUPS[focus] ?? []);
}

/** 0..100 chemistry, or neutral if the club has none yet. */
export function chemistryOf(team: Team | undefined): number {
  return team?.chemistry ?? NEUTRAL_CHEMISTRY;
}

/**
 * Chemistry moves towards a target set by roster stability (share of
 * minutes from players who were at the club last season) and the head coach.
 * Call once per weekly step; returns the new value.
 */
export function updateChemistry(league: League, team: Team, stableShare: number): number {
  const coach = staffSkill(league, team, 'headCoach');
  const target = clamp(30 + stableShare * 50 + (coach - 50) * 0.3, 0, 100);
  const cur = chemistryOf(team);
  team.chemistry = Math.round((cur + (target - cur) * 0.25) * 10) / 10;
  return team.chemistry;
}

/** Shooting edge in a match from chemistry: about ±2 % at the extremes. */
export function chemistryEdge(chemistry: number): number {
  return (chemistry - NEUTRAL_CHEMISTRY) * 0.0004;
}

// ---------------------------------------------------------------------------
// Staff people
// ---------------------------------------------------------------------------

export function staffFairSalary(skill: number, reputation: number): number {
  return Math.round((25_000 * Math.pow(1.045, skill - 40) * (0.85 + reputation / 330)) / 1000) * 1000;
}

/** A new staff member for the hiring pool. quality is 0..1. */
export function generateStaff(league: Pick<League, 'nextId'>, rng: Rng, role: StaffRole, quality = 0.5): StaffMember {
  const age = rng.int(30, 62);
  const skill = Math.round(clamp(rng.normal(30 + quality * 45, 9), 10, 95));
  const potential = Math.round(clamp(age < 45 ? skill + Math.abs(rng.normal(6, 6)) : skill, skill, 99));
  const reputation = Math.round(clamp(skill * 0.7 + (age - 30) * 0.6 + rng.normal(0, 8), 0, 100));
  return {
    id: `s${league.nextId++}`,
    firstName: rng.pick(FIRST_NAMES),
    lastName: rng.pick(LAST_NAMES),
    age,
    role,
    skill,
    potential,
    reputation,
    salary: staffFairSalary(skill, reputation),
    contractYears: 0,
    teamId: null,
  };
}

/** Best role for a retired player and the starting skill there. */
export function staffFromRetiredPlayer(league: Pick<League, 'nextId'>, p: Player, role?: StaffRole): StaffMember {
  const a = p.attrs;
  const iq = (a.offIq + a.defIq) / 2;
  const options: [StaffRole, number][] = [
    ['headCoach', iq * 0.6 + p.traits.leadership * 30],
    ['assistantOffense', (a.offIq + a.passing) / 2 * 0.75],
    ['assistantDefense', (a.defIq + a.perimDef) / 2 * 0.75],
    ['shootingCoach', (a.three + a.mid + a.ft) / 3 * 0.75],
    ['bigMenCoach', (a.inside + a.rebound + a.intDef) / 3 * 0.75],
    ['youthCoach', iq * 0.5 + p.traits.workEthic * 25],
  ];
  const pick = role ? (options.find((o) => o[0] === role) ?? [role, iq * 0.5]) : options.reduce((b, o) => (o[1] > b[1] ? o : b));
  const skill = Math.round(clamp(pick[1], 15, 75));
  return {
    id: `s${league.nextId++}`,
    firstName: p.firstName,
    lastName: p.lastName,
    age: p.age,
    role: pick[0],
    skill,
    // Former players start low and can grow a lot: they learn the job.
    potential: Math.round(clamp(skill + 10 + p.traits.workEthic * 20, skill, 95)),
    reputation: Math.round(clamp(p.popularity * 0.8, 0, 100)),
    salary: staffFairSalary(skill, p.popularity),
    contractYears: 0,
    teamId: null,
    formerPlayerId: p.id,
  };
}

/** One year for a staff member: young staff learn, old staff slip. */
export function developStaff(s: StaffMember, rng: Rng): void {
  let d: number;
  if (s.age < 45) d = (s.potential - s.skill) * 0.25 + rng.normal(0.5, 1.5);
  else if (s.age < 60) d = rng.normal(0, 1);
  else d = rng.normal(-1.2, 1.2);
  // Natural growth stops at the licence cap; a course opens the next level.
  s.skill = Math.round(clamp(s.skill + d, 1, Math.max(Math.min(s.potential, licenceCap(s)), s.skill)));
  s.age += 1;
}

/** Share of this season's minutes played by players who were at the club last season too. */
export function stableMinutesShare(league: League, team: Team): number {
  let total = 0;
  let stable = 0;
  for (const id of team.rotation) {
    const p = league.players[id];
    if (!p || p.teamId !== team.id) continue;
    total += p.stats.min;
    const last = p.history[p.history.length - 1];
    if (last && last.teamId === team.id) stable += p.stats.min;
  }
  return total > 0 ? stable / total : 0.5;
}

/** Off-season for staff: everyone ages and develops, contracts run down. */
export function staffOffseason(league: League, rng: Rng): void {
  if (!league.staff) return;
  for (const s of Object.values(league.staff)) {
    developStaff(s, rng);
    if (s.teamId && s.contractYears > 0) {
      s.contractYears -= 1;
      if (s.contractYears === 0) {
        const team = league.teams.find((t) => t.id === s.teamId);
        if (team?.staff) team.staff = team.staff.filter((id) => id !== s.id);
        s.teamId = null;
      }
    }
  }
}
