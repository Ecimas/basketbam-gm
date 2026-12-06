/**
 * Plain data the UI receives from the game service. The UI never touches
 * engine objects directly, so the same screens can later talk to a server.
 */
import type { AttributeKey, JerseyPattern, Position, Tactics } from '@basketbam/engine';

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
  /** Kit pattern (colours are `colors`). */
  pattern?: JerseyPattern;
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
    | 'contractEnded'
    | 'released'
    | 'dealAccepted'
    | 'dealRejected'
    | 'buyerWalked'
    | 'priceAsked'
    | 'bidRaised'
    | 'playerBought'
    | 'loanIn'
    | 'loanOut'
    | 'loanEnded'
    | 'loanRefused'
    | 'loanMinutesLow'
    | 'loanRecalled'
    | 'loanBack'
    | 'staffHired'
    | 'sponsorSigned'
    | 'staffCourse'
    | 'licenceStart'
    | 'licenceDone'
    | 'retrained'
    | 'trainingCamp'
    | 'newSeason'
    | 'roundTeam'
    | 'award'
    | 'captain'
    | 'scoutMoved'
    | 'jerseyRetired'
    | 'legendNight'
    | 'legendCoach'
    | 'lockerEvent'
    | 'pressComplaint'
    | 'pressCall'
    | 'pressQuote'
    | 'pressProvoked'
    | 'staffExtended'
    | 'traineeHired'
    | 'traineePromoted'
    | 'staffBid'
    | 'staffSold'
    | 'staffBought'
    | 'staffLoanRequest'
    | 'staffLent'
    | 'staffLoanEnded'
    | 'staffRecalled';
  params: Record<string, string | number>;
}

export interface Decision {
  /** humanCounter: the owner of a player I bid for asks a higher fee. */
  kind: 'incoming' | 'expiring' | 'academy' | 'humanOffer' | 'humanCounter' | 'contracts' | 'staffContracts' | 'staffBid';
  id: string;
  /** contracts: how many expiring contracts still wait for a decision. */
  count?: number;
  playerId: string;
  playerName: string;
  teamName?: string;
  fee?: number;
  expiresInDays?: number;
  age?: number;
  /** humanOffer / incoming: a loan, not a transfer. */
  loan?: boolean;
  /** Loan request: minutes per game the borrower promises. */
  minMinutes?: number;
  /** Bid for my player (not a loan): what I paid, profit and haggling. */
  sale?: SaleInfo;
  /** humanCounter: the fee I offered before the owner asked for more. */
  myFee?: number;
}

/** What a bid for one of my players means for the club's money. */
export interface SaleInfo {
  /** What my club paid for him (0: academy, free agent or there from the start). */
  paid: number;
  how: 'transfer' | 'trade' | 'freeAgent' | 'academy' | 'start';
  /** Season he joined (0: not known). */
  season: number;
  marketValue: number;
  /** Offered fee minus what was paid. */
  profit: number;
  /** My latest asking price (null: not asked yet). */
  asked: number | null;
  /** The buyer said this is its last offer. */
  final: boolean;
  /** I asked a price and wait for the other person's answer. */
  waiting: boolean;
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
  /** When my division is done: still waiting for other divisions' playoffs (with at most this many game days left), or the next day closes the season. */
  seasonWait: { kind: 'playoffs'; maxDays: number; divisionKey: string } | { kind: 'close' } | null;
  nextGame: { opponent: TeamRef; home: boolean; myStrength: number; oppStrength: number } | null;
  decisions: Decision[];
  standings: StandingRow[];
  myRank: number;
  groupSize: number;
  relegated: number;
  canPromote: boolean;
  /** Clubs that make the playoffs in my division (0 = none). */
  playoffTeams: number;
  /** The playoff champion goes up (not the table winner). */
  upByPlayoffs: boolean;
  canRelegate: boolean;
  lastResults: GameResultDto[];
  cash: number;
  payroll: number;
  wageBudget: number;
  fans: number;
  followers: number;
  mood: number;
  news: NewsItem[];
  /** The club's captain (null: none picked yet). */
  captain: { id: string; name: string; morale: number; injured: boolean } | null;
  /** Latest team of the round in the club's division. */
  roundTeam: RoundTeamDto | null;
  /** Reminder before the next game: injured players the lineup still counts on. */
  squadWarnings: SquadWarning[];
  /** Locker room: mood and an open event that needs an answer. */
  locker: { mood: number; event: LockerDto['event']; complaining: number } | null;
  /** Press conference waiting for answers. */
  press: PressDto | null;
  /** My game is being played live right now. */
  live: LiveBrief | null;
}

/** A live game in one line (Today screen). */
export interface LiveBrief {
  gameId: string;
  home: TeamRef;
  away: TeamRef;
  score: [number, number];
  period: number;
  clock: number;
  finished: boolean;
}

/** One of my players during a live game. */
export interface LivePlayerDto {
  id: string;
  name: string;
  position: string;
  /** 0..1, how fresh he is. */
  energy: number;
  fouls: number;
  onCourt: boolean;
  min: number;
  pts: number;
}

export type LiveOrderDto =
  | { type: 'sub'; outId: string; inId: string }
  | { type: 'tactics'; tactics: { pace: string; focus: string; defense: string } }
  | { type: 'timeout' }
  | { type: 'control'; control: 'ai' | 'manual' };

/** What I can see and change on my bench. */
export interface LiveBenchDto {
  side: 0 | 1;
  /** 'ai' = the coach makes the subs. */
  control: 'ai' | 'manual';
  timeoutsLeft: number;
  /** Orders waiting for the next stop. */
  pending: LiveOrderDto[];
  tactics: { pace: string; focus: string; defense: string };
  players: LivePlayerDto[];
}

