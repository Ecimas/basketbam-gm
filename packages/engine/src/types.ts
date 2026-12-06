import type { RngState } from './rng.js';

export const POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C'] as const;
export type Position = (typeof POSITIONS)[number];

/**
 * 18 visible attributes (1-100), in five groups. Height and wingspan are
 * stored in centimetres on the player and turned into a rating when needed.
 */
export const ATTRIBUTE_KEYS = [
  // Physical
  'strength',
  'speed',
  'jumping',
  'stamina',
  // Shooting
  'inside', // finishing at the rim and in the post
  'dunk',
  'mid',
  'three',
  'ft',
  // Playmaking
  'handling',
  'passing',
  'offIq',
  // Defence
  'perimDef',
  'intDef',
  'steal',
  'block',
  'defIq',
  // Rebounding (one attribute; works a little weaker on offence)
  'rebound',
] as const;

export const ATTRIBUTE_GROUPS: Record<string, readonly AttributeKey[]> = {
  physical: ['strength', 'speed', 'jumping', 'stamina'],
  shooting: ['inside', 'dunk', 'mid', 'three', 'ft'],
  playmaking: ['handling', 'passing', 'offIq'],
  defense: ['perimDef', 'intDef', 'steal', 'block', 'defIq'],
  rebounding: ['rebound'],
};
export type AttributeKey = (typeof ATTRIBUTE_KEYS)[number];
export type Attributes = Record<AttributeKey, number>;

export interface StatLine {
  gp: number;
  gs: number;
  min: number;
  pts: number;
  fgm: number;
  fga: number;
  tpm: number;
  tpa: number;
  ftm: number;
  fta: number;
  orb: number;
  drb: number;
  ast: number;
  stl: number;
  blk: number;
  tov: number;
  pf: number;
  pm: number;
  /** Fouls drawn (EuroLeague PIR counts them). */
  fd: number;
  /** Own shots blocked by the defence (PIR subtracts them). */
  blka: number;
}

export interface Contract {
  /** Euros per season. */
  salary: number;
  /** Seasons remaining including the current one. */
  yearsLeft: number;
}

export interface Traits {
  /** Faster development. */
  workEthic: number;
  /** Steadies team-mates: fewer turnovers when on court. */
  leadership: number;
  /** Prefers to stay; cheaper to extend. */
  loyalty: number;
  /** Desire to win: wants a successful club and minutes. */
  ambition: number;
  /** Performance in close games late on. */
  composure: number;
  /** Injury tendency. */
  injuryProne: number;
}

export type PlayerStatus = 'roster' | 'academy' | 'freeAgent' | 'retired';

export interface PlayerSeasonRecord {
  season: number;
  teamId: string | null;
  ovr: number;
  stats: StatLine;
}

export interface Player {
  id: string;
  firstName: string;
  lastName: string;
  age: number;
  heightCm: number;
  wingspanCm: number;
  position: Position;
  attrs: Attributes;
  /** Overall rating, derived from attributes and position. */
  ovr: number;
  /** HIDDEN true potential. Never shown to humans or read by AI decisions directly. */
  pot: number;
  status: PlayerStatus;
  teamId: string | null;
  contract: Contract | null;
  /** Games left out injured. */
  injuryGames: number;
  /** HIDDEN character traits, 0..1. */
  traits: Traits;
  popularity: number;
  /** Team whose academy produced the player, if any. */
  academyTeamId: string | null;
  marketValue: number;
  /** Free agents: rounds spent unsigned, lowers their demands. */
  faRounds: number;
  stats: StatLine;
  /** Efficiency in each of the player's last few games (newest last), for showing form. */
  recentEff?: number[];
  history: PlayerSeasonRecord[];
  /** 0..100 freshness between games (missing = 100, fully rested). */
  fitness?: number;
  /** Ratings when this season's development started (clubs run by people only). */
  seasonStart?: { season: number; ovr: number; attrs: Attributes };
  /** Second (youth) team games this season. */
  youthStats?: StatLine;
  /** Efficiency in his last second-team games (newest last). */
  youthEff?: number[];
  /** Set to the club's id while a person sends this first-team player to play for the second team. */
  secondTeam?: string;
  /** 0..100 how happy and confident he is (missing = 50). Moves with his games, results and the captaincy. */
  morale?: number;
  /** Market value before the latest value update (for the ▲▼ change). */
  valuePrev?: number;
  /** Extra market interest from honours (team of the round, awards); fades every round. */
  buzz?: number;
  /** Honours won: team of the round picks and season awards. */
  honours?: PlayerHonours;
  /** Jersey number at his club (given out automatically, never a retired one). */
  number?: number;
  /** How and for how much his current club got him (set on every move; missing: academy or first squad). */
  acquired?: Acquired;
}

