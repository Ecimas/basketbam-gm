import { Rng, clamp, hash01 } from './rng.js';
import { lockerChemistryShift, lockerGrowth } from './season/locker.js';
import type { AttributeKey, League, Player, Position, Team } from './types.js';
import { ATTRIBUTE_GROUPS, POSITIONS } from './types.js';
import { computeOvr } from './ratings.js';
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
  /** Offered to other clubs for a loan. */
  loanListed?: boolean;
  /** Working at another club on loan until the season ends. */
  loan?: StaffLoan;
  /** Asking fee when the club offers him to other clubs (staff market). */
  listedFee?: number;
  /** In the club's staff academy (learning, not yet in a role). */
  trainee?: boolean;
  /** Head coach's speciality; missing = worked out from his id. */
  specialty?: CoachSpecialty;
}

export interface StaffLoan {
  /** Owner club (he goes back there when the season ends or when recalled). */
  fromTeamId: string;
  day: number;
  fee: number;
  /** Skill when the loan started (to show what he learned). */
  skillStart: number;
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
  /** Young player id -> veteran mentor id. */
  mentors?: Record<string, string>;
  /** Players learning a new position (progress 0..100 per training step). */
  retrain?: Record<string, { to: Position; progress: number }>;
  /** Training steps in a row on a hard load (players grumble from 3). */
  hardStreak?: Record<string, number>;
  /** Pre-season camp this season (level 1 = home, 2 = abroad). */
  camp?: { season: number; level: number };
}

/** A mentor must be at least this old, a mentee at most this old. */
export const MENTOR_MIN_AGE = 29;
export const MENTEE_MAX_AGE = 23;
/** Hard-load training steps in a row before a player grumbles. */
export const HARD_STREAK_LIMIT = 3;
/** Retraining progress per training step, by distance between positions (1 or 2). */
export const RETRAIN_STEP = [0, 25, 12] as const;
/** Pre-season camp: cost, instant chemistry and growth bonus for the season. */
export const CAMP_LEVELS: readonly { cost: number; chemistry: number; growth: number }[] = [
  { cost: 0, chemistry: 0, growth: 0 },
  { cost: 60_000, chemistry: 4, growth: 0.03 },
  { cost: 180_000, chemistry: 10, growth: 0.06 },
];
/** Camps are possible before this round. */
export const CAMP_LAST_ROUND = 3;

/** The mentor of a young player, if the pair is still valid. */
export function mentorOf(league: League, team: Team | undefined, p: Player): Player | undefined {
  const id = team?.training?.mentors?.[p.id];
  if (!id) return undefined;
  const m = league.players[id];
  if (!m || m.teamId !== team!.id || m.status !== 'roster' || p.age > MENTEE_MAX_AGE + 1) return undefined;
  return m;
}

/** Growth bonus from a mentor: more from a natural leader. */
export function mentorBonus(m: Player): number {
  return 0.02 + m.traits.leadership * 0.04;
}

/** Grumbling players (too long on a hard load) develop less. */
export function grumbling(team: Team | undefined, playerId: string): boolean {
  return (team?.training?.hardStreak?.[playerId] ?? 0) >= HARD_STREAK_LIMIT;
}

/**
 * After a training step: count hard-load streaks, move retraining along
 * (switching position when done) and drop mentor pairs that no longer exist.
 * Returns the ids of players who switched position.
 */