/** A game being played live: everything so far, re-fetched every few seconds. */
export interface LiveGameDto {
  /** Same shape as a finished game's report (events and box so far). */
  report: GameReportDto;
  /** Server time of this answer (ISO) and real time per possession. */
  now: string;
  stepMs: number;
  /** Possessions played so far. */
  steps: number;
  /** When the next possession is played (ISO). */
  nextStepAt: string;
  /** Expected end with the orders so far (ISO). */
  endsAt: string;
  finished: boolean;
  period: number;
  clock: number;
  onCourt: [string[], string[]];
  /** My bench, when it is my game. */
  bench: LiveBenchDto | null;
}

export interface SquadWarning {
  playerId: string;
  name: string;
  injuryGames: number;
  /** In the starting five (otherwise on the registered bench). */
  starter: boolean;
  captain: boolean;
}

export interface RoundTeamPlayer {
  id: string;
  name: string;
  position: Position;
  team: TeamRef;
  pir: number;
  pts: number;
  reb: number;
  ast: number;
}

export interface RoundTeamDto {
  season: number;
  /** Regular-season round (1-based), or playoff day when `playoff`. */
  round: number;
  playoff: boolean;
  /** Best first: [0] is the player of the round. */
  players: RoundTeamPlayer[];
}

export type AwardKind = 'mvp' | 'young' | 'defender';

export interface AwardDto {
  kind: AwardKind;
  playerId: string;
  name: string;
  team: TeamRef | null;
  value: number;
}

export interface HonoursDto {
  division: DivisionRef;
  season: number;
  /** This season's teams of the round, newest first. */
  rounds: RoundTeamDto[];
  /** Award race so far (top 3 per award). */
  race: Record<AwardKind, AwardDto[]>;
  /** Past seasons of this division, newest first. */
  past: { season: number; awards: AwardDto[] }[];
  /** Picks per player in this season's teams of the round (most first). */
  leaders: { playerId: string; name: string; team: TeamRef | null; count: number }[];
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
  /** Market value change at the latest update (game day): positive up, negative down. */
  valueDelta: number;
}

/** Skill groups shown on the roster, 1-99. */
export interface RosterSkills {
  /** Mid-range, three-point and free-throw shooting. */
  sht: number;
  /** Finishing inside, dunks and strength. */
  ins: number;
  /** Ball handling, passing and offensive IQ. */
  ply: number;
  /** Perimeter and interior defence, steals, blocks, defensive IQ. */
  def: number;
  reb: number;
  /** Stamina: how long he can play before tiring. */
  sta: number;
}

/** A player as the roster screen needs him: only what matters for picking a lineup. */
export interface RosterRow extends PlayerRow {
  skills: RosterSkills;
  /** Per game this season. */
  mpg: number;
  rpg: number;
  apg: number;
  /** Efficiency in his last games, oldest first (up to 5). */
  recentEff: number[];
  /** Recent games compared with his season: 'up', 'down' or 'flat'; null with too few games. */
  form: 'up' | 'down' | 'flat' | null;
  /** Freshness 0-100: tired players start games with less energy. */
  fitness: number;
  /** Chance (0..1) of getting injured in his next game at his usual minutes. */
  injuryRisk: number;
  /** Morale 0..100 (50 = neutral). */
  morale: number;
}

export interface RosterDto {
  team: TeamRef;
  /** First team, in rotation order (players sent to the second team are not here). */
  rotation: RosterRow[];
  /** First-team players sent down to play for the second team. */
  secondTeam: RosterRow[];
  academy: PlayerRow[];
  tactics: Tactics;
  rosterMin: number;
  /** Null: no maximum (clubs run by people). */
  rosterMax: number | null;
  captainId: string | null;
  /** Injured players the lineup still counts on for the next game. */
  squadWarnings: SquadWarning[];
  /** Who plays where: 1st, 2nd, 3rd at each position, minutes and sub habits. */
  depth: DepthDto;
}

export type DepthFatigueDto = 'early' | 'normal' | 'late';
export type DepthFoulsDto = 'careful' | 'normal' | 'risky';

export interface DepthDto {
  /** PG, SG, SF, PF, C: up to 3 player ids each (first = starter). */
  chart: string[][];
  /** Minutes per game a player should play; missing = the coach decides. */
  minutes: Record<string, number>;
  fatigue: DepthFatigueDto;
  fouls: DepthFoulsDto;
  /** True while the person has not set it (the coach's own chart is shown). */
  auto: boolean;
  /** Most players a chart may hold (registered for a game). */
  maxPlayers: number;
  /** Minutes the whole team plays in a game (5 x 40). */
  teamMinutes: number;
}

export interface DepthInput {
  chart: string[][];
  minutes: Record<string, number>;
  fatigue: DepthFatigueDto;
  fouls: DepthFoulsDto;
}

export interface PlayerReport {
  /** 'grow' still improving, 'nearPeak' close to his best, 'peak' best years, 'decline' / 'declineFast' getting weaker. */
  outlook: 'grow' | 'nearPeak' | 'peak' | 'decline' | 'declineFast';
  /** Character notes that stand out (own players only; others are not known). */
  traits: { key: 'workEthic' | 'leadership' | 'loyalty' | 'ambition' | 'composure' | 'injuryProne'; level: 'high' | 'low'; tone: 'good' | 'bad' | 'info' }[];
  /** Whether the club knows his character (own player). */
  known: boolean;
}