/** How a club got a player and what it paid. */
export interface Acquired {
  fee: number;
  season: number;
  how: TransferRecord['kind'];
}

export interface PlayerHonours {
  /** Team of the round picks this season. */
  season: number;
  rounds: number;
  /** All season awards ever won. */
  awards: { season: number; kind: AwardKind; leagueName: string }[];
}

export type AwardKind = 'mvp' | 'young' | 'defender';

export interface AwardWinner {
  kind: AwardKind;
  playerId: string;
  teamId: string;
  name: string;
  /** Score the award was decided by (PIR per game for MVP/young, defence score for defender). */
  value: number;
}

/** Best five of one game day in a division (by PIR). */
export interface RoundTeam {
  season: number;
  /** Regular-season round, or 100 + playoff day. */
  round: number;
  players: { id: string; teamId: string; name: string; position: Position; pir: number; pts: number; reb: number; ast: number }[];
}

export type Pace = 'slow' | 'normal' | 'fast';
export type OffenseFocus = 'balanced' | 'three' | 'inside';
export type DefenseScheme = 'man' | 'zone';

export interface Tactics {
  pace: Pace;
  focus: OffenseFocus;
  defense: DefenseScheme;
}

export type TeamStrategy = 'contend' | 'balanced' | 'rebuild';

export interface AiPersonality {
  /** 0..1: willingness to overpay and gamble. */
  risk: number;
  /** 0..1: preference for young players / academy. */
  youth: number;
  /** 0..1: how hard it tries to keep costs down. */
  frugal: number;
}

export interface SponsorDeal {
  slot: SponsorSlot;
  company: string;
  fixed: number;
  bonus: number;
  bonusGoal: SponsorGoal;
  yearsLeft: number;
}
export type SponsorSlot = 'main' | 'jersey' | 'arena' | 'minor';
export type SponsorGoal = 'playoffs' | 'winPct60' | 'top4';

export interface TeamFinances {
  cash: number;
  ticketPrice: number;
  arenaCapacity: number;
  fans: number;
  /** 0..100 */
  mood: number;
  followers: number;
  academyLevel: number;
  sponsors: SponsorDeal[];
  seasonRevenue: Record<string, number>;
  seasonExpenses: Record<string, number>;
  /** Total revenue of the previous season; drives the wage budget rule. */
  lastSeasonRevenue: number;
  /** Size of the club's natural market; fan numbers drift back towards it. */
  baseFans: number;
}

import type { StaffMember, TeamTraining } from './staff.js';
import type { GamePlan } from './opponent.js';
import type { DepthChart } from './depth.js';
import type { ClubFame, Records } from './season/fame.js';
import type { LockerRoom } from './season/locker.js';

export const JERSEY_PATTERNS = ['plain', 'stripes', 'sides', 'sash', 'band', 'fade', 'split', 'pins'] as const;
export type JerseyPattern = (typeof JERSEY_PATTERNS)[number];
export interface JerseyDesign {
  pattern: JerseyPattern;
  /** Main colour (also the club colour). */
  base: string;
  /** Pattern, trim and number colour. */
  accent: string;
}

export interface Team {
  id: string;
  city: string;
  name: string;
  abbrev: string;
  colors: [string, string];
  /** Kit chosen by the club's manager; missing = a pattern picked from the club id (see jerseyOf). */
  jersey?: JerseyDesign;
  controller: 'ai' | 'human';
  ownerUserId: string | null;
  personality: AiPersonality;
  strategy: TeamStrategy;
  tactics: Tactics;
  /** Player ids in rotation order: 0-4 starters, 5-9 main bench, rest deep bench. */
  rotation: string[];
  finances: TeamFinances;
  /** Staff member ids (league.staff). Missing = neutral staff (Phase 0). */
  staff?: string[];
  /** Staff academy: young trainee coaches/scouts (league.staff) who learn and can be promoted. */
  staffTrainees?: string[];
  /** Training settings. Missing = normal load, balanced, facility 5. */
  training?: TeamTraining;
  /** Team chemistry 0..100. Missing = 50 (neutral). */
  chemistry?: number;
  /** Latest weekly development steps (clubs with training settings only), newest last. */
  trainingLog?: TrainingLogEntry[];
  /** Player id of the captain. AI clubs pick one themselves. */
  captainId?: string;
  /** A person's game plan for one opponent (AI clubs get an automatic plan every game). */
  gamePlan?: GamePlan;
  /** A person's depth chart (who plays where, minutes, sub habits). Missing = the coach decides. */
  depth?: DepthChart;
  /** Hall of fame: trophies, careers at the club, retired numbers and records. */
  fame?: ClubFame;
  /** Locker room (clubs run by people only). */
  locker?: LockerRoom;
  /** Fired up by the other club's words in the press: an edge in the next game against that club. */
  pressFire?: { vsId: string; edge: number };
}