export function trainingStep(league: League, team: Team): string[] {
  const t = team.training;
  if (!t) return [];
  const switched: string[] = [];
  const roster = Object.values(league.players).filter((p) => p.teamId === team.id && p.status === 'roster');
  const ids = new Set(roster.map((p) => p.id));
  const streak: Record<string, number> = {};
  for (const p of roster) streak[p.id] = playerLoadOf(team, p.id) === 'hard' ? (t.hardStreak?.[p.id] ?? 0) + 1 : 0;
  t.hardStreak = streak;
  if (t.retrain) {
    const next: NonNullable<TeamTraining['retrain']> = {};
    for (const [id, r] of Object.entries(t.retrain)) {
      const p = league.players[id];
      if (!p || !ids.has(id) || p.position === r.to) continue;
      const dist = Math.abs(POSITIONS.indexOf(p.position) - POSITIONS.indexOf(r.to));
      const step = (RETRAIN_STEP[dist as 1 | 2] ?? 0) * (playerLoadOf(team, id) === 'rest' ? 0 : 1);
      const progress = Math.min(100, r.progress + step);
      if (progress >= 100) {
        p.position = r.to;
        p.ovr = computeOvr(p.attrs, p.position, p.heightCm, p.wingspanCm);
        switched.push(id);
      } else next[id] = { to: r.to, progress };
    }
    t.retrain = next;
  }
  if (t.mentors) {
    for (const [mentee, mentor] of Object.entries(t.mentors)) {
      const p = league.players[mentee];
      if (!p || !ids.has(mentee) || !ids.has(mentor) || p.age > MENTEE_MAX_AGE + 1) delete t.mentors[mentee];
    }
  }
  return switched;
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
  const mentor = mentorOf(league, team, p);
  const extra = (mentor ? mentorBonus(mentor) : 0) + (t.camp?.season === league.season ? (CAMP_LEVELS[t.camp.level]?.growth ?? 0) : 0) - (grumbling(team, p.id) ? 0.05 : 0);
  return {
    growth: clamp(growth + specGrowth + extra + (academy ? 0 : lockerGrowth(team)), -0.3, 0.4),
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
  // Without its own chemistry yet, a club with a locker room gets it from the room's mood.
  return team?.chemistry ?? (team?.locker ? Math.round((NEUTRAL_CHEMISTRY + lockerChemistryShift(team)) * 10) / 10 : NEUTRAL_CHEMISTRY);
}

/**
 * Chemistry moves towards a target set by roster stability (share of
 * minutes from players who were at the club last season) and the head coach.
 * Call once per weekly step; returns the new value.
 */
export function updateChemistry(league: League, team: Team, stableShare: number): number {
  const coach = staffSkill(league, team, 'headCoach');
  const pairs = Object.keys(team.training?.mentors ?? {}).length;
  const grumblers = Object.values(team.training?.hardStreak ?? {}).filter((n) => n >= HARD_STREAK_LIMIT).length;
  const target = clamp(30 + stableShare * 50 + (coach - 50) * 0.3 + Math.min(6, pairs * 2) - Math.min(6, grumblers * 2) + lockerChemistryShift(team), 0, 100);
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
        if (team?.staffTrainees) team.staffTrainees = team.staffTrainees.filter((id) => id !== s.id);
        s.teamId = null;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Contract extensions
// ---------------------------------------------------------------------------

/** Years a staff member wants on a new deal: older people want shorter ones. */
export function staffPreferredYears(s: StaffMember): number {
  if (s.age >= 60) return 1;
  if (s.age >= 50) return 2;
  return 3;
}

/**
 * What a staff member asks to stay: his fair pay for today's skill and name,
 * never less than he earns now (he grew or he is happy where he is).
 */
export function staffSalaryDemand(s: StaffMember): number {
  return Math.max(s.salary, staffFairSalary(s.skill, s.reputation));
}

/**
 * Offer a staff member a new contract. He signs when the pay is at least 97 %
 * of his demand; every year away from the length he wants costs 4 %.
 * Deterministic, so the sheet can say up front what will happen.
 */
export function staffAcceptsExtension(s: StaffMember, salary: number, years: number): boolean {
  const y = Math.max(1, Math.min(4, Math.round(years)));
  const penalty = 1 - Math.abs(y - staffPreferredYears(s)) * 0.04;
  return salary * penalty >= staffSalaryDemand(s) * 0.97;
}

// ---------------------------------------------------------------------------
// Staff academy
// ---------------------------------------------------------------------------

/** Trainees a club can hold at once. */
export const TRAINEE_SLOTS = 3;
/** Trainee pay per season (small: they are learning). */
export const TRAINEE_SALARY = 8_000;

/** A young trainee for the staff academy: low skill, a hidden ceiling that can be high. */
export function generateTrainee(league: Pick<League, 'nextId'>, rng: Rng, role: StaffRole): StaffMember {
  const age = rng.int(21, 29);
  const skill = rng.int(12, 30);
  const potential = Math.round(clamp(rng.normal(58, 14), skill + 12, 95));
  return {
    id: `s${league.nextId++}`,
    firstName: rng.pick(FIRST_NAMES),
    lastName: rng.pick(LAST_NAMES),
    age,
    role,
    skill,
    potential,
    reputation: rng.int(0, 10),
    salary: TRAINEE_SALARY,
    contractYears: 0,
    teamId: null,
    trainee: true,
    licence: 0,
  };
}

/**
 * One game day of learning for a trainee. He learns from the club's person in
 * his role (mentorSkill; 50 when nobody holds it): about 6-10 points a season,
 * slowing down near his ceiling. Returns true when a point was gained.
 */
export function traineeDay(s: StaffMember, mentorSkill: number): boolean {
  if (s.skill >= Math.min(s.potential, licenceCap(s))) return false;
  const room = Math.min(1, (s.potential - s.skill) / 20);
  s.xp = (s.xp ?? 0) + (0.15 + mentorSkill / 300) * (0.4 + 0.6 * room) * XP_PER_POINT;
  if (s.xp < XP_PER_POINT) return false;
  s.xp -= XP_PER_POINT;
  s.skill += 1;
  return true;
}

// ---------------------------------------------------------------------------
// Staff market
// ---------------------------------------------------------------------------

/**
 * What another club would pay to take a staff member over: about a season and
 * a half of his fair pay, more for young people with room to grow, less for
 * those near retirement or with one year left.
 */
export function staffValue(s: StaffMember): number {
  const fair = staffFairSalary(s.skill, s.reputation);
  const growth = s.age < 45 ? 1 + Math.max(0, s.potential - s.skill) / 25 : 1;
  const age = s.age >= 60 ? 0.5 : s.age >= 55 ? 0.75 : 1;
  const years = s.contractYears <= 1 ? 0.7 : 1;
  return Math.max(5_000, Math.round((fair * 1.5 * growth * age * years) / 1000) * 1000);
}

/** Fee a club pays to borrow a staff member until the season ends. */
export function staffLoanFee(s: StaffMember): number {
  return Math.max(2_000, Math.round((staffValue(s) * 0.1) / 1000) * 1000);
}

/** Game days before the owner may recall a loaned staff member. */
export const STAFF_RECALL_DAYS = 5;

/**
 * A trainee on loan works a real job: he learns like he had a very good
 * teacher (about one and a half times the academy pace).
 */
export const LOAN_TEACHER_SKILL = 90;