export interface PlayerCard extends PlayerRow {
  heightCm: number;
  wingspanCm: number;
  team: TeamRef | null;
  status: 'roster' | 'academy' | 'freeAgent' | 'retired';
  attrs: Record<AttributeKey, number>;
  groups: { key: string; avg: number; attrs: AttributeKey[] }[];
  tags: { key: string; tone: 'good' | 'info' | 'bad' }[];
  stats: { gp: number; min: number; pts: number; reb: number; ast: number; stl: number; blk: number; eff: number; fgPct: number; tpPct: number; ftPct: number; tov: number };
  history: { season: number; ovr: number; teamName: string; gp: number; ppg: number; rpg: number; apg: number }[];
  skills: RosterSkills;
  /** Efficiency in his last games, oldest first (up to 5). */
  recentEff: number[];
  form: 'up' | 'down' | 'flat' | null;
  /** What his rating would be at each position. */
  positionOvr: Record<Position, number>;
  /** His place in his club's rotation (0-4 start, 5-11 bench, 12+ not registered), null if none. */
  rotationSpot: number | null;
  /** The coaches' view: where his career is heading, and (own players only) his character. */
  report: PlayerReport;
  isMine: boolean;
  pendingOfferId: string | null;
  /** Set while the player is on loan. */
  loan: { fromName: string; toName: string; untilSeason: number } | null;
  /** The person's own player who is on loan elsewhere, or a borrowed one. */
  loanedOut: boolean;
  /** Own player offered for a loan: minutes the borrower must promise (null: not offered). */
  loanListed: number | null;
  borrowed: boolean;
  /** What releasing him would cost now (half the rest of his contract). */
  releaseCost: number;
  /** Second-team games this season (per game), null if he has not played there. */
  youth: { gp: number; min: number; pts: number; reb: number; ast: number; eff: number } | null;
  /** Own first-team player sent down to the second team. */
  sentDown: boolean;
  /** Own first-team player who can be sent down now (or the reason why not). */
  sendDown: { ok: true } | { ok: false; reason: string } | null;
  /** Own players only: freshness 0..100, injury chance next game (0..1), training and this season's changes. */
  condition: PlayerCondition | null;
  /** What my scout can tell about him. */
  scouting: {
    scout: string | null;
    /** Skill of my best scout (50 when I have none). */
    skill: number;
    /** ± shown around the potential estimate. */
    potRange: number;
    /** Hidden traits in three bands; empty when the scout is not good enough. */
    traits: { key: string; level: 'low' | 'mid' | 'high' }[];
    /** Scout skill needed to read traits of this player. */
    needSkill: number;
  };
  /** Coaches' training suggestion (my first-team players only). */
  advice: TrainingAdvice | null;
  /** Own players only: morale 0..100 (50 = neutral). */
  morale: number | null;
  isCaptain: boolean;
  /** Team of the round picks this season and season awards won. */
  honours: { rounds: number; awards: { season: number; kind: AwardKind; leagueName: string }[] };
}

export interface TrainingAdvice {
  load: PlayerLoadSetting;
  focus: string;
  /** Why, as translation keys under adv.* with parameters. */
  reasons: { key: string; params: Record<string, string | number> }[];
  /** The player already trains like this. */
  followed: boolean;
}

export interface PlayerCondition {
  fitness: number;
  injuryRisk: number;
  load: PlayerLoadSetting;
  focus: string;
  /** Own setting (not the team's). */
  ownLoad: boolean;
  ownFocus: boolean;
  seasonOvrDelta: number;
  /** Attribute changes since the season's first training step, biggest first. */
  seasonAttrs: { key: string; delta: number }[];
}

export type PlayerLoadSetting = 'light' | 'normal' | 'hard' | 'rest';

export interface MarketRow extends PlayerRow {
  team: TeamRef | null;
  divisionTier: number | null;
  askingFee: number | null;
  salaryDemand: number;
  pendingOffer: boolean;
  /** Owned by another person's club: offers go to that person. */
  humanOwned: boolean;
  /** On loan at its current club (can't be bought now). */
  onLoan: boolean;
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
  humanOwned: boolean;
  /** Loan terms the owner would accept (null: not available for loan). */
  loanFee: number | null;
  /** Another person offers him for a loan: minutes per game they ask the borrower to promise. */
  loanMinutes: number | null;
  /** Another club's academy player: he would join your academy (no wage until promoted). */
  academy: boolean;
}

export interface MyOfferDto {
  id: string;
  player: MarketRow;
  fee: number;
  salary: number;
  years: number;
  kind?: 'transfer' | 'loan';
  /** Sent to another person (they answer it themselves). */
  toPerson?: boolean;
}

export interface MarketDto {
  rows: MarketRow[];
  myOffers: MyOfferDto[];
  total: number;
}

/** One offer in the negotiations history. */
export interface OfferAttemptDto {
  id: string;
  /** 'sale': a club's bid for my player. */
  kind: 'transfer' | 'loan' | 'extension' | 'sale';
  toPerson: boolean;
  fee: number;
  /** Haggling, oldest first ('me' = my club). */
  steps: { by: 'me' | 'them'; fee: number }[];
  /** sale: what my club had paid for him. */
  paid: number | null;
  salary: number;
  years: number;
  season: number;
  round: number;
  status: 'pending' | 'accepted' | 'rejected' | 'withdrawn' | 'expired';
  /** Why it failed: an OfferOutcome reason, or 'ownerDeclined' when a person said no. */
  reason: string | null;
  /** Why the player said no, most important first. */
  why: ('salary' | 'role' | 'winning' | 'years' | 'luck')[];
  /** The least the club wanted when the fee was too low (null: not for sale). */
  askingFee: number | null;
  clubName: string | null;
}

/** All offers made for one player, with what would interest him and his club now. */
export interface NegotiationDto {
  playerId: string;
  playerName: string;
  /** Null when he retired or can no longer be found. */
  player: MarketRow | null;
  own: boolean;
  attempts: OfferAttemptDto[];
  /** What he wants from your club, as your scout sees it. */
  wishes: {
    salaryLo: number;
    salaryHi: number;
    years: number;
    betterPlayers: number;
    roleOk: boolean;
    wantsWinner: boolean;
    winnerOk: boolean;
  } | null;
  /** How his club (AI) looks at selling him. */
  club: {
    name: string;
    stance: 'keyPlayer' | 'starter' | 'squad' | 'rebuilding' | 'academy' | 'thinRoster' | 'freeAgent' | 'person';
    askingFee: number | null;
    loanFee: number | null;
  } | null;
  /** Suggested next offer (null: nothing to offer right now). */
  next: { kind: 'transfer' | 'loan' | 'extension'; fee: number; salary: number; years: number } | null;
  pending: boolean;
}