export interface TrainingLogEntry {
  season: number;
  round: number;
  /** Per player: overall change and the attributes that moved most. */
  players: { id: string; ovr: number; delta: number; attrs: [AttributeKey, number][] }[];
}

export interface ScheduledGame {
  id: string;
  round: number;
  homeId: string;
  awayId: string;
  playoff: boolean;
  result: GameSummary | null;
  /** The two clubs' second teams meet on the same day: their score. */
  youth?: { homeScore: number; awayScore: number };
}

export interface GameSummary {
  homeScore: number;
  awayScore: number;
  overtimes: number;
  attendance: number;
}

export interface TeamRecord {
  teamId: string;
  w: number;
  l: number;
  pf: number;
  pa: number;
  /** Regular-season team box totals (sum of the players' lines). Missing in saves made before team stats existed. */
  box?: StatLine;
  /** The opponents' totals in the same games. */
  opp?: StatLine;
  /** Possessions used by the team / by its opponents. */
  poss?: number;
  oppPoss?: number;
  /** Games counted in `box`. */
  games?: number;
}

export interface RetiredPlayer {
  id: string;
  name: string;
  retiredAfterSeason: number;
  academyTeamId: string | null;
  history: PlayerSeasonRecord[];
}

export interface PlayoffSeries {
  round: number;
  highSeedId: string;
  lowSeedId: string;
  highWins: number;
  lowWins: number;
  winnerId: string | null;
}

export interface TransferRecord {
  season: number;
  round: number;
  playerId: string;
  fromTeamId: string | null;
  toTeamId: string;
  fee: number;
  /** Player's model value just before the sale, used for comparable-sale market factor. */
  valueAtSale: number;
  ovr: number;
  age: number;
  position: Position;
  kind: 'transfer' | 'trade' | 'freeAgent' | 'academy';
}

export interface SeasonSummary {
  season: number;
  championId: string;
  runnerUpId: string;
  standings: TeamRecord[];
  leagueAverages: Record<string, number>;
  transfers: number;
  trades: number;
  freeAgentSignings: number;
  /** Season awards of this division (missing in older saves). */
  awards?: AwardWinner[];
}

export interface TransferBid {
  teamId: string;
  amount: number;
  round: number;
}

/** A player put up for sale on the transfer market. */
export interface TransferListing {
  id: string;
  playerId: string;
  sellerId: string;
  askingPrice: number;
  /** Absolute league "tick" (season*100+round) after which bidding closes. */
  closesAt: number;
  bids: TransferBid[];
}

/**
 * League format. Deliberately data, not code, so the structure can change
 * (team count, how often teams meet, playoff size and series length).
 */
export interface LeagueConfig {
  teams: number;
  /** How many times each pair of teams meets in the regular season (home/away alternating). */
  meetings: number;
  playoffTeams: number;
  /** Wins needed to take a playoff series (2 = best of 3). */
  playoffWinsNeeded: number;
  /** Regular-season round after which the mid-season transfer window runs. */
  midSeasonWindowRound: number;
  /** Shift of generated talent (lower divisions are weaker). */
  talentOffset: number;
  /** 'division': the league runs its own transfer windows; 'world': a shared market across divisions does. */
  marketScope: 'division' | 'world';
  /** Weekly development step every N rounds (2 game days a day -> 14 rounds = 1 week). */
  progressionEveryRounds: number;
  /** Equal TV money per club in this division (higher divisions earn more). */
  tvMoney: number;
}

export type LeaguePhase = 'regular' | 'playoffs' | 'offseason';

export interface League {
  id: string;
  name: string;
  config: LeagueConfig;
  season: number;
  phase: LeaguePhase;
  /** Next regular-season round to play (0-based). */
  round: number;
  teams: Team[];
  players: Record<string, Player>;
  schedule: ScheduledGame[];
  playoffs: PlayoffSeries[];
  standings: Record<string, TeamRecord>;
  transfers: TransferRecord[];
  listings: TransferListing[];
  /** Retired players, moved out of `players` so active lookups stay fast. */
  retired: RetiredPlayer[];
  history: SeasonSummary[];
  rng: RngState;
  nextId: number;
  /** All staff people (employed and in the hiring pool). Optional in Phase 0. */
  staff?: Record<string, StaffMember>;
  /** Second-team league table of the current season (the clubs' youth teams). */
  youth?: { season: number; standings: Record<string, TeamRecord>; rng: RngState };
  /** Only on a merged market view across divisions: which division a club plays in. */
  divisionOf?: (teamId: string) => string;
  /** Team of the round for this season's game days (newest last). */
  roundTeams?: RoundTeam[];
  /** Playoff game days played this season (numbers the playoff team of the round). */
  playoffDay?: number;
  /** Division records (single game, season, team). */
  records?: Records;
}
