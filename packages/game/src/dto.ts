/**
 * Plain data the UI receives from the game service. The UI never touches
 * engine objects directly, so the same screens can later talk to a server.
 */
import type { AttributeKey, Position, Tactics } from '@basketbam/engine';

export interface DivisionRef {
  key: string;
  tier: number;
  index: number;
}

export interface TeamRef {
  id: string;
  name: string;
  abbrev: string;
  colors: [string, string];
  isMine: boolean;
}

export interface NewsItem {
  id: number;
  day: number;
  kind:
    | 'offerAccepted'
    | 'offerRejected'
    | 'sold'
    | 'saleFailed'
    | 'extended'
    | 'extensionRefused'
    | 'seasonEnd'
    | 'promoted'
    | 'relegated'
    | 'contractEnded';
  params: Record<string, string | number>;
}

export interface Decision {
  kind: 'incoming' | 'expiring' | 'academy';
  id: string;
  playerId: string;
  playerName: string;
  teamName?: string;
  fee?: number;
  expiresInDays?: number;
  age?: number;
}

export interface StandingRow {
  rank: number;
  team: TeamRef;
  w: number;
  l: number;
  diff: number;
  zone: 'up' | 'down' | 'playoff' | null;
}

export interface GameResultDto {
  won: boolean;
  my: number;
  opp: number;
  oppName: string;
  home: boolean;
}

export interface Overview {
  team: TeamRef;
  division: DivisionRef;
  season: number;
  day: number;
  round: number;
  totalRounds: number;
  phase: 'regular' | 'playoffs' | 'offseason';
  nextGame: { opponent: TeamRef; home: boolean; myStrength: number; oppStrength: number } | null;
  decisions: Decision[];
  standings: StandingRow[];
  myRank: number;
  groupSize: number;
  relegated: number;
  canPromote: boolean;
  canRelegate: boolean;
  lastResults: GameResultDto[];
  cash: number;
  payroll: number;
  wageBudget: number;
  fans: number;
  followers: number;
  mood: number;
  news: NewsItem[];
}

export interface PlayerRow {
  id: string;
  name: string;
  initials: string;
  position: Position;
  age: number;
  ovr: number;
  potLo: number;
  potHi: number;
  salary: number;
  yearsLeft: number;
  injuryGames: number;
  marketValue: number;
  listed: boolean;
  ppg: number;
  eff: number;
  gp: number;
}

export interface RosterDto {
  team: TeamRef;
  rotation: PlayerRow[];
  academy: PlayerRow[];
  tactics: Tactics;
  rosterMin: number;
  rosterMax: number;
}

export interface PlayerCard extends PlayerRow {
  heightCm: number;
  wingspanCm: number;
  team: TeamRef | null;
  status: 'roster' | 'academy' | 'freeAgent' | 'retired';
  attrs: Record<AttributeKey, number>;
  groups: { key: string; avg: number; attrs: AttributeKey[] }[];
  tags: { key: string; tone: 'good' | 'info' | 'bad' }[];
  stats: { gp: number; min: number; pts: number; reb: number; ast: number; stl: number; blk: number; eff: number; fgPct: number; tpPct: number; ftPct: number };
  history: { season: number; ovr: number; teamName: string; gp: number; ppg: number }[];
  isMine: boolean;
  pendingOfferId: string | null;
}

export interface MarketRow extends PlayerRow {
  team: TeamRef | null;
  divisionTier: number | null;
  askingFee: number | null;
  salaryDemand: number;
  pendingOffer: boolean;
}

export interface MarketFilter {
  scope: 'all' | 'freeAgents';
  position: Position | 'any';
  maxAge: number;
  maxFee: number | null;
  sort: 'ovr' | 'pot' | 'price' | 'age';
}

export interface OfferQuoteDto {
  player: MarketRow;
  askingFee: number | null;
  salaryDemand: number;
  preferredYears: number;
  marketValue: number;
  cash: number;
  payroll: number;
  wageBudget: number;
  wageRoom: number;
  rosterFull: boolean;
}

export interface MyOfferDto {
  id: string;
  player: MarketRow;
  fee: number;
  salary: number;
  years: number;
}

export interface MarketDto {
  rows: MarketRow[];
  myOffers: MyOfferDto[];
  total: number;
}

export interface StandingsDto {
  division: DivisionRef;
  divisions: DivisionRef[];
  rows: StandingRow[];
  round: number;
  totalRounds: number;
}

export interface ExtensionDto {
  playerId: string;
  name: string;
  currentSalary: number;
  yearsLeft: number;
  salaryDemand: number;
  preferredYears: number;
  wageRoom: number;
}

export interface StarterClub {
  id: string;
  name: string;
  division: DivisionRef;
  strength: number;
  cash: number;
  fans: number;
}

export type ActionResult = { ok: true; message?: string } | { ok: false; reason: string };

export interface DayReport {
  played: boolean;
  seasonEnded: boolean;
  news: NewsItem[];
  myGame: GameResultDto | null;
}

/** How the game runs: in this browser, or on the shared server. */
export interface ServerInfo {
  mode: 'local' | 'online';
  /** Game days played in this world so far. */
  day: number;
  season: number;
  /** ISO time of the next scheduled game day (online only). */
  nextDayAt: string | null;
  /** People managing a club in this world. */
  managers: number;
  /** Testing: anyone may play the next game day now. */
  playNow?: boolean;
}