export interface NegotiationsDto {
  items: NegotiationDto[];
}

export interface StandingsDto {
  division: DivisionRef;
  divisions: DivisionRef[];
  rows: StandingRow[];
  round: number;
  totalRounds: number;
  /** Playoff series (top league), newest round last. */
  playoffs: { round: number; high: TeamRef; low: TeamRef; highWins: number; lowWins: number; winnerId: string | null }[];
  phase: 'regular' | 'playoffs' | 'offseason';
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
  /** Online testing: the day started live instead of being played at once. */
  live?: boolean;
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

// ---------- matches ----------

export interface FixtureDto {
  gameId: string;
  round: number;
  playoff: boolean;
  home: boolean;
  opponent: TeamRef;
  /** Null until played. */
  result: { my: number; opp: number; won: boolean } | null;
  hasReport: boolean;
}

export interface ScheduleDto {
  team: TeamRef;
  season: number;
  fixtures: FixtureDto[];
}

export interface BoxLine {
  playerId: string;
  name: string;
  position: string;
  starter: boolean;
  min: number;
  pts: number;
  reb: number;
  ast: number;
  stl: number;
  blk: number;
  tov: number;
  pf: number;
  fgm: number;
  fga: number;
  tpm: number;
  tpa: number;
  ftm: number;
  fta: number;
  eff: number;
}

export interface PlayEvent {
  period: number;
  clock: number;
  side: 0 | 1;
  type: string;
  player?: string;
  /** The main player, so the line can open his page. */
  playerId?: string;
  other?: string;
  /** The second player (sub going off, player robbed, shooter blocked, passer). */
  otherId?: string;
  shot?: string;
  score: [number, number];
}

export interface GameReportDto {
  gameId: string;
  season: number;
  round: number;
  playoff: boolean;
  home: TeamRef;
  away: TeamRef;
  score: [number, number];
  periods: [number, number][];
  overtimes: number;
  attendance: number;
  box: [BoxLine[], BoxLine[]];
  /** Play-by-play (kept for the latest games only). */
  events: PlayEvent[] | null;
  /** A second-team (youth) game. */
  youth: boolean;
}

// ---------- second team (academy games) ----------

export interface YouthPlayerRow {
  id: string;
  name: string;
  initials: string;
  position: Position;
  age: number;
  ovr: number;
  potLo: number;
  potHi: number;
  /** 'academy' youngster or a first-team player sent down. */
  kind: 'academy' | 'sentDown';
  injuryGames: number;
  fitness: number;
  /** Per game this season in the second team. */
  gp: number;
  min: number;
  pts: number;
  reb: number;
  ast: number;
  eff: number;
  /** Efficiency in his last second-team games, oldest first. */
  recentEff: number[];
  /** Picked by the academy coach for the next game: starter, bench, or not in the squad. */
  role: 'starter' | 'bench' | 'out';
}

export interface YouthGameDto {
  /** Report id (open with gameReport) or the fixture id. */
  id: string;
  round: number;
  home: boolean;
  opponent: TeamRef;
  result: { my: number; opp: number; won: boolean } | null;
  hasReport: boolean;
}

export interface YouthDto {
  team: TeamRef;
  season: number;
  players: YouthPlayerRow[];
  table: { rank: number; team: TeamRef; w: number; l: number; diff: number }[];
  games: YouthGameDto[];
  /** Empty places the coach fills with trialists if the squad is short. */
  trialists: number;
  /** Players the first team must keep (not sent down). */
  firstTeamMin: number;
}

// ---------- club, money, staff ----------

export interface SponsorDto {
  slot: string;
  company: string;
  fixed: number;
  bonus: number;
  bonusGoal: string;
  yearsLeft: number;
}

export interface StaffDto {
  id: string;
  name: string;
  age: number;
  role: string;
  skill: number;
  reputation: number;
  salary: number;
  contractYears: number;
  /** Cost of a training course now, or null if he already had one this season. */
  courseCost: number | null;
  /** Coaching licence (C, B, A, Pro) and the highest skill it allows. */
  licence: string;
  licenceCap: number;
  /** Experience from game days towards the next skill point. */
  xp: number;
  xpNeed: number;
  /** Game days left on a licence course (0 = at work). */
  courseDaysLeft: number;
  nextLicence: { name: string; cost: number; days: number; cap: number; needSkill: number; ready: boolean } | null;
  /** Head coach only: offense, defense, physical or development. */
  specialty: string | null;
  /** Borrowed from another club until the season ends. */
  onLoan: boolean;
}

export interface ClubDto {
  team: TeamRef;
  season: number;
  round: number;
  cash: number;
  seasonRevenue: Record<string, number>;
  seasonExpenses: Record<string, number>;
  lastSeasonRevenue: number;
  payroll: number;
  wageBudget: number;
  ticketPrice: number;
  arenaCapacity: number;
  avgAttendance: number;
  arenaExpandSeats: number;
  arenaExpandCost: number;
  fans: number;
  followers: number;
  mood: number;
  academyLevel: number;
  academyUpgradeCost: number | null;
  academyUpkeep: number;
  academyUpkeepNext: number;
  sponsors: SponsorDto[];
  /** Alternative deals the person may still switch to (early in the season). */
  sponsorOffers: Record<string, SponsorDto[]>;
  chemistry: number;
}

export interface TrainingPlayerDto {
  id: string;
  name: string;
  position: string;
  age: number;
  ovr: number;
  seasonOvrDelta: number;
  lastStepDelta: number;
  fitness: number;
  injuryRisk: number;
  injuryGames: number;
  load: PlayerLoadSetting;
  focus: string;
  ownLoad: boolean;
  ownFocus: boolean;
  /** Attributes that moved most this season. */
  topAttrs: { key: string; delta: number }[];
  advice: TrainingAdvice;
  mentor: { id: string; name: string } | null;
  /** The young player this veteran mentors. */
  mentee: { id: string; name: string } | null;
  retrain: { to: string; progress: number } | null;
  /** Too long on a hard load: develops less and hurts chemistry. */
  grumbling: boolean;
  hardStreak: number;
}

export interface TrainingWeekDto {
  round: number;
  /** Sum of overall changes in the squad. */
  total: number;
  up: number;
  down: number;
  best: { name: string; delta: number } | null;
  /** Everyone whose rating or skills moved this week: biggest gain first. */
  players: { id: string; name: string; position: string; ovr: number; delta: number; attrs: { key: string; delta: number }[] }[];
}

/** One line of the coaching staff's report. */
export interface StaffNote {
  kind: string;
  tone: 'good' | 'info' | 'warn' | 'bad';
  params: Record<string, string | number>;
}

export interface TrainingDto {
  load: 'light' | 'normal' | 'hard';
  focus: string;
  players: TrainingPlayerDto[];
  weeks: TrainingWeekDto[];
  stats: { avgFitness: number; tired: number; injured: number; avgRisk: number; seasonOvr: number; improved: number; declined: number; nextStepIn: number };
  report: { author: string | null; notes: StaffNote[] };
  facilityLevel: number;
  facilityUpgradeCost: number | null;
  chemistry: number;
  staff: StaffDto[];
  /** Roles nobody holds: they count as an average (50) coach. */
  emptyRoles: string[];
  staffBudgetNote: number;
  camp: { done: number | null; open: boolean; lastRound: number; options: { level: number; cost: number; chemistry: number; growth: number }[] };
  mentorAges: { mentor: number; mentee: number };
}

/** Staff contract talks: what he earns now and what he wants to stay. */
export interface StaffExtensionDto {
  id: string;
  name: string;
  role: string;
  age: number;
  skill: number;
  currentSalary: number;
  yearsLeft: number;
  salaryDemand: number;
  preferredYears: number;
}

/** A young coach/scout learning in the staff academy (or a candidate to join it). */
export interface TraineeDto {
  id: string;
  name: string;
  age: number;
  role: string;
  skill: number;
  /** Ceiling as judged by the academy head (narrower when he is good). */
  potLo: number;
  potHi: number;
  salary: number;
  contractYears: number;
  xp: number;
  xpNeed: number;
  /** Who he learns from (the club's person in his role), and how good that teacher is. */
  mentor: string | null;
  mentorSkill: number;
  /** Skill of the person he would replace (null = role is empty). */
  holderSkill: number | null;
  ready: 'ready' | 'soon' | 'learning';
  /** Pay after promotion and the cost of letting the current holder go. */
  promoteSalary: number;
  replaceCost: number;
}

export interface StaffAcademyDto {
  slots: number;
  trainees: TraineeDto[];
  candidates: TraineeDto[];
  /** Academy head who judges the ceilings (null = nobody, rough guesses). */
  judge: string | null;
  salary: number;
}

/** Selling one of my staff. */
export interface StaffDealDto {
  id: string;
  name: string;
  role: string;
  age: number;
  skill: number;
  trainee: boolean;
  /** What clubs would roughly pay. */
  value: number;
  listedFee: number | null;
  loanListed: boolean;
  loanFee: number;
  /** Set when he is borrowed (from this club). */
  onLoanFrom: string | null;
  bids: { id: string; team: string; fee: number; expiresInDays: number; loan: boolean }[];
}

/** My staff member working at another club on loan. */
export interface StaffLoanOutDto {
  id: string;
  name: string;
  role: string;
  trainee: boolean;
  team: string;
  skillStart: number;
  skill: number;
  days: number;
  canRecall: boolean;
  recallInDays: number;
  recallCost: number;
}

/** A staff member another person offers for sale. */
export interface StaffExchangeRow {
  id: string;
  name: string;
  role: string;
  age: number;
  skill: number;
  trainee: boolean;
  salary: number;
  contractYears: number;
  /** Buyout fee (null: only offered for a loan). */
  fee: number | null;
  /** Loan fee until the season ends (null: not offered for a loan). */
  loanFee: number | null;
  team: string;
  /** Skill of my person in that role (null: empty, or he joins the academy). */
  holderSkill: number | null;
  replaceCost: number;
}

export interface StaffMarketDto {
  role: string;
  candidates: StaffDto[];
  current: StaffDto | null;
}

// ---------- deals between people, loans ----------

export interface HumanOfferDto {
  id: string;
  player: { id: string; name: string; ovr: number; age: number; position: string };
  from: TeamRef;
  to: TeamRef;
  fee: number;
  salary: number;
  years: number;
  kind: 'transfer' | 'loan';
  mine: boolean;
  /** Loan: minutes per game the borrower promises (0: none). */
  minMinutes: number;
}

export interface LoanDto {
  playerId: string;
  name: string;
  from: TeamRef;
  to: TeamRef;
  fee: number;
  untilSeason: number;
  /** The person's own player at another club (false: borrowed by the person). */
  out: boolean;
  position: Position;
  age: number;
  ovr: number;
  /** OVR when the loan began. */
  ovrStart: number;
  /** Borrower games since the loan began, and how many he played in. */
  teamGames: number;
  gp: number;
  mpg: number;
  /** Efficiency per game he played. */
  eff: number;
  minMinutes: number;
  clause: LoanClause;
}

export type LoanClause = 'none' | 'ok' | 'low' | 'broken';

/** A player I could borrow. */
export interface LoanMarketRow extends MarketRow {
  loanFee: number;
  /** Minutes per game the owner asks me to promise (0: none). */
  minMinutes: number;
  /** Offered by another person's club (they answer the request themselves). */
  person: boolean;
}

export interface LoanMarketDto {
  /** Offered for a loan by other people's clubs. */
  people: LoanMarketRow[];
  /** AI clubs' players they would lend (best first, at most 40). */
  ai: LoanMarketRow[];
  aiTotal: number;
  /** How many of my own players I offer for a loan. */
  myListed: number;
}

/** Players offered for a loan, and the minutes the borrower must promise. */
export interface LoanListingDto {
  playerId: string;
  minMinutes: number;
}

// ---------- contracts ending ----------

export type ContractVerdict = 'extend' | 'sell' | 'letGo';
export interface ContractNote {
  key: string;
  tone: 'good' | 'bad' | 'info';
  params?: Record<string, string | number>;
}

/** One player whose contract ends after this season: how he played, what coach and scout say, and the options. */
export interface ContractPlayerDto {
  player: PlayerRow;
  /** His place in the team: 'star' (best two), 'starter', 'rotation', 'bench' or 'out' (not playing). */
  role: 'star' | 'starter' | 'rotation' | 'bench' | 'out';
  /** Per game this season. */
  stats: { gp: number; min: number; pts: number; reb: number; ast: number; eff: number };
  teamGames: number;
  form: 'up' | 'down' | 'flat' | null;
  report: PlayerReport;
  /** What he asks for a new contract and how likely he signs it. */
  ext: { salaryDemand: number; preferredYears: number; chance: number; affordable: boolean } | null;
  /** What AI clubs would likely pay now, and how many could buy him. */
  sale: { lo: number; hi: number; buyers: number };
  coach: { notes: ContractNote[]; verdict: ContractVerdict };
  scout: { notes: ContractNote[]; verdict: ContractVerdict };
  /** The staff's joint advice. */
  advice: ContractVerdict;
  /** The person already chose to let him go at the end of the season. */
  lettingGo: boolean;
  onLoan: boolean;
}

export interface ContractsDto {
  season: number;
  coachName: string | null;
  scoutName: string | null;
  wageRoom: number;
  /** Contracts that end after this season. */
  ending: ContractPlayerDto[];
  /** Contracts that end a season later (names only). */
  nextYear: PlayerRow[];
}

/** Everything about one loan: how he plays and grows at the other club, reports, and taking him back. */
export interface LoanReportDto {
  loan: LoanDto;
  potLo: number;
  potHi: number;
  injuryGames: number;
  division: DivisionRef;
  /** Game days since the loan began. */
  daysOn: number;
  /** Per game he played (0 when none). */
  avg: { pts: number; reb: number; ast: number; eff: number };
  /** Newest first. */
  games: { day: number; opp: TeamRef; home: boolean; score: [number, number]; won: boolean; dnp: boolean; min: number; pts: number; reb: number; ast: number; eff: number }[];
  /** OVR after each game day on loan (oldest first). */
  ovrTrend: number[];
  skillsStart: RosterSkills;
  skillsNow: RosterSkills;
  /** The scout's view (own players: coaches know him well). */
  report: PlayerReport;
  coach: { name: string | null; notes: { key: string; tone: 'good' | 'bad' | 'info'; params?: Record<string, string | number> }[]; verdict: 'keep' | 'recall' | 'watch' };
  scout: { name: string | null; skill: number };
  /** Only for the owner. */
  recall: { can: boolean; free: boolean; cost: number; reason?: string; daysLeft: number } | null;
}

// ---------- opponent scouting / game plan ----------

export type DefendFocusDto = 'balanced' | 'perimeter' | 'paint';

export interface GamePlanDto {
  opponentId: string;
  stopPlayerId: string | null;
  defend: DefendFocusDto;
  /** Tactics for this game only; null = the club's usual tactics. */
  tactics: Tactics | null;
  /** Our player the offence runs through. */
  focusPlayerId?: string | null;
  /** Opponent defender our plays attack. */
  attackPlayerId?: string | null;
  /** Our player who takes the last shots of a close game. */
  clutchPlayerId?: string | null;
  /** Shot volume and zone per our player (missing = normal / auto). */
  roles?: Record<string, { volume: 'low' | 'normal' | 'high'; zone: 'auto' | 'three' | 'mid' | 'inside' }>;
  /** Opponent player id -> our defender id. */
  matchups?: Record<string, string>;
}

export interface PlanPlayerDto {
  id: string;
  name: string;
  age: number;
  position: Position;
  ovr: number;
  three: number;
  mid: number;
  inside: number;
  perimDef: number;
  intDef: number;
  /** Expected points per shot from each zone (rough). */
  pps: { three: number; mid: number; inside: number };
  starter: boolean;
  heightCm: number;
  strength: number;
  /** Share of the starting five's shots he takes (rough). */
  usage: number;
  /** Where his shots come from (shares). */
  shotMix: { three: number; mid: number; inside: number };
  /** Season averages; null before his first game. */
  stats: { gp: number; ppg: number; rpg: number; apg: number; spg: number; bpg: number } | null;
}

/** For one opponent player: our defenders, best first, and the assistant's pick. */
export interface MatchupAdviceDto {
  attackerId: string;
  options: { defenderId: string; pps: number; mismatch: 'tooBig' | 'tooSmall' | null }[];
  suggested: string | null;
}

export interface ScoutLeaderDto {
  id: string;
  name: string;
  initials: string;
  position: Position;
  age: number;
  /** Scout's estimate. */
  ovr: number;
  /** Scoring threat 1-99 (scout's estimate). */
  threat: number;
  ppg: number | null;
  rpg: number | null;
  apg: number | null;
  injured: boolean;
  tags: PlayerCard['tags'];
}

export interface ScoutAreaDto {
  key: 'three' | 'inside' | 'playmaking' | 'rebounding' | 'perimDef' | 'intDef' | 'athleticism' | 'depth';
  /** Opponent minus league average (scout's estimate). */
  theirs: number;
  /** Our club minus league average. */
  mine: number;
}

export interface OpponentReportDto {
  opponent: TeamRef;
  /** The person's own club (for jersey colours). */
  myTeam?: TeamRef;
  home: boolean;
  round: number;
  playoff: boolean;
  /** Opponent's record and points per game this season. */
  w: number;
  l: number;
  rank: number;
  ppg: number | null;
  oppPpg: number | null;
  lastResults: ('W' | 'L')[];
  myStrength: number;
  oppStrength: number;
  tactics: Tactics;
  /** Share of shots that are threes (opponent vs league). */
  threeShare: number;
  leagueThreeShare: number;
  areas: ScoutAreaDto[];
  leaders: ScoutLeaderDto[];
  injured: { id: string; name: string; games: number }[];
  scout: { name: string | null; skill: number; error: number; prep: number };
  suggested: GamePlanDto;
  /** The manager's own plan for this opponent, if any. */
  plan: GamePlanDto | null;
  myTactics: Tactics;
  /** Our healthy rotation (exact) and theirs (scouted), for the plan. */
  myPlayers: PlanPlayerDto[];
  theirPlayers: PlanPlayerDto[];
  /** Who should guard whom, per opponent player (our usual defence: man or zone). */
  matchupAdvice: MatchupAdviceDto[];
}

// ---------- league ratings & statistics (EuroLeague style) ----------

/** Team stats shown on the league statistics page. Ratings are per 100 possessions. */
export const TEAM_STAT_KEYS = ['ortg', 'drtg', 'net', 'pace', 'ppg', 'oppPpg', 'efg', 'ts', 'threePct', 'threeRate', 'ftRate', 'tovPct', 'orbPct', 'drbPct', 'rpg', 'apg', 'astPct', 'stlPct', 'oppEfg', 'oppTovPct', 'pir'] as const;
export type TeamStatKey = (typeof TEAM_STAT_KEYS)[number];
/** Stats where a lower number is better (rank 1 = lowest). */
export const LOWER_IS_BETTER: readonly TeamStatKey[] = ['drtg', 'oppPpg', 'tovPct', 'oppEfg'];

export interface TeamStatsRow {
  team: TeamRef;
  games: number;
  w: number;
  l: number;
  values: Record<TeamStatKey, number>;
  /** Place in the division for each stat (1 = best). */
  ranks: Record<TeamStatKey, number>;
}

export const PLAYER_STAT_KEYS = ['pir', 'ppg', 'rpg', 'apg', 'spg', 'bpg', 'tpmPg', 'ts', 'efg', 'threePct', 'ftPct', 'mpg', 'pm'] as const;
export type PlayerStatKey = (typeof PLAYER_STAT_KEYS)[number];

export interface PlayerLeaderRow {
  id: string;
  name: string;
  team: TeamRef | null;
  position: string;
  age: number;
  gp: number;
  value: number;
}

export interface LeagueStatsDto {
  division: DivisionRef;
  divisions: DivisionRef[];
  /** Teams with at least one counted game, sorted by net rating. */
  rows: TeamStatsRow[];
  /** Top players per stat in this division. */
  leaders: Record<PlayerStatKey, PlayerLeaderRow[]>;
  /** Games a player needs to be listed (half of his team's games). */
  minGames: number;
  /** Regular-season games played by the average team. */
  teamGames: number;
}

// ---------- transfer scouting ----------

export type ScoutGroupKey = 'sht' | 'ins' | 'ply' | 'def' | 'reb';

export interface ScoutSearchFilter {
  /** 'need': the position the team needs most. */
  position: Position | 'any' | 'need';
  minAge: number;
  maxAge: number;
  /** Highest fee the club wants to pay (null: no limit). */
  maxFee: number | null;
  /** now: best help this season; future: young talents; bargain: worth most for the price; academy: other clubs' academy talents. */
  focus: 'now' | 'future' | 'bargain' | 'academy';
  /** Divisions to watch, relative to mine (default: all). */
  tier?: 'any' | 'same' | 'lower' | 'higher';
}

export type ScoutReasonDto =
  | { key: 'starter'; position: Position; gain: number }
  | { key: 'rotation'; position: Position; gain: number }
  | { key: 'depth'; position: Position }
  | { key: 'fixes'; group: ScoutGroupKey; value: number; team: number }
  | { key: 'talent'; potLo: number; potHi: number }
  | { key: 'bargain'; worth: number; price: number }
  | { key: 'fairPrice' }
  | { key: 'affordable' }
  | { key: 'producer'; eff: number }
  | { key: 'contractEnding' }
  | { key: 'character'; trait: string }
  | { key: 'prospect'; potMid: number; core: number };

export type ScoutConcernDto =
  | { key: 'overpriced'; worth: number; price: number }
  | { key: 'wages'; demand: number; room: number }
  | { key: 'aging'; age: number }
  | { key: 'noUpgrade' }
  | { key: 'injuryProne' }
  | { key: 'lazy' }
  | { key: 'notForSale' }
  | { key: 'rosterFull' };

export interface ScoutCandidateDto {
  player: MarketRow;
  /** 0..100 fit for the team. */
  fit: number;
  verdict: 'sign' | 'consider' | 'pass';
  /** Scout's estimate of what the player is really worth, and its range. */
  worth: number;
  worthLo: number;
  worthHi: number;
  /** Scout's potential range. */
  potLo: number;
  potHi: number;
  /** The main reason (first one). */
  reason: ScoutReasonDto | null;
  following: boolean;
  /** Another club's academy player. */
  academy: boolean;
}

export interface ScoutFollowDto extends ScoutCandidateDto {
  /** Game days the scout has followed the player. */
  days: number;
  ovrThen: number;
  valueThen: number;
}

export interface ScoutInfoDto {
  name: string | null;
  skill: number;
  /** +- share the worth estimate may be off on a first look (0.3 = 30%). */
  firstLookError: number;
}

export interface ScoutDto {
  scout: ScoutInfoDto;
  /** My division tier (0 = top). */
  myTier: number;
  /** Positions the team needs most (first = most). */
  needPositions: Position[];
  weakGroups: ScoutGroupKey[];
  results: ScoutCandidateDto[];
  /** How many the scout brings back from one search. */
  resultMax: number;
  /** Players the scout looked through. */
  looked: number;
  following: ScoutFollowDto[];
  followMax: number;
}

export interface ScoutReportDto {
  player: MarketRow;
  scout: ScoutInfoDto;
  fit: number;
  verdict: 'sign' | 'consider' | 'pass';
  reasons: ScoutReasonDto[];
  concerns: ScoutConcernDto[];
  potLo: number;
  potHi: number;
  worth: number;
  worthLo: number;
  worthHi: number;
  /** +- share the worth estimate may be off now. */
  worthError: number;
  /** Character bands, null when the scout cannot read it yet. */
  traits: { key: string; level: 'low' | 'mid' | 'high' }[] | null;
  /** Scout skill needed to read character (following helps). */
  traitSkillNeeded: number;
  /** Player's skill groups next to the team's top-eight average. */
  groups: { key: ScoutGroupKey; player: number; team: number }[];
  askingFee: number | null;
  salaryDemand: number;
  suggestedFee: number | null;
  following: { days: number; ovrThen: number; valueThen: number; worthThen: number } | null;
  /** Will he still improve (scout's view). */
  outlook: { kind: 'grow' | 'nearPeak' | 'peak' | 'decline'; gain: number; years: number; pace: 'fast' | 'slow' | null };
  /** Another club's academy player: he would join your academy. */
  academy: boolean;
  followCount: number;
  followMax: number;
  own: boolean;
}

// ---------- hall of fame ----------

export type TrophyKindDto = 'title' | 'final' | 'firstPlace' | 'promoted' | 'award';

export interface TrophyDto {
  season: number;
  kind: TrophyKindDto;
  league: string;
  award?: AwardKind;
  playerId?: string;
  name?: string;
}

export interface LegendDto {
  playerId: string;
  name: string;
  position: string;
  number: number | null;
  /** 0 = on the way, 1 = legend, 2 = great legend. */
  level: 0 | 1 | 2;
  /** 0..1 how close to legend status. */
  progress: number;
  seasons: number;
  first: number;
  last: number;
  gp: number;
  ppg: number;
  rpg: number;
  apg: number;
  pir: number;
  trophies: number;
  awards: number;
  /** Plays for us, for another club, or retired. */
  status: 'here' | 'elsewhere' | 'retired';
  jerseyRetired: boolean;
  canRetireJersey: boolean;
  /** Retired legends can join the staff. */
  coach: { role: string; skill: number; salary: number } | null;
  canHire: boolean;
  hired: boolean;
}

export interface RecordDto {
  key: string;
  value: number;
  name: string;
  season: number;
  playerId?: string;
  team: TeamRef | null;
  opp: TeamRef | null;
}

export interface FameDto {
  team: TeamRef;
  season: number;
  trophies: TrophyDto[];
  legends: LegendDto[];
  /** Players on the way to legend status (current players first). */
  future: LegendDto[];
  jerseys: { number: number; playerId: string; name: string; season: number }[];
  clubRecords: RecordDto[];
  leagueRecords: RecordDto[];
  /** Most points and games for the club (finished seasons). */
  careerRecords: RecordDto[];
  canLegendNight: boolean;
  legendNightDone: boolean;
  rules: { legendSeasons: number; legendPir: number; greatSeasons: number; greatWins: number; greatPir: number; longSeasons: number; longPir: number };
}

// ---------- locker room ----------

export type LockerEventKindDto = 'late' | 'fight' | 'role' | 'complaint' | 'dinner';

export interface LockerDto {
  mood: number;
  /** Where the mood is heading. */
  target: number;
  moodLog: number[];
  chemistry: number;
  /** Training effect of the mood in % (+/-). */
  trainingPct: number;
  players: {
    id: string;
    name: string;
    initials: string;
    position: string;
    morale: number;
    captain: boolean;
    leader: boolean;
    young: boolean;
    complaining: boolean;
    friends: number;
    rivals: number;
  }[];
  /** Strong bonds only (friends and rivals). */
  bonds: { a: string; b: string; value: number; reasons: string[] }[];
  event: {
    id: number;
    kind: LockerEventKindDto;
    a: { id: string; name: string };
    b: { id: string; name: string } | null;
    choices: string[];
    daysLeft: number;
    cost?: number;
  } | null;
  log: { kind: LockerEventKindDto; choice: string; a: string; b: string | null; failed: boolean; season: number; round: number }[];
  complaining: { id: string; name: string }[];
}

// ---------- press conferences ----------

export type PressTopicDto = 'bigGame' | 'streak' | 'star' | 'rumor' | 'referees' | 'youth';
export type PressToneDto = 'support' | 'pressure' | 'calm' | 'provoke';

export interface PressDto {
  done: boolean;
  opponent: string;
  questions: {
    id: number;
    topic: PressTopicDto;
    player: string;
    playerId: string | null;
    tones: PressToneDto[];
    answer: PressToneDto | null;
    effect: { team: number; fans: number; player: number; fired: boolean; fine: number } | null;
  }[];
}
