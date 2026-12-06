/**
 * One shared world with any number of human managers.
 *
 * `GameWorld` owns the engine world plus the per-club state of every person
 * (their offers, transfer list, inbox and news). `ClubSession` is the view
 * one manager gets: every query and action the UI needs, scoped to a club.
 *
 * Nothing here does I/O. The browser (single player) and the server
 * (many players) both wrap it and decide when to save.
 */
import {
  balanceVenues,
  ATTRIBUTE_GROUPS,
  POSITIONS,
  computeOvr,
  type Position,
  RULES,
  Rng,
  academyOf,
  isSentDown,
  youthSquad,
  YOUTH,
  acceptIncomingOffer,
  aiAskingFee,
  aiOffersForPlayers,
  aiMaxFee,
  aiAnswerCounter,
  acquisitionOf,
  autoRotation,
  cleanDepth,
  depthOf,
  depthProblem,
  rotationFromDepth,
  syncDepthStarters,
  TEAM_MINUTES,
  createWorld,
  efficiency,
  extendContract,
  extensionQuote,
  fairSalary,
  finishWorldSeason,
  payroll,
  playWorldDay,
  precheckOffer,
  preferredYears,
  releaseToAi,
  resolveHumanOffer,
  rosterOf,
  rosterCap,
  salaryDemand,
  scoutedPotential,
  scoutRange,
  scoutedTraits,
  traitThreshold,
  OVR_WEIGHTS,
  sortedStandings,
  teamAdvancedOf,
  playerAdvanced,
  takeOverTeam,
  teamStrength,
  wageBudget,
  wageRoom,
  dealGain,
  withMarketView,
  setGameObserver,
  setMatchOverride,
  finishMatch,
  type MatchCommand,
  sponsorOffers,
  academyUpkeep,
  academyUpgradeCost,
  addExpense,
  addRevenue,
  generateStaff,
  STAFF_ROLES,
  DEFAULT_TRAINING,
  ECONOMY,
  fitnessOf,
  injuryRisk,
  awardRace,
  autoCaptain,
  moraleOf,
  setCaptain as engineSetCaptain,
  jerseyOf,
  cleanJersey,
  type RoundTeam,
  playerLoadOf,
  type PlayerLoad,
  staffSkill,
  staffMember,
  staffPreferredYears,
  staffSalaryDemand,
  staffAcceptsExtension,
  TRAINEE_SLOTS,
  TRAINEE_SALARY,
  generateTrainee,
  traineeDay,
  staffFairSalary,
  staffValue,
  hash01,
  staffLoanFee,
  STAFF_RECALL_DAYS,
  LOAN_TEACHER_SKILL,
  licenceOf,
  licenceCap,
  licenceReady,
  specialtyOf,
  gainStaffXp,
  tickLicenceCourse,
  LICENCE_NAMES,
  LICENCE_CAP,
  LICENCE_COURSE,
  LICENCE_READY_GAP,
  XP_PER_POINT,
  mentorOf,
  grumbling,
  MENTOR_MIN_AGE,
  MENTEE_MAX_AGE,
  HARD_STREAK_LIMIT,
  CAMP_LEVELS,
  CAMP_LAST_ROUND,
  positionDistance,
  type PlayedGame,
  type SponsorDeal,
  type StaffMember,
  type StaffRole,
  type TrainingFocus,
  type TrainingLoad,
  type ScheduledGame,
  type AttributeKey,
  type League,
  type Player,
  type StatLine,
  type Tactics,
  type Team,
  type World,
  scoutOpponent,
  planPlayers,
  suggestMatchups,
  sanitizePlan,
  REPORT_AREAS,
  SCOUT_FOLLOW_MAX,
  isAcademyDeal,
  SCOUT_GROUPS,
  TRAIT_READ_SKILL,
  teamNeeds,
  scoutEstimate,
  scoutPotRange,
  scoutFit,
  scoutResultCount,
  scoutSkillFactor,
  playerWishes,
  refusalReasons,
  clubStance,
  type FitReport,
  type TeamNeeds,
} from '@basketbam/engine';
import type { RefusalReason } from '@basketbam/engine';
import { LIVE_STEP_MS, addLiveOrder, liveDayEndsAt, liveDayOver, livePlayers, liveResult, liveStarters, planLiveDay, replayLive, stepCount, stepsAt, onCourtIds as liveOn, playerCondition, type LiveDaySave } from './live.js';
import { pressAfterDay, pressAnswerAction, pressQuery, pressSkipAction, type PressConference } from './press.js';
import { ensureLocker, lockerAfterDay, lockerChoiceAction, lockerQuery } from './locker.js';
import { fameQuery, hireLegendAction, legendNightAction, retireJerseyAction } from './fame.js';
import type {
  LiveBrief,
  LiveGameDto,
  LiveBenchDto,
  LiveOrderDto,
  PressDto,
  LockerDto,
  FameDto,
  OpponentReportDto,
  ScoutCandidateDto,
  ScoutDto,
  ScoutFollowDto,
  ScoutInfoDto,
  ScoutReportDto,
  ScoutSearchFilter,
  GamePlanDto,
  YouthDto,
  YouthPlayerRow,
  YouthGameDto,
  ActionResult,
  PlayerCondition,
  StaffNote,
  TrainingPlayerDto,
  DayReport,
  Decision,
  SaleInfo,
  DivisionRef,
  ExtensionDto,
  GameResultDto,
  MarketDto,
  NegotiationsDto,
  NegotiationDto,
  MarketFilter,
  MarketRow,
  NewsItem,
  OfferQuoteDto,
  Overview,
  PlayerCard,
  PlayerRow,
  RosterRow,
  RosterSkills,
  PlayerReport,
  RosterDto,
  DepthDto,
  DepthInput,
  StandingRow,
  StandingsDto,
  LeagueStatsDto,
  PlayerLeaderRow,
  PlayerStatKey,
  TeamStatKey,
  TeamStatsRow,
  StarterClub,
  TeamRef,
  BoxLine,
  PlayEvent,
  FixtureDto,
  ScheduleDto,
  GameReportDto,
  ClubDto,
  SponsorDto,
  StaffDto,
  TrainingDto,
  StaffMarketDto,
  StaffExtensionDto,
  StaffAcademyDto,
  TraineeDto,
  StaffDealDto,
  StaffExchangeRow,
  StaffLoanOutDto,
  TrainingAdvice,
  HumanOfferDto,
  LoanDto,
  LoanListingDto,
  LoanMarketDto,
  LoanMarketRow,
  LoanReportDto,
  ContractsDto,
  ContractPlayerDto,
  ContractNote,
  ContractVerdict,
  HonoursDto,
  RoundTeamDto,
  AwardDto,
  AwardKind,
  SquadWarning,
} from './dto.js';
import { LOWER_IS_BETTER, PLAYER_STAT_KEYS, TEAM_STAT_KEYS } from './dto.js';

export interface MyOffer {
  id: string;
  playerId: string;
  fee: number;
  salary: number;
  years: number;
  day: number;
  /** Loan instead of a permanent transfer. */
  kind?: 'transfer' | 'loan';
}

/** One offer the club made, kept for the negotiations page. */
export interface OfferLogEntry {
  id: string;
  playerId: string;
  playerName: string;
  /** Club that owned him when the offer was made (null: free agent or own player). */
  clubId: string | null;
  /** 'sale': another club's offer for one of this club's players. */
  kind: 'transfer' | 'loan' | 'extension' | 'sale';
  toPerson?: boolean;
  /** Haggling so far, oldest first ('me' = this club). */
  steps?: { by: 'me' | 'them'; fee: number }[];
  /** sale: what this club had paid for him. */
  paid?: number;
  fee: number;
  salary: number;
  years: number;
  day: number;
  season: number;
  round: number;
  status: 'pending' | 'accepted' | 'rejected' | 'withdrawn' | 'expired';
  answeredDay?: number;
  /** OfferOutcome reason, or 'ownerDeclined' when a person said no. */
  reason?: string;
  why?: RefusalReason[];
  /** The least the club wanted when the fee was too low (null: not for sale). */
  askingFee?: number | null;
}

const OFFER_LOG_KEEP = 60;

/** Put an entry at the top of a club's negotiations history. */
function addLog(m: ManagerState, entry: OfferLogEntry): void {
  for (const k of Object.keys(entry) as (keyof OfferLogEntry)[]) if (entry[k] === undefined) delete entry[k];
  const log = (m.offerLog ??= []);
  log.unshift(entry);
  if (log.length > OFFER_LOG_KEEP) m.offerLog = log.filter((x, i) => i < OFFER_LOG_KEEP || x.status === 'pending');
}

/** One more step of haggling on a club's history entry (and the fee now on the table). */
function logStep(m: ManagerState | undefined, id: string, by: 'me' | 'them', fee: number): void {
  const e = m?.offerLog?.find((x) => x.id === id);
  if (!e) return;
  (e.steps ??= []).push({ by, fee });
  if (by === 'them' || e.kind !== 'sale') e.fee = fee;
}

/** Record the answer to a pending offer in the club's negotiations history. */
function settleOffer(m: ManagerState | undefined, id: string, day: number, patch: Partial<OfferLogEntry>): void {
  const e = m?.offerLog?.find((x) => x.id === id);
  if (!e || e.status !== 'pending') return;
  Object.assign(e, { answeredDay: day }, patch);
  for (const k of Object.keys(e) as (keyof OfferLogEntry)[]) if (e[k] === undefined) delete e[k];
}

/** An offer from one person's club to another person's club, waiting for the owner. */
export interface HumanOffer {
  id: string;
  fromTeamId: string;
  toTeamId: string;
  playerId: string;
  fee: number;
  salary: number;
  years: number;
  kind: 'transfer' | 'loan';
  day: number;
  /** Loan: minutes per game the borrower promises. */
  minMinutes?: number;
  /** The owner asked for this fee instead: now the buyer answers. */
  counterFee?: number;
  /** Times the owner asked for more. */
  rounds?: number;
}

export interface Loan {
  playerId: string;
  fromTeamId: string;
  toTeamId: string;
  fee: number;
  untilSeason: number;
  /** Game day the loan began (loans made before tracking: unknown). */
  startDay?: number;
  /** Minutes per game the borrower promised (0 or missing: no promise). */
  minMinutes?: number;
  startOvr?: number;
  /** Skill groups on the first day, to show how he grew. */
  startSkills?: RosterSkills;
  /** His season totals and the borrower's played games when last checked. */
  seenStats?: StatLine;
  seenTeamGames?: number;
  /** The borrower's games since the loan began (newest last). */
  games?: LoanGame[];
  /** OVR after each game day on loan. */
  ovrLog?: number[];
  /** The owner was told the minutes promise is broken. */
  warned?: boolean;
}

/** One of the borrower's games while the player is on loan. */
export interface LoanGame {
  day: number;
  oppId: string;
  home: boolean;
  /** Borrower's score first. */
  score: [number, number];
  /** Did not play. */
  dnp: boolean;
  min: number;
  pts: number;
  reb: number;
  ast: number;
  eff: number;
}

/** A player the person offers to other clubs for a loan, and the minutes they must promise. */
export interface LoanListing {
  playerId: string;
  minMinutes: number;
}

/** A finished match kept for the clubs run by people. */
export interface StoredReport {
  gameId: string;
  season: number;
  round: number;
  playoff: boolean;
  homeId: string;
  awayId: string;
  score: [number, number];
  periods: [number, number][];
  overtimes: number;
  attendance: number;
  box: [BoxLine[], BoxLine[]];
  events: PlayEvent[] | null;
  /** Second-team game. */
  youth?: boolean;
}

export interface IncomingSaved {
  id: string;
  playerId: string;
  buyerId: string;
  fee: number;
  expiresDay: number;
  /** A loan request (the club wants to borrow him), not a transfer bid. */
  kind?: 'loan';
  minMinutes?: number;
  /** Hidden: the most the club pays after haggling. */
  maxFee?: number;
  /** Times the person asked for more. */
  rounds?: number;
  /** The club said this is its last offer. */
  final?: boolean;
  /** The person's latest asking price. */
  asked?: number;
}

/** Everything that belongs to one person's club besides the engine data. */
export interface ManagerState {
  userId: string;
  teamId: string;
  joinedDay: number;
  /** Last time (ms since epoch) the person did anything. Used to free inactive clubs. */
  lastActive: number;
  listed: string[];
  myOffers: MyOffer[];
  incoming: IncomingSaved[];
  news: NewsItem[];
  /** Latest match reports of this club (newest last). */
  reportIds?: string[];
  /** Latest second-team match reports (newest last). */
  youthReportIds?: string[];
  /** Sponsor deals the person may switch to early in the season, by slot. */
  sponsorOffers?: Record<string, SponsorDeal[]>;
  /** Players the club's scout follows. */
  scouting?: ScoutFollow[];
  /** Players offered to other clubs for a loan. */
  loanListed?: LoanListing[];
  /** Offers this club made, newest first (negotiations page). */
  offerLog?: OfferLogEntry[];
  /** Players whose ending contract the person chose not to renew. */
  letGo?: string[];
  /** Press conference before the next game (open until the next game day). */
  press?: PressConference;
  /** Bids from computer clubs for this club's listed staff. */
  staffBids?: StaffBid[];
}

/** A computer club's bid for a listed staff member (answered by the person). */
export interface StaffBid {
  id: string;
  staffId: string;
  buyerId: string;
  fee: number;
  expiresDay: number;
  /** A loan request until the season ends, not a buyout. */
  kind?: 'loan';
}

/** A player the scout follows, with what he looked like on the first day. */
export interface ScoutFollow {
  playerId: string;
  day: number;
  ovr: number;
  value: number;
  worth: number;
  /** Club he played for when the scout last looked (null: free agent). */
  teamId: string | null;
}

export interface WorldSave {
  v: 2;
  world: World;
  /** Game days played in this world. */
  day: number;
  /** Keyed by team id. */
  managers: Record<string, ManagerState>;
  nextId: number;
  reports?: Record<string, StoredReport>;
  humanOffers?: HumanOffer[];
  loans?: Loan[];
  /** Home and away games of the current season were spread (older worlds get it on the next game day). */
  venuesBalanced?: boolean;
  /** In-season training steps and progress tracking are on (older worlds switch on the next game day). */
  trainingV2?: boolean;
  /** Playoffs in every division, the playoff champion goes up (switched on at the start of a season). */
  allPlayoffs?: boolean;
  /** Today's games of people's clubs being played live (the game day runs when they are over). */
  live?: LiveDaySave;
}

export interface Branding {
  name: string;
  abbrev: string;
  color: string;
}

/** Days an AI offer for one of your players stays open. */
const INCOMING_DAYS = 2;
/** Borrower games kept per loan. */
const LOAN_GAMES_KEEP = 40;
/** A loan can be ended early after this many game days (sooner and free when the minutes promise is broken). */
export const LOAN_RECALL_DAYS = 5;
/** Share of the loan fee paid back to the borrower when the owner ends the loan early. */
export const LOAN_RECALL_REFUND = 0.5;
/** Minutes promises a person can ask for. */
export const LOAN_MINUTES = [0, 10, 15, 20, 25] as const;
const NEWS_KEEP = 40;

export interface WorldDayResult {
  played: boolean;
  seasonEnded: boolean;
  /** One report per managed club. */
  reports: Record<string, DayReport>;
}

export class GameWorld {
  constructor(readonly save: WorldSave) {}

  static create(seed: number, tiers = 3): GameWorld {
    return new GameWorld({ v: 2, world: createWorld(seed, tiers), day: 0, managers: {}, nextId: 1 });
  }

  get world(): World {
    return this.save.world;
  }

  // ---------- membership ----------

  clubOf(userId: string): string | null {
    for (const m of Object.values(this.save.managers)) if (m.userId === userId) return m.teamId;
    return null;
  }

  managerCount(): number {
    return Object.keys(this.save.managers).length;
  }

  /** AI clubs in the lowest tier that a newcomer can take over (as planned: everyone starts at the bottom). */
  freeClubs(): StarterClub[] {
    const world = this.world;
    const bottom = Math.max(...world.divisions.map((d) => d.tier));
    const out: StarterClub[] = [];
    for (const d of world.divisions.filter((x) => x.tier === bottom)) {
      for (const t of d.league.teams) {
        if (t.controller !== 'ai') continue;
        out.push({
          id: t.id,
          name: teamName(t),
          division: { key: d.league.id, tier: d.tier, index: d.index },
          strength: round1(teamStrength(d.league, t)),
          cash: t.finances.cash,
          fans: t.finances.fans,
        });
      }
    }
    return out.sort((a, b) => a.division.index - b.division.index || b.strength - a.strength);
  }

  /** A person takes over a free AI club, renames it and inherits everything. */
  join(userId: string, teamId: string, branding: Branding, now = Date.now()): ActionResult {
    if (this.clubOf(userId)) return { ok: false, reason: 'hasClub' };
    if (!this.freeClubs().some((c) => c.id === teamId)) return { ok: false, reason: 'clubTaken' };
    const lg = leagueOfTeam(this.world, teamId);
    if (!lg) return { ok: false, reason: 'noTeam' };
    const name = branding.name.trim().replace(/\s+/g, ' ');
    if (name.length < 2) return { ok: false, reason: 'nameShort' };
    if (name.length > 30) return { ok: false, reason: 'nameLong' };
    const lower = name.toLowerCase();
    const taken = this.world.divisions.some((d) => d.league.teams.some((t) => t.id !== teamId && (teamName(t).toLowerCase() === lower || t.name.toLowerCase() === lower)));
    if (taken) return { ok: false, reason: 'nameTaken' };
    const color = /^#[0-9a-fA-F]{6}$/.test(branding.color) ? branding.color : '#1D4ED8';
    const abbrev = (branding.abbrev || name).replace(/[^\p{L}\p{N}]/gu, '').slice(0, 3) || 'BBM';
    const team = takeOverTeam(lg, teamId, userId, { name, abbrev, colors: [color, '#FFFFFF'], city: '' });
    // takeOverTeam keeps the city; a person's club shows only its own name.
    team.city = '';
    team.training ??= { ...DEFAULT_TRAINING };
    ensureLocker(team);
    // Start with the AI's captain choice; the person can change it on the roster screen.
    if (team.rotation.length === 0) autoRotation(lg, team);
    autoCaptain(lg, team);
    // A new manager starts with everyone in the first team.
    for (const p of rosterOf(lg, team.id)) delete p.secondTeam;
    autoRotation(lg, team);
    this.save.managers[teamId] = { userId, teamId, joinedDay: this.save.day, lastActive: now, listed: [], myOffers: [], incoming: [], news: [] };
    new ClubSession(this, this.save.managers[teamId]!).refreshSponsorOffers();
    return { ok: true };
  }

  /** The person leaves: the club goes back to the AI and becomes free for someone else. */
  leave(userId: string): ActionResult {
    const teamId = this.clubOf(userId);
    if (!teamId) return { ok: false, reason: 'noClub' };
    const lg = leagueOfTeam(this.world, teamId);
    if (lg) {
      const team = releaseToAi(lg, teamId);
      delete team.locker;
      autoRotation(lg, team);
    }
    delete this.save.managers[teamId];
    return { ok: true };
  }

  /** Clubs whose manager did nothing for `days` days go back to the AI. Returns the freed team ids. */
  releaseInactive(now: number, days: number): string[] {
    const freed: string[] = [];
    for (const m of Object.values(this.save.managers)) {
      if (now - m.lastActive > days * 86_400_000) {
        this.leave(m.userId);
        freed.push(m.teamId);
      }
    }
    return freed;
  }

  /** The clock live games run on (the server sets its own). */
  clock: () => number = Date.now;
  /** Real time per live possession (shorter for test servers). */
  liveStepMs = LIVE_STEP_MS;

  /**
   * A game day is due: freeze the games of people's clubs and start them live.
   * Returns false when none of them plays today (then run playDay at once).
   */
  startLive(at: number): boolean {
    if (this.save.live) return true;
    const plan = planLiveDay(this.world, new Set(Object.keys(this.save.managers)), at, this.save.day, this.liveStepMs);
    if (!plan) return false;
    this.save.live = plan;
    return true;
  }

  get liveDay(): LiveDaySave | null {
    return this.save.live ?? null;
  }

  /** Every live game has been played out (time to run the game day). */
  liveOver(now: number): boolean {
    return !!this.save.live && liveDayOver(this.save.live, now);
  }

  liveEndsAt(): number | null {
    return this.save.live ? liveDayEndsAt(this.save.live) : null;
  }

  /** A manager's order during their live game (`at` = when it was given). */
  liveCommand(teamId: string, gameId: string, cmd: MatchCommand, at: number): ActionResult {
    const day = this.save.live;
    const g = day?.games.find((x) => x.gameId === gameId);
    if (!day || !g) return { ok: false, reason: 'noLiveGame' };
    const side = g.homeId === teamId ? 0 : g.awayId === teamId ? 1 : null;
    if (side === null) return { ok: false, reason: 'notYourGame' };
    if (!isMatchCommand(cmd)) return { ok: false, reason: 'badOrder' };
    const err = addLiveOrder(day, g, side, cmd, at);
    return err ? { ok: false, reason: err } : { ok: true };
  }

  session(teamId: string): ClubSession {
    const m = this.save.managers[teamId];
    if (!m) throw new Error('not a managed club');
    return new ClubSession(this, m);
  }

  // ---------- the game day ----------

  /** Play one game day for the whole world (or close the season when everything is played). */
  playDay(): WorldDayResult {
    const s = this.save;
    const world = s.world;
    // Worlds made before home/away games were spread: fix the games still to play (once).
    if (!s.venuesBalanced) {
      for (const d of world.divisions) balanceVenues(d.league.schedule);
      s.venuesBalanced = true;
    }
    // Worlds made before in-season training steps: develop every few rounds, track people's clubs (once).
    if (!s.trainingV2) {
      for (const d of world.divisions) d.league.config.progressionEveryRounds = 3;
      for (const m of Object.values(s.managers)) {
        const t = this.findTeam(m.teamId);
        if (t) t.training ??= { ...DEFAULT_TRAINING };
      }
      s.trainingV2 = true;
    }
    // Worlds made with playoffs only in the top league: every group gets playoffs, from the first day of a new season.
    if (!s.allPlayoffs && world.divisions.every((d) => d.league.phase === 'regular' && !d.league.schedule.some((g) => g.result))) {
      world.config.playoffsOnlyInTop = false;
      world.config.promotionBy = 'playoffs';
      for (const d of world.divisions) d.league.config.playoffTeams = world.config.group.playoffTeams;
      s.allPlayoffs = true;
    }
    const managers = Object.values(s.managers);
    const sessions = managers.map((m) => new ClubSession(this, m));
    const fresh = new Map<string, NewsItem[]>(managers.map((m) => [m.teamId, []]));
    const myGame = new Map<string, GameResultDto | null>();
    const before = new Map(
      sessions.map((c) => {
        const lg = c.myLeague;
        return [
          c.teamId,
          {
            lg,
            playedIds: new Set(lg.schedule.filter((g) => g.result).map((g) => g.id)),
            roster: new Map(rosterOf(lg, c.teamId).map((p) => [p.id, fullName(p)])),
            div: c.divRef(lg),
            rank: c.standingRows(lg).findIndex((r) => r.team.id === c.teamId) + 1,
            season: lg.season,
            histLen: lg.history.length,
            lastRoundTeam: lg.roundTeams?.at(-1),
          },
        ];
      }),
    );

    const retraining = new Map<string, { teamId: string; from: string }>();
    for (const c of sessions) for (const id of Object.keys(c.myTeam.training?.retrain ?? {})) {
      const p = c.myLeague.players[id];
      if (p) retraining.set(id, { teamId: c.teamId, from: p.position });
    }
    const managed = new Set(managers.map((m) => m.teamId));
    setGameObserver({
      wants: (_lg, game) => managed.has(game.homeId) || managed.has(game.awayId),
      played: (lg, pg) => this.storeReport(lg, pg),
      youthPlayed: (lg, pg, extra) => {
        if (managed.has(pg.game.homeId) || managed.has(pg.game.awayId)) this.storeReport(lg, pg, extra);
      },
    });
    // Games played live today: take their results (with the managers' orders) as they were watched.
    const live = s.live;
    if (live) {
      const byId = new Map(live.games.map((g) => [g.gameId, g]));
      setMatchOverride((game) => {
        const lg = byId.get(game.id);
        return lg && lg.homeId === game.homeId && lg.awayId === game.awayId ? liveResult(lg) : null;
      });
    }
    let played: boolean;
    try {
      played = playWorldDay(world);
    } finally {
      setGameObserver(null);
      setMatchOverride(null);
    }
    delete s.live;
    let seasonEnded = false;
    if (played) {
      for (const c of sessions) {
        const me = c.teamId;
        const lg = c.myLeague;
        const was = before.get(me)!.playedIds;
        const g = lg.schedule.find((x) => x.result && !was.has(x.id) && (x.homeId === me || x.awayId === me));
        myGame.set(me, g?.result ? c.resultDto(lg, g.homeId === me, g.result.homeScore, g.result.awayScore, g.homeId === me ? g.awayId : g.homeId) : null);
        const b = before.get(me)!;
        // Own players in today's team of the round, and season awards when the season closed today.
        const rt = lg.roundTeams?.at(-1);
        if (rt && rt !== b.lastRoundTeam) {
          rt.players.forEach((x, i) => {
            if (x.teamId === me) fresh.get(me)!.push(c.addNews('roundTeam', { player: x.name, playerId: x.id, pir: x.pir, best: i === 0 ? 1 : 0 }));
          });
        }
        if (lg.history.length > b.histLen) {
          for (const a of lg.history.at(-1)?.awards ?? []) {
            if (a.teamId === me) fresh.get(me)!.push(c.addNews('award', { player: a.name, playerId: a.playerId, award: a.kind, season: lg.history.at(-1)!.season }));
          }
        }
      }
      // Players on loan: log their games; tell the owner when the minutes promise is broken.
      for (const l of this.trackLoans()) {
        const owner = s.managers[l.fromTeamId];
        const p = this.findPlayer(l.playerId)?.p;
        const to = this.findTeam(l.toTeamId);
        if (!owner || !p || !to) continue;
        fresh.get(owner.teamId)?.push(new ClubSession(this, owner).addNews('loanMinutesLow', { player: fullName(p), playerId: p.id, team: teamName(to), min: l.minMinutes ?? 0 }));
      }
    } else {
      // Loans end with the season: players go home before contracts and the off-season run.
      for (const loan of s.loans ?? []) {
        const back = this.endLoan(loan);
        const from = s.managers[loan.fromTeamId];
        const to = s.managers[loan.toTeamId];
        if (back && from) new ClubSession(this, from).addNews('loanEnded', { player: back, playerId: loan.playerId });
        if (back && to) new ClubSession(this, to).addNews('loanEnded', { player: back, playerId: loan.playerId });
      }
      s.loans = [];
      // Staff loans end too.
      for (const { st } of this.allStaff()) {
        if (!st.loan) continue;
        const owner = s.managers[st.loan.fromTeamId];
        const borrower = st.teamId ? s.managers[st.teamId] : undefined;
        const name = `${st.firstName} ${st.lastName}`;
        const gain = st.skill - st.loan.skillStart;
        this.returnStaffLoan(st);
        if (owner) new ClubSession(this, owner).addNews('staffLoanEnded', { name, gain });
        if (borrower) new ClubSession(this, borrower).addNews('staffLoanEnded', { name, gain });
      }
      const report = finishWorldSeason(world);
      seasonEnded = true;
      for (const c of sessions) {
        const me = c.teamId;
        const b = before.get(me)!;
        // Newest news shows first: departures, then the season summary, then promotion and the new season on top.
        const now = new Set(rosterOf(c.myLeague, me).map((p) => p.id));
        for (const [id, name] of b.roster) {
          const p = this.findPlayer(id)?.p;
          if (!now.has(id) && (!p || p.teamId !== me)) fresh.get(me)!.push(c.addNews('contractEnded', { player: name, playerId: id }));
        }
        fresh.get(me)!.push(c.addNews('seasonEnd', { season: b.season, rank: b.rank, tier: b.div.tier, index: b.div.index }));
        const mv = report.movements.find((x) => x.teamId === me);
        const to = c.divRef(c.myLeague);
        if (mv) fresh.get(me)!.push(c.addNews(mv.kind === 'promoted' ? 'promoted' : 'relegated', { tier: to.tier, index: to.index }));
        fresh.get(me)!.push(c.addNews('newSeason', { season: c.myLeague.season, tier: to.tier, index: to.index }));
        c.m.listed = c.m.listed.filter((id) => now.has(id));
        if (c.myTeam.rotation.length === 0) autoRotation(c.myLeague, c.myTeam);
        c.refreshSponsorOffers();
      }
    }
    // Locker rooms of people's clubs move every game day.
    if (played) for (const c of sessions) fresh.get(c.teamId)!.push(...lockerAfterDay(this, c, myGame.get(c.teamId)?.won ?? null));
    // Journalists call a press conference before big games.
    if (played) for (const c of sessions) fresh.get(c.teamId)!.push(...pressAfterDay(this, c, this.rng()));
    for (const [id, r] of retraining) {
      const p = this.findPlayer(id)?.p;
      const m = s.managers[r.teamId];
      if (p && m && p.teamId === r.teamId && p.position !== r.from) fresh.get(r.teamId)?.push(new ClubSession(this, m).addNews('retrained', { player: fullName(p), pos: p.position }));
    }
    // People's staff: licence courses count down every day, experience grows on game days.
    for (const c of sessions) {
      for (const st of c.myStaffMembers()) {
        st.licence ??= licenceOf(st);
        if (tickLicenceCourse(st)) fresh.get(c.teamId)!.push(c.addNews('licenceDone', { name: `${st.firstName} ${st.lastName}`, licence: LICENCE_NAMES[st.licence] ?? '' }));
        else if (played && !st.courseDaysLeft) gainStaffXp(st);
      }
      // Staff academy: trainees learn on game days from the club's person in their role.
      if (played) for (const st of c.myTrainees()) traineeDay(st, staffSkill(c.leagueOf(), c.teamOf(), st.role));
      // Staff market: computer clubs bid for listed staff.
      fresh.get(c.teamId)!.push(...c.staffMarketDay(s.day));
    }
    // Staff on loan learn on the job (people's clubs already count experience for their own staff).
    if (played)
      for (const { st, lg } of this.allStaff()) {
        if (!st.loan) continue;
        if (st.trainee) traineeDay(st, LOAN_TEACHER_SKILL);
        else if (lg.teams.find((t) => t.id === st.teamId)?.controller !== 'human') gainStaffXp(st);
      }
    s.day += 1;
    // Offers between people wait three days for an answer.
    s.humanOffers = (s.humanOffers ?? []).filter((o) => {
      const keep = s.day - o.day <= 3 && s.managers[o.toTeamId] && s.managers[o.fromTeamId];
      if (!keep) settleOffer(s.managers[o.fromTeamId], o.id, s.day, { status: 'expired' });
      return keep;
    });

    // Offers made before today are answered now, oldest first across all people
    // (first come, first served when two people want the same player).
    const due = managers
      .flatMap((m) => m.myOffers.filter((o) => o.day < s.day).map((o) => ({ m, o })))
      .sort((a, b) => a.o.day - b.o.day || idNum(a.o.id) - idNum(b.o.id));
    for (const m of managers) m.myOffers = m.myOffers.filter((o) => o.day >= s.day);
    for (const { m, o } of due) {
      const c = new ClubSession(this, m);
      const found = this.findPlayer(o.playerId);
      if (!found) continue;
      const name = fullName(found.p);
      const fromTeam = found.p.teamId ? this.findTeam(found.p.teamId) : undefined;
      let res: { ok: boolean; reason?: string };
      let why: RefusalReason[] | undefined;
      const asking = o.kind === 'loan' ? this.aiLoanFee(found.p) : aiAskingFee(found.lg, found.p);
      if (fromTeam && fromTeam.controller !== 'ai') res = { ok: false, reason: 'humanOwner' };
      else if (o.kind === 'loan') res = this.resolveAiLoan(m.teamId, o);
      else
        res = withMarketView(world, (view) => {
          const r = resolveHumanOffer(view, m.teamId, o.playerId, { fee: o.fee, salary: o.salary, years: o.years }, this.rng());
          const buyer = view.teams.find((t) => t.id === m.teamId);
          if (!r.ok && r.reason === 'playerRefused' && buyer) why = refusalReasons(view, found.p, buyer, o.salary, o.years);
          return r;
        });
      settleOffer(m, o.id, s.day, {
        status: res.ok ? 'accepted' : 'rejected',
        reason: res.ok ? undefined : res.reason ?? 'rejected',
        why,
        askingFee: res.reason === 'feeTooLow' || res.reason === 'notForSale' ? asking : undefined,
      });
      if (o.kind === 'loan') {
        fresh.get(m.teamId)!.push(c.addNews(res.ok ? 'loanIn' : 'loanRefused', { player: name, playerId: o.playerId, team: fromTeam ? teamName(fromTeam) : '' }));
        continue;
      }
      if (res.ok) {
        fresh.get(m.teamId)!.push(c.addNews('offerAccepted', { player: name, playerId: o.playerId, team: fromTeam ? teamName(fromTeam) : '', fee: o.fee }));
      } else {
        fresh.get(m.teamId)!.push(c.addNews('offerRejected', { player: name, playerId: o.playerId, team: fromTeam ? teamName(fromTeam) : '', reason: res.reason ?? 'rejected' }));
      }
    }

    // AI interest in people's players.
    for (const m of managers) {
      const c = new ClubSession(this, m);
      m.incoming = m.incoming.filter((o) => o.expiresDay > s.day && c.myLeague.players[o.playerId]?.teamId === m.teamId);
      const listed = new Set(m.listed);
      const offers = withMarketView(world, (view) => aiOffersForPlayers(view, m.teamId, listed, this.rng(), 2)).filter((o) => !this.loanOf(o.playerId));
      for (const o of offers) {
        if (m.incoming.some((x) => x.playerId === o.playerId && x.buyerId === o.buyerId)) continue;
        const id = `i${s.nextId++}`;
        const maxFee = aiMaxFee(this.findTeam(o.buyerId), o, `${world.id}:${id}`);
        m.incoming.push({ id, playerId: o.playerId, buyerId: o.buyerId, fee: o.fee, expiresDay: s.day + INCOMING_DAYS, maxFee });
        const p = c.myLeague.players[o.playerId];
        if (p) addLog(m, { id, playerId: p.id, playerName: fullName(p), clubId: o.buyerId, kind: 'sale', paid: acquisitionOf(p, world.divisions.map((d) => d.league)).fee, fee: o.fee, salary: 0, years: 0, day: s.day, season: c.myLeague.season, round: c.myLeague.round, status: 'pending', steps: [{ by: 'them', fee: o.fee }] });
      }
      if (m.loanListed?.length) {
        m.loanListed = m.loanListed.filter((x) => c.myLeague.players[x.playerId]?.teamId === m.teamId);
        m.incoming.push(...this.aiLoanRequests(m));
      }
      // Offers for my players that are gone (expired, player left) end in the history too.
      for (const e of m.offerLog ?? [])
        if (e.kind === 'sale' && e.status === 'pending' && !m.incoming.some((x) => x.id === e.id) && !(s.humanOffers ?? []).some((x) => x.id === e.id))
          settleOffer(m, e.id, s.day, { status: 'expired' });
    }

    // Scouts keep track of the players they follow.
    for (const m of managers) {
      if (!m.scouting?.length) continue;
      const c = new ClubSession(this, m);
      m.scouting = m.scouting.filter((f) => {
        const found = this.findPlayer(f.playerId);
        if (!found || found.p.status === 'retired' || found.p.teamId === m.teamId) return false;
        const now = found.p.teamId;
        if (now !== f.teamId) {
          const to = now ? this.findTeam(now) : undefined;
          if (to) fresh.get(m.teamId)!.push(c.addNews('scoutMoved', { player: fullName(found.p), playerId: f.playerId, team: teamName(to) }));
          f.teamId = now;
        }
        return true;
      });
    }

    const reports: Record<string, DayReport> = {};
    for (const m of managers) reports[m.teamId] = { played, seasonEnded, news: fresh.get(m.teamId) ?? [], myGame: myGame.get(m.teamId) ?? null };
    return { played, seasonEnded, reports };
  }

  // ---------- match reports ----------

  /** `trialists` given = a second-team game (kept under its own id, without play-by-play). */
  private storeReport(lg: League, pg: PlayedGame, youthTrialists?: Record<string, Player>): void {
    const s = this.save;
    s.reports ??= {};
    const g = pg.game;
    const r = pg.result;
    const youth = youthTrialists !== undefined;
    const trialists = youthTrialists ?? pg.trialists;
    const reportId = youth ? `y${g.id}` : g.id;
    const nameOf = (id: string) => {
      const p = lg.players[id] ?? trialists?.[id] ?? this.findPlayer(id)?.p;
      return p ? `${p.firstName[0] ?? ''}. ${p.lastName}` : '?';
    };
    const sides = [g.homeId, g.awayId] as const;
    const box = sides.map((teamId, side) => {
      const t = lg.teams.find((x) => x.id === teamId);
      // Box lines follow the lineup order: the first five started.
      const starters = new Set(youth ? Object.keys(r.box[side] ?? {}).slice(0, 5) : (t?.rotation ?? []).slice(0, 5));
      return Object.entries(r.box[side] ?? {})
        .filter(([, l]) => l.min > 0)
        .map(([pid, l]): BoxLine => {
          const p = lg.players[pid] ?? trialists?.[pid];
          return {
            playerId: pid,
            name: p ? `${p.firstName} ${p.lastName}` : '?',
            position: p?.position ?? '',
            starter: starters.has(pid),
            min: Math.round(l.min),
            pts: l.pts,
            reb: l.orb + l.drb,
            ast: l.ast,
            stl: l.stl,
            blk: l.blk,
            tov: l.tov,
            pf: l.pf,
            fgm: l.fgm,
            fga: l.fga,
            tpm: l.tpm,
            tpa: l.tpa,
            ftm: l.ftm,
            fta: l.fta,
            eff: efficiency(l),
          };
        })
        .sort((a, b) => Number(b.starter) - Number(a.starter) || b.min - a.min);
    }) as [BoxLine[], BoxLine[]];
    const events: PlayEvent[] = (youth ? [] : r.events)
      .filter((e) => e.type !== 'sub' || e.playerId)
      .map((e) => ({
        period: e.period,
        clock: Math.round(e.clock),
        side: e.side,
        type: e.type,
        ...(e.playerId ? { player: nameOf(e.playerId), playerId: e.playerId } : {}),
        ...(e.otherId ? { other: nameOf(e.otherId), otherId: e.otherId } : {}),
        ...(e.shot ? { shot: e.shot } : {}),
        score: e.score,
      }));
    s.reports[reportId] = {
      gameId: reportId,
      season: lg.season,
      round: g.round,
      playoff: g.playoff,
      homeId: g.homeId,
      awayId: g.awayId,
      score: r.score,
      periods: r.periods,
      overtimes: r.overtimes,
      attendance: g.result?.attendance ?? 0,
      box,
      events: youth ? null : events,
      ...(youth ? { youth: true } : {}),
    };
    for (const teamId of sides) {
      const m = s.managers[teamId];
      if (!m) continue;
      if (youth) m.youthReportIds = [...(m.youthReportIds ?? []).filter((id) => id !== reportId), reportId];
      else m.reportIds = [...(m.reportIds ?? []).filter((id) => id !== g.id), g.id];
    }
    this.trimReports();
  }

  /** Keep box scores of the last 40 games per club, play-by-play of the last 6. */
  private trimReports(): void {
    const s = this.save;
    const keep = new Set<string>();
    const keepEvents = new Set<string>();
    for (const m of Object.values(s.managers)) {
      m.reportIds = (m.reportIds ?? []).slice(-40);
      for (const id of m.reportIds) keep.add(id);
      for (const id of m.reportIds.slice(-6)) keepEvents.add(id);
      m.youthReportIds = (m.youthReportIds ?? []).slice(-12);
      for (const id of m.youthReportIds) keep.add(id);
    }
    for (const id of Object.keys(s.reports ?? {})) {
      const r = s.reports![id]!;
      if (!keep.has(id)) delete s.reports![id];
      else if (!keepEvents.has(id)) r.events = null;
    }
  }

  // ---------- loans ----------

  /** An AI club lends a player if he is not one of its key men and the fee is fair. */
  aiLoanFee(p: Player): number | null {
    if (!p.teamId || p.status !== 'roster') return null;
    if ((this.save.loans ?? []).some((l) => l.playerId === p.id)) return null;
    const lg = leagueOfTeam(this.world, p.teamId);
    const owner = lg?.teams.find((t) => t.id === p.teamId);
    if (!lg || !owner || owner.controller !== 'ai') return null;
    const roster = rosterOf(lg, owner.id).sort((a, b) => b.ovr - a.ovr);
    if (roster.length <= RULES.rosterMin) return null;
    const rank = roster.findIndex((q) => q.id === p.id);
    if (rank < 7 || p.age > 30) return null;
    return Math.max(10_000, Math.round((p.marketValue * 0.12) / 1000) * 1000);
  }

  private resolveAiLoan(buyerId: string, o: MyOffer): { ok: boolean; reason?: string } {
    const found = this.findPlayer(o.playerId);
    if (!found) return { ok: false, reason: 'gone' };
    const fee = this.aiLoanFee(found.p);
    if (fee === null) return { ok: false, reason: 'notForSale' };
    if (o.fee < fee) return { ok: false, reason: 'feeTooLow' };
    return this.startLoan(buyerId, found.p, o.fee);
  }

  /** Move a player to the borrower until the end of the season. The borrower pays the fee and his wages. */
  startLoan(toTeamId: string, p: Player, fee: number, minMinutes = 0): { ok: boolean; reason?: string } {
    const from = p.teamId ? this.findTeam(p.teamId) : undefined;
    const to = this.findTeam(toTeamId);
    const toLg = leagueOfTeam(this.world, toTeamId);
    if (!from || !to || !toLg) return { ok: false, reason: 'gone' };
    if (rosterOf(toLg, toTeamId).length >= rosterCap(to)) return { ok: false, reason: 'rosterFull' };
    if (to.finances.cash < fee) return { ok: false, reason: 'cash' };
    const fromLg = leagueOfTeam(this.world, from.id);
    if (fromLg && rosterOf(fromLg, from.id).length <= (from.controller === 'human' ? RULES.personRosterMin : RULES.rosterMin)) return { ok: false, reason: 'rosterMin' };
    if (fee > 0) {
      addExpense(to, 'loansIn', fee);
      addRevenue(from, 'loansOut', fee);
    }
    this.save.loans = [
      ...(this.save.loans ?? []),
      {
        playerId: p.id,
        fromTeamId: from.id,
        toTeamId,
        fee,
        untilSeason: this.world.season,
        startDay: this.save.day,
        minMinutes: Math.max(0, Math.round(minMinutes)),
        startOvr: Math.round(p.ovr),
        startSkills: skillGroups(p),
        seenStats: { ...p.stats },
        seenTeamGames: teamGamesPlayed(toLg, toTeamId),
        games: [],
        ovrLog: [Math.round(p.ovr)],
      },
    ];
    for (const m of Object.values(this.save.managers)) if (m.loanListed) m.loanListed = m.loanListed.filter((x) => x.playerId !== p.id);
    this.movePlayer(p, toTeamId);
    return { ok: true };
  }

  /** After a game day: log the borrower's new games for every player on loan. Returns loans whose minutes promise just broke. */
  trackLoans(): Loan[] {
    const broke: Loan[] = [];
    for (const l of this.save.loans ?? []) {
      const found = this.findPlayer(l.playerId);
      if (!found || found.p.teamId !== l.toTeamId) continue;
      const { p } = found;
      const lg = leagueOfTeam(this.world, l.toTeamId);
      if (!lg) continue;
      const played = teamGamesPlayed(lg, l.toTeamId);
      l.seenTeamGames ??= played;
      l.seenStats ??= { ...p.stats };
      l.games ??= [];
      l.ovrLog ??= [];
      l.startDay ??= this.save.day;
      l.startOvr ??= Math.round(p.ovr);
      l.startSkills ??= skillGroups(p);
      if (played > l.seenTeamGames) {
        const g = lastGameOf(lg, l.toTeamId);
        const prev = l.seenStats;
        const d = (k: keyof StatLine) => Math.max(0, (p.stats[k] ?? 0) - (prev[k] ?? 0));
        const dnp = p.stats.gp <= prev.gp;
        const delta = Object.fromEntries(Object.keys(p.stats).map((k) => [k, d(k as keyof StatLine)])) as unknown as StatLine;
        if (g?.result) {
          const home = g.homeId === l.toTeamId;
          l.games.push({
            day: this.save.day,
            oppId: home ? g.awayId : g.homeId,
            home,
            score: home ? [g.result.homeScore, g.result.awayScore] : [g.result.awayScore, g.result.homeScore],
            dnp,
            min: dnp ? 0 : Math.round(delta.min),
            pts: dnp ? 0 : delta.pts,
            reb: dnp ? 0 : delta.orb + delta.drb,
            ast: dnp ? 0 : delta.ast,
            eff: dnp ? 0 : Math.round(efficiency(delta)),
          });
          if (l.games.length > LOAN_GAMES_KEEP) l.games.splice(0, l.games.length - LOAN_GAMES_KEEP);
        }
        l.seenTeamGames = played;
        l.ovrLog.push(Math.round(p.ovr));
        if (l.ovrLog.length > LOAN_GAMES_KEEP) l.ovrLog.splice(0, l.ovrLog.length - LOAN_GAMES_KEEP);
        if (!l.warned && loanClause(l) === 'broken') {
          l.warned = true;
          broke.push(l);
        }
      }
      // Season totals reset between seasons; a fresh snapshot keeps the next delta right.
      l.seenStats = { ...p.stats };
    }
    return broke;
  }

  /** AI clubs that could use a player offered for a loan ask to borrow him (at most one new request a day each). */
  aiLoanRequests(m: ManagerState): IncomingSaved[] {
    const out: IncomingSaved[] = [];
    const rng = this.rng();
    for (const ls of m.loanListed ?? []) {
      const found = this.findPlayer(ls.playerId);
      if (!found || found.p.teamId !== m.teamId || this.loanOf(ls.playerId)) continue;
      const p = found.p;
      const open = m.incoming.filter((o) => o.playerId === p.id && o.kind === 'loan').length;
      if (open >= 3) continue;
      // The more minutes they must promise, the better he must be for them (rank in their squad).
      const maxRank = ls.minMinutes >= 25 ? 2 : ls.minMinutes >= 20 ? 4 : ls.minMinutes >= 15 ? 5 : ls.minMinutes >= 10 ? 7 : 11;
      const salary = p.contract?.salary ?? 0;
      const fee = Math.max(5_000, Math.round((p.marketValue * 0.1 * (1 - ls.minMinutes / 60) * (0.85 + rng.next() * 0.3)) / 1000) * 1000);
      const candidates: string[] = [];
      for (const d of this.world.divisions) {
        for (const t of d.league.teams) {
          if (t.controller !== 'ai' || t.id === m.teamId) continue;
          const roster = rosterOf(d.league, t.id);
          if (roster.length >= rosterCap(t)) continue;
          if (t.finances.cash < fee + salary) continue;
          const better = roster.filter((q) => q.ovr > p.ovr).length;
          if (better > maxRank - 1) continue;
          if (m.incoming.some((o) => o.playerId === p.id && o.buyerId === t.id)) continue;
          candidates.push(t.id);
        }
      }
      if (candidates.length === 0 || rng.next() > 0.6) continue;
      const buyerId = candidates[Math.floor(rng.next() * candidates.length)]!;
      out.push({ id: `i${this.save.nextId++}`, playerId: p.id, buyerId, fee, expiresDay: this.save.day + INCOMING_DAYS, kind: 'loan', minMinutes: ls.minMinutes });
    }
    return out;
  }

  /** The owner takes a player back before the loan ends. */
  recallLoan(l: Loan): { ok: boolean; reason?: string; cost?: number } {
    const terms = loanRecallTerms(l, this.save.day);
    if (!terms.can) return { ok: false, reason: terms.reason ?? 'invalid' };
    const found = this.findPlayer(l.playerId);
    const owner = this.findTeam(l.fromTeamId);
    const borrower = this.findTeam(l.toTeamId);
    const ownerLg = leagueOfTeam(this.world, l.fromTeamId);
    if (!found || !owner || !borrower || !ownerLg || found.p.teamId !== l.toTeamId) return { ok: false, reason: 'gone' };
    if (rosterOf(ownerLg, owner.id).length >= rosterCap(owner)) return { ok: false, reason: 'rosterFull' };
    const borrowerLg = leagueOfTeam(this.world, borrower.id);
    if (borrower.controller === 'human' && borrowerLg && rosterOf(borrowerLg, borrower.id).length <= RULES.personRosterMin) return { ok: false, reason: 'borrowerShort' };
    if (owner.finances.cash < terms.cost) return { ok: false, reason: 'cash' };
    if (terms.cost > 0) {
      addExpense(owner, 'loansIn', terms.cost);
      addRevenue(borrower, 'loansOut', terms.cost);
    }
    this.save.loans = (this.save.loans ?? []).filter((x) => x !== l);
    this.movePlayer(found.p, owner.id);
    if (borrower.controller === 'ai' && borrowerLg) autoRotation(borrowerLg, borrower);
    return { ok: true, cost: terms.cost };
  }

  /** Returns the player's name if he went back. */
  private endLoan(loan: Loan): string | null {
    const p = this.findPlayer(loan.playerId)?.p;
    if (!p || p.teamId !== loan.toTeamId || !this.findTeam(loan.fromTeamId)) return null;
    this.movePlayer(p, loan.fromTeamId);
    return `${p.firstName} ${p.lastName}`;
  }

  private movePlayer(p: Player, toTeamId: string): void {
    const fromTeam = p.teamId ? this.findTeam(p.teamId) : undefined;
    if (fromTeam) fromTeam.rotation = fromTeam.rotation.filter((id) => id !== p.id);
    const fromLg = this.findPlayer(p.id)?.lg;
    const toLg = leagueOfTeam(this.world, toTeamId);
    p.teamId = toTeamId;
    if (fromLg && toLg && fromLg !== toLg) {
      delete fromLg.players[p.id];
      toLg.players[p.id] = p;
    }
    const to = this.findTeam(toTeamId);
    if (to) to.rotation = [...to.rotation.filter((id) => id !== p.id), p.id];
    for (const m of Object.values(this.save.managers)) m.listed = m.listed.filter((id) => id !== p.id);
  }

  loanOf(playerId: string): Loan | undefined {
    return (this.save.loans ?? []).find((l) => l.playerId === playerId);
  }

  // ---------- shared helpers ----------

  rng(): Rng {
    return new Rng(this.world.rng);
  }

  /** Every staff member in every division, with his league. */
  allStaff(): { st: StaffMember; lg: League }[] {
    const out: { st: StaffMember; lg: League }[] = [];
    for (const d of this.world.divisions) for (const st of Object.values(d.league.staff ?? {})) out.push({ st, lg: d.league });
    return out;
  }

  /** Move a staff member's record to another division's league (when he changes club across divisions). */
  moveStaffRecord(st: StaffMember, to: League): void {
    for (const d of this.world.divisions) if (d.league !== to && d.league.staff?.[st.id] === st) delete d.league.staff[st.id];
    to.staff ??= {};
    to.staff[st.id] = st;
  }

  /** A loaned staff member goes home. If his job was filled meanwhile, he waits in the staff academy. */
  returnStaffLoan(st: StaffMember): void {
    const loan = st.loan;
    if (!loan) return;
    const borrower = st.teamId ? this.findTeam(st.teamId) : undefined;
    if (borrower) {
      borrower.staff = (borrower.staff ?? []).filter((id) => id !== st.id);
      borrower.staffTrainees = (borrower.staffTrainees ?? []).filter((id) => id !== st.id);
    }
    delete st.loan;
    const owner = this.findTeam(loan.fromTeamId);
    const lg = owner ? leagueOfTeam(this.world, owner.id) : undefined;
    if (!owner || !lg) {
      st.teamId = null;
      return;
    }
    this.moveStaffRecord(st, lg);
    st.teamId = owner.id;
    const taken = (owner.staff ?? []).some((id) => lg.staff?.[id]?.role === st.role);
    if (st.trainee || taken) {
      st.trainee = true;
      owner.staffTrainees = [...(owner.staffTrainees ?? []), st.id];
    } else owner.staff = [...(owner.staff ?? []), st.id];
  }

  findTeam(id: string): Team | undefined {
    for (const d of this.world.divisions) {
      const t = d.league.teams.find((x) => x.id === id);
      if (t) return t;
    }
    return undefined;
  }

  findPlayer(id: string): { p: Player; lg: League } | null {
    for (const d of this.world.divisions) {
      const p = d.league.players[id];
      if (p) return { p, lg: d.league };
    }
    return null;
  }
}

/** Everything one manager can see and do. Methods mirror the UI's needs. */
export class ClubSession {
  constructor(
    private readonly g: GameWorld,
    readonly m: ManagerState,
  ) {}

  get teamId(): string {
    return this.m.teamId;
  }

  private get world(): World {
    return this.g.world;
  }

  get myLeague(): League {
    const lg = leagueOfTeam(this.world, this.m.teamId);
    if (!lg) throw new Error('team lost');
    return lg;
  }

  get myTeam(): Team {
    return this.myLeague.teams.find((t) => t.id === this.m.teamId) as Team;
  }

  addNews(kind: NewsItem['kind'], params: NewsItem['params']): NewsItem {
    const n: NewsItem = { id: this.g.save.nextId++, day: this.g.save.day, kind, params };
    this.m.news.unshift(n);
    this.m.news.length = Math.min(this.m.news.length, NEWS_KEEP);
    return n;
  }

  // ---------- DTO helpers ----------

  private teamRef(t: Team): TeamRef {
    return { id: t.id, name: teamName(t), abbrev: t.abbrev, colors: t.colors, pattern: jerseyOf(t).pattern, isMine: t.id === this.m.teamId };
  }

  divRef(lg: League): DivisionRef {
    const d = this.world.divisions.find((x) => x.league === lg);
    return { key: lg.id, tier: d?.tier ?? 0, index: d?.index ?? 0 };
  }

  private row(p: Player): PlayerRow {
    const mine = this.myTeam;
    const own = p.teamId === mine.id || this.g.loanOf(p.id)?.fromTeamId === mine.id;
    let lo = p.ovr;
    let hi = p.ovr;
    if (p.age < 27 && !own) {
      // Other clubs' players: the club's scout judges (better scout, longer following: narrower range).
      const r = scoutPotRange(mine, p, this.scoutSkill(), this.followDays(p.id) ?? 0, this.myLeague.season);
      lo = r.potLo;
      hi = r.potHi;
    } else if (p.age < 27) {
      const scout = this.scoutSkill();
      const est = scoutedPotential(mine, p, scout);
      // Own players: three quarters of the possible error; a better scout gives a narrower range.
      const r = Math.max(1, Math.round(scoutRange(mine, p, scout) * 0.75));
      lo = Math.max(p.ovr, est - r);
      hi = Math.min(99, Math.max(lo, est + r));
    }
    const gp = p.stats.gp;
    // Other people's transfer lists are private; you only see your own.
    const listed = own && this.m.listed.includes(p.id);
    return {
      id: p.id,
      name: fullName(p),
      initials: `${p.firstName[0] ?? ''}${p.lastName[0] ?? ''}`,
      position: p.position,
      age: Math.floor(p.age),
      ovr: Math.round(p.ovr),
      potLo: Math.round(lo),
      potHi: Math.round(hi),
      salary: p.contract?.salary ?? 0,
      yearsLeft: p.contract?.yearsLeft ?? 0,
      injuryGames: p.injuryGames,
      marketValue: p.marketValue,
      listed,
      ppg: gp ? round1(p.stats.pts / gp) : 0,
      eff: gp ? round1(efficiency(p.stats) / gp) : 0,
      gp,
      valueDelta: p.valuePrev !== undefined ? p.marketValue - p.valuePrev : 0,
    };
  }

  private skillsOf(p: Player): RosterSkills {
    return skillGroups(p);
  }

  /** The coaches' view of a player: career direction, and character for own players. */
  private reportOf(p: Player): PlayerReport {
    const age = p.age;
    const pot = scoutedPotential(this.myTeam, p, this.scoutSkill());
    const outlook: PlayerReport['outlook'] =
      age < 28 ? (pot - p.ovr >= 4 ? 'grow' : 'nearPeak') : age < 31 ? 'peak' : age < 33 ? 'decline' : 'declineFast';
    // Character in broad strokes, as far as my scout can read it (own players are easier).
    const seen = scoutedTraits(this.myTeam, p, this.scoutSkill());
    const known = seen.length > 0;
    const traits: PlayerReport['traits'] = [];
    if (known) {
      for (const { key: k, level: lv } of seen) {
        const level = lv === 'mid' ? null : lv;
        if (!level) continue;
        const goodHigh = k !== 'injuryProne';
        const tone = k === 'ambition' ? 'info' : (level === 'high') === goodHigh ? 'good' : 'bad';
        traits.push({ key: k, level, tone });
      }
    }
    return { outlook, traits, known };
  }

  /** Recent games compared with the season: a real hot or cold streak, or steady. */
  private formOf(p: Player): RosterRow['form'] {
    const recentEff = p.recentEff ?? [];
    const s = p.stats;
    if (recentEff.length < 3 || s.gp < 3) return null;
    const recent = recentEff.reduce((x, y) => x + y, 0) / recentEff.length;
    const season = efficiency(s) / s.gp;
    // A few points of efficiency either way is noise; beyond that it is a real streak.
    const band = Math.max(2, Math.abs(season) * 0.2);
    return recent - season > band ? 'up' : recent - season < -band ? 'down' : 'flat';
  }

  private rosterRow(p: Player): RosterRow {
    const s = p.stats;
    const gp = s.gp;
    const per = (v: number) => (gp ? round1(v / gp) : 0);
    return {
      ...this.row(p),
      skills: this.skillsOf(p),
      mpg: per(s.min),
      rpg: per(s.orb + s.drb),
      apg: per(s.ast),
      recentEff: [...(p.recentEff ?? [])],
      form: this.formOf(p),
      fitness: Math.round(fitnessOf(p)),
      injuryRisk: Math.round(injuryRisk(this.myLeague, this.myTeam, p, this.usualMinutes(p)) * 1000) / 1000,
      morale: Math.round(moraleOf(p)),
    };
  }

  private marketRow(p: Player, lg: League): MarketRow {
    const owner = p.teamId ? lg.teams.find((t) => t.id === p.teamId) ?? null : null;
    const d = this.world.divisions.find((x) => x.league === lg);
    return {
      ...this.row(p),
      team: owner ? this.teamRef(owner) : null,
      divisionTier: owner ? d?.tier ?? null : null,
      // aiAskingFee is null for clubs run by people (they are not for sale through the AI market).
      askingFee: owner?.id === this.m.teamId || this.g.loanOf(p.id) ? null : aiAskingFee(lg, p),
      salaryDemand: salaryDemand(p),
      pendingOffer: this.m.myOffers.some((o) => o.playerId === p.id) || this.sentHumanOffers().some((o) => o.playerId === p.id),
      humanOwned: !!owner && owner.controller === 'human' && owner.id !== this.m.teamId,
      onLoan: !!this.g.loanOf(p.id),
    };
  }

  private totalRounds(lg: League): number {
    let max = -1;
    for (const g of lg.schedule) if (!g.playoff && g.round > max) max = g.round;
    return max + 1;
  }

  standingRows(lg: League): StandingRow[] {
    const world = this.world;
    const d = world.divisions.find((x) => x.league === lg);
    const tier = d?.tier ?? 0;
    const maxTier = Math.max(...world.divisions.map((x) => x.tier));
    const rows = sortedStandings(lg);
    const n = rows.length;
    const down = tier < maxTier ? world.config.relegated : 0;
    return rows.map((r, i) => {
      const t = lg.teams.find((x) => x.id === r.teamId) as Team;
      let zone: StandingRow['zone'] = null;
      const hasPlayoffs = lg.config.playoffTeams >= 2;
      if (tier > 0 && i === 0 && (!hasPlayoffs || world.config.promotionBy === 'table')) zone = 'up';
      else if (hasPlayoffs && i < lg.config.playoffTeams) zone = 'playoff';
      if (i >= n - down) zone = 'down';
      return { rank: i + 1, team: this.teamRef(t), w: r.w, l: r.l, diff: r.pf - r.pa, zone };
    });
  }

  private myResults(lg: League, limit: number): GameResultDto[] {
    const me = this.m.teamId;
    const games = lg.schedule.filter((g) => g.result && (g.homeId === me || g.awayId === me));
    return games.slice(-limit).map((g) => this.resultDto(lg, g.homeId === me, g.result!.homeScore, g.result!.awayScore, g.homeId === me ? g.awayId : g.homeId));
  }

  resultDto(lg: League, home: boolean, hs: number, as: number, oppId: string): GameResultDto {
    const my = home ? hs : as;
    const opp = home ? as : hs;
    const t = lg.teams.find((x) => x.id === oppId) ?? this.g.findTeam(oppId);
    return { won: my > opp, my, opp, oppName: t ? teamName(t) : '?', home };
  }

  // ---------- queries ----------

  overview(): Overview {
    const lg = this.myLeague;
    const team = this.myTeam;
    const me = team.id;
    const next = lg.schedule.find((g) => !g.result && (g.homeId === me || g.awayId === me));
    let nextGame: Overview['nextGame'] = null;
    if (next && lg.phase !== 'offseason') {
      const oppId = next.homeId === me ? next.awayId : next.homeId;
      const opp = lg.teams.find((t) => t.id === oppId) as Team;
      nextGame = { opponent: this.teamRef(opp), home: next.homeId === me, myStrength: round1(teamStrength(lg, team)), oppStrength: round1(teamStrength(lg, opp)) };
    }
    if (!nextGame && lg.phase === 'playoffs') {
      // Playoff games are made on the day; the next one is in my open series (games 1 and 3 at the higher seed).
      const s = lg.playoffs.find((x) => !x.winnerId && (x.highSeedId === me || x.lowSeedId === me));
      if (s) {
        const oppId = s.highSeedId === me ? s.lowSeedId : s.highSeedId;
        const opp = lg.teams.find((t) => t.id === oppId) as Team;
        const highHome = (s.highWins + s.lowWins) % 2 === 0;
        nextGame = { opponent: this.teamRef(opp), home: highHome === (s.highSeedId === me), myStrength: round1(teamStrength(lg, team)), oppStrength: round1(teamStrength(lg, opp)) };
      }
    }
    const rows = this.standingRows(lg);
    const myRank = rows.findIndex((r) => r.team.id === me) + 1;
    const tier = this.divRef(lg).tier;
    const maxTier = Math.max(...this.world.divisions.map((x) => x.tier));
    const from = Math.max(0, Math.min(rows.length - 3, myRank - 2));
    return {
      team: this.teamRef(team),
      division: this.divRef(lg),
      season: lg.season,
      day: this.g.save.day,
      round: lg.round,
      totalRounds: this.totalRounds(lg),
      phase: lg.phase,
      seasonWait: this.seasonWait(),
      nextGame,
      decisions: this.decisions(),
      standings: rows.slice(from, from + 3),
      myRank,
      groupSize: rows.length,
      relegated: tier < maxTier ? this.world.config.relegated : 0,
      canPromote: tier > 0,
      playoffTeams: lg.config.playoffTeams >= 2 ? lg.config.playoffTeams : 0,
      upByPlayoffs: tier > 0 && lg.config.playoffTeams >= 2 && this.world.config.promotionBy === 'playoffs',
      canRelegate: tier < maxTier,
      lastResults: this.myResults(lg, 5),
      cash: team.finances.cash,
      payroll: payroll(lg, me),
      wageBudget: wageBudget(team),
      fans: Math.round(team.finances.fans),
      followers: Math.round(team.finances.followers),
      mood: Math.round(team.finances.mood),
      news: this.m.news.slice(0, 6),
      captain: (() => {
        const p = team.captainId ? lg.players[team.captainId] : undefined;
        return p && p.teamId === me && p.status === 'roster' ? { id: p.id, name: fullName(p), morale: Math.round(moraleOf(p)), injured: p.injuryGames > 0 } : null;
      })(),
      roundTeam: (() => {
        const rt = lg.roundTeams?.at(-1);
        return rt && rt.season === lg.season ? this.roundTeamDto(lg, rt) : null;
      })(),
      squadWarnings: lg.phase === 'offseason' ? [] : this.squadWarnings(),
      press: this.m.press && (!this.m.press.done || this.m.press.doneDay === this.g.save.day) ? this.press() : null,
      locker: team.locker ? { mood: Math.round(team.locker.mood), event: this.locker().event, complaining: team.locker.complaining.length } : null,
      live: this.liveBrief(),
    };
  }

  // ---------- live games ----------

  private liveOf(gameId?: string) {
    const day = this.g.liveDay;
    if (!day) return null;
    const me = this.m.teamId;
    const g = gameId ? day.games.find((x) => x.gameId === gameId) : day.games.find((x) => x.homeId === me || x.awayId === me);
    if (!g) return null;
    const steps = stepsAt(day, this.g.clock());
    return { day, g, steps, m: replayLive(g, steps) };
  }

  /** Period (1-based) and clock to show: between periods it shows the end of the last one. */
  private liveClock(m: { period: number; clock: number; periodStarting: boolean; finished: boolean }): { period: number; clock: number } {
    if (m.finished || (m.periodStarting && m.period > 0)) return { period: m.period, clock: 0 };
    return { period: m.period + 1, clock: Math.round(m.clock) };
  }

  private liveRef(id: string): TeamRef {
    const t = this.g.findTeam(id);
    return t ? this.teamRef(t) : { id, name: '?', abbrev: '?', colors: ['#888', '#fff'], isMine: false };
  }

  liveBrief(): LiveBrief | null {
    const x = this.liveOf();
    if (!x) return null;
    return { gameId: x.g.gameId, home: this.liveRef(x.g.homeId), away: this.liveRef(x.g.awayId), score: [x.m.score[0], x.m.score[1]], ...this.liveClock(x.m), finished: x.m.finished };
  }

  /** A game being played live (mine when no id is given), everything so far. */
  liveGame(gameId?: string): LiveGameDto | null {
    const x = this.liveOf(gameId);
    if (!x) return null;
    const { day, g, steps, m } = x;
    const players = livePlayers(g);
    const starters = liveStarters(g);
    const nameOf = (id: string) => {
      const p = players.get(id);
      return p ? `${p.firstName[0] ?? ''}. ${p.lastName}` : '?';
    };
    const res = finishMatch(m);
    const onCourt: [string[], string[]] = [liveOn(m, 0), liveOn(m, 1)];
    const box = ([0, 1] as const).map((side) =>
      Object.entries(res.box[side])
        .filter(([pid, l]) => l.min > 0 || onCourt[side].includes(pid))
        .map(([pid, l]): BoxLine => {
          const p = players.get(pid);
          return {
            playerId: pid,
            name: p ? `${p.firstName} ${p.lastName}` : '?',
            position: p?.position ?? '',
            starter: starters[side].includes(pid),
            min: Math.round(l.min),
            pts: l.pts,
            reb: l.orb + l.drb,
            ast: l.ast,
            stl: l.stl,
            blk: l.blk,
            tov: l.tov,
            pf: l.pf,
            fgm: l.fgm,
            fga: l.fga,
            tpm: l.tpm,
            tpa: l.tpa,
            ftm: l.ftm,
            fta: l.fta,
            eff: efficiency(l),
          };
        })
        .sort((a, b) => Number(b.starter) - Number(a.starter) || b.min - a.min),
    ) as [BoxLine[], BoxLine[]];
    const events: PlayEvent[] = m.events
      .filter((e) => e.type !== 'sub' || e.playerId)
      .map((e) => ({
        period: e.period,
        clock: Math.round(e.clock),
        side: e.side,
        type: e.type,
        ...(e.playerId ? { player: nameOf(e.playerId), playerId: e.playerId } : {}),
        ...(e.otherId ? { other: nameOf(e.otherId), otherId: e.otherId } : {}),
        ...(e.shot ? { shot: e.shot } : {}),
        score: e.score,
      }));
    const lg = this.g.world.divisions.find((d) => d.league.id === g.leagueId)?.league ?? this.myLeague;
    const side = g.homeId === this.m.teamId ? 0 : g.awayId === this.m.teamId ? 1 : null;
    let bench: LiveBenchDto | null = null;
    if (side !== null) {
      const s = m.sides[side];
      const cond = new Map(playerCondition(m, side).map((c) => [c.id, c]));
      bench = {
        side,
        control: s.control,
        timeoutsLeft: s.timeoutsLeft,
        pending: s.pending as LiveOrderDto[],
        tactics: { ...s.tactics },
        players: g.inputs[side].players.map((p) => {
          const c = cond.get(p.id);
          const l = res.box[side][p.id];
          return { id: p.id, name: `${p.firstName} ${p.lastName}`, position: p.position, energy: Math.round((c?.energy ?? 1) * 100) / 100, fouls: c?.fouls ?? 0, onCourt: c?.onCourt ?? false, min: Math.round(l?.min ?? 0), pts: l?.pts ?? 0 };
        }),
      };
    }
    const now = this.g.clock();
    return {
      report: {
        gameId: g.gameId,
        season: lg.season,
        round: g.round,
        playoff: g.playoff,
        home: this.liveRef(g.homeId),
        away: this.liveRef(g.awayId),
        score: [m.score[0], m.score[1]],
        periods: res.periods,
        overtimes: res.overtimes,
        attendance: 0,
        box,
        events,
        youth: false,
      },
      now: new Date(now).toISOString(),
      stepMs: day.stepMs,
      steps,
      nextStepAt: new Date(day.startedAt + (steps + 1) * day.stepMs).toISOString(),
      endsAt: new Date(day.startedAt + stepCount(g) * day.stepMs).toISOString(),
      finished: m.finished,
      ...this.liveClock(m),
      onCourt,
      bench,
    };
  }

  /** Injured players among the planned game squad (first 12 of the rotation who are not sent down). */
  squadWarnings(): SquadWarning[] {
    const lg = this.myLeague;
    const team = this.myTeam;
    const squad = team.rotation
      .map((id) => lg.players[id])
      .filter((p): p is Player => !!p && p.teamId === team.id && p.status === 'roster' && !isSentDown(team, p))
      .slice(0, RULES.gameSquad);
    return squad
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => p.injuryGames > 0)
      .map(({ p, i }) => ({ playerId: p.id, name: fullName(p), injuryGames: p.injuryGames, starter: i < 5, captain: p.id === team.captainId }));
  }

  private roundTeamDto(lg: League, rt: RoundTeam): RoundTeamDto {
    const playoff = rt.round >= 100;
    return {
      season: rt.season,
      round: playoff ? rt.round - 100 : rt.round + 1,
      playoff,
      players: rt.players.map((x) => {
        const t = lg.teams.find((y) => y.id === x.teamId) ?? this.g.findTeam(x.teamId);
        return { id: x.id, name: x.name, position: x.position, team: t ? this.teamRef(t) : { id: x.teamId, name: '?', abbrev: '?', colors: ['#888', '#fff'], isMine: false }, pir: x.pir, pts: x.pts, reb: x.reb, ast: x.ast };
      }),
    };
  }

  private awardDto(lg: League, kind: AwardKind, playerId: string, teamId: string, value: number, name?: string): AwardDto {
    const p = this.g.findPlayer(playerId)?.p;
    const t = lg.teams.find((y) => y.id === teamId) ?? this.g.findTeam(teamId);
    return { kind, playerId, name: name ?? (p ? fullName(p) : '?'), team: t ? this.teamRef(t) : null, value };
  }

  /** Team of the round, award race and past winners of a division (default: the club's own). */
  honours(divisionKey?: string): HonoursDto {
    const lg = (divisionKey ? this.world.divisions.find((d) => d.league.id === divisionKey)?.league : undefined) ?? this.myLeague;
    const rounds = (lg.roundTeams ?? []).filter((r) => r.season === lg.season);
    const race = awardRace(lg, 3);
    const counts = new Map<string, { teamId: string; name: string; count: number }>();
    for (const r of rounds)
      for (const x of r.players) {
        const c = counts.get(x.id) ?? { teamId: x.teamId, name: x.name, count: 0 };
        c.count += 1;
        c.teamId = x.teamId;
        counts.set(x.id, c);
      }
    const leaders = [...counts.entries()]
      .sort((a, b) => b[1].count - a[1].count || (a[0] < b[0] ? -1 : 1))
      .slice(0, 5)
      .map(([id, c]) => {
        const t = lg.teams.find((y) => y.id === c.teamId) ?? this.g.findTeam(c.teamId);
        return { playerId: id, name: c.name, team: t ? this.teamRef(t) : null, count: c.count };
      });
    return {
      division: this.divRef(lg),
      season: lg.season,
      rounds: rounds
        .slice(-12)
        .reverse()
        .map((r) => this.roundTeamDto(lg, r)),
      race: Object.fromEntries((['mvp', 'young', 'defender'] as AwardKind[]).map((k) => [k, race[k].map((w) => this.awardDto(lg, k, w.playerId, w.teamId, w.value))])) as HonoursDto['race'],
      past: lg.history
        .filter((h) => h.awards?.length)
        .slice(-5)
        .reverse()
        .map((h) => ({ season: h.season, awards: (h.awards ?? []).map((a) => this.awardDto(lg, a.kind, a.playerId, a.teamId, a.value, a.name)) })),
      leaders,
    };
  }

  /** What a bid of `fee` for my player means: what I paid for him and the profit. */
  private saleInfo(p: Player, fee: number, asked: number | null, final: boolean, waiting: boolean): SaleInfo {
    const a = acquisitionOf(p, this.world.divisions.map((d) => d.league));
    const how: SaleInfo['how'] = a.known ? a.how : p.academyTeamId === this.m.teamId ? 'academy' : 'start';
    return { paid: a.fee, how, season: a.known ? a.season : 0, marketValue: Math.round(p.marketValue), profit: fee - a.fee, asked, final, waiting };
  }

  private decisions(): Decision[] {
    const lg = this.myLeague;
    const out: Decision[] = [];
    for (const o of this.m.incoming) {
      const p = lg.players[o.playerId];
      const buyer = this.g.findTeam(o.buyerId);
      if (!p || !buyer) continue;
      out.push({
        kind: 'incoming',
        id: o.id,
        playerId: p.id,
        playerName: fullName(p),
        teamName: teamName(buyer),
        fee: o.fee,
        expiresInDays: Math.max(0, o.expiresDay - this.g.save.day),
        ...(o.kind === 'loan' ? { loan: true, minMinutes: o.minMinutes ?? 0 } : { sale: this.saleInfo(p, o.fee, o.asked ?? null, !!o.final, false) }),
      });
    }
    for (const o of this.g.save.humanOffers ?? []) {
      const mine = o.fromTeamId === this.m.teamId;
      if (o.toTeamId !== this.m.teamId && !(mine && o.counterFee)) continue;
      const p = this.g.findPlayer(o.playerId)?.p;
      const other = this.g.findTeam(mine ? o.toTeamId : o.fromTeamId);
      if (!p || !other) continue;
      const base = { id: o.id, playerId: p.id, playerName: fullName(p), teamName: teamName(other), loan: o.kind === 'loan', expiresInDays: Math.max(0, o.day + 3 - this.g.save.day), ...(o.minMinutes ? { minMinutes: o.minMinutes } : {}) };
      if (mine) out.push({ ...base, kind: 'humanCounter', fee: o.counterFee, myFee: o.fee });
      else out.push({ ...base, kind: 'humanOffer', fee: o.fee, ...(o.kind === 'transfer' ? { sale: this.saleInfo(p, o.fee, o.counterFee ?? null, false, !!o.counterFee) } : {}) });
    }
    const late = lg.phase !== 'regular' || lg.round >= this.totalRounds(lg) / 2;
    if (late) {
      // One entry for all ending contracts that still wait for a decision (page Team > Contracts).
      const open = this.endingContracts().filter((p) => !this.decidedContract(p));
      if (open.length) out.push({ kind: 'contracts', id: 'contracts', playerId: open[0]!.id, playerName: fullName(open[0]!), count: open.length });
      // Staff whose last season this is: they leave in the off-season unless extended.
      const staff = this.endingStaff();
      if (staff.length) out.push({ kind: 'staffContracts', id: 'staffContracts', playerId: staff[0]!.id, playerName: `${staff[0]!.firstName} ${staff[0]!.lastName}`, count: staff.length });
    }
    for (const b of this.m.staffBids ?? []) {
      const st = lg.staff?.[b.staffId];
      const buyer = this.g.findTeam(b.buyerId);
      if (!st || !buyer) continue;
      out.push({ kind: 'staffBid', id: b.id, playerId: st.id, playerName: `${st.firstName} ${st.lastName}`, teamName: teamName(buyer), fee: b.fee, expiresInDays: Math.max(0, b.expiresDay - this.g.save.day), ...(b.kind === 'loan' ? { loan: true } : {}) });
    }
    for (const p of academyOf(lg, this.m.teamId)) {
      if (p.age >= 18 && p.ovr >= 42) out.push({ kind: 'academy', id: `a${p.id}`, playerId: p.id, playerName: fullName(p), age: Math.floor(p.age) });
    }
    return out;
  }

  roster(): RosterDto {
    const lg = this.myLeague;
    const team = this.myTeam;
    const roster = rosterOf(lg, team.id);
    const order = new Map(team.rotation.map((id, i) => [id, i]));
    roster.sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99) || b.ovr - a.ovr);
    return {
      team: this.teamRef(team),
      rotation: roster.filter((p) => !isSentDown(team, p)).map((p) => this.rosterRow(p)),
      secondTeam: roster.filter((p) => isSentDown(team, p)).map((p) => this.rosterRow(p)),
      academy: academyOf(lg, team.id)
        .sort((a, b) => b.ovr - a.ovr)
        .map((p) => this.row(p)),
      tactics: team.tactics,
      rosterMin: RULES.personRosterMin,
      rosterMax: null,
      captainId: team.captainId && lg.players[team.captainId]?.teamId === team.id ? team.captainId : null,
      squadWarnings: lg.phase === 'offseason' ? [] : this.squadWarnings(),
      depth: this.depthDto(),
    };
  }

  private depthDto(): DepthDto {
    const d = depthOf(this.myLeague, this.myTeam);
    return { chart: d.chart, minutes: d.minutes, fatigue: d.fatigue, fouls: d.fouls, auto: !this.myTeam.depth, maxPlayers: RULES.gameSquad, teamMinutes: TEAM_MINUTES };
  }

  player(id: string): PlayerCard | null {
    const found = this.g.findPlayer(id);
    if (!found) return null;
    const { p, lg } = found;
    const owner = p.teamId ? lg.teams.find((t) => t.id === p.teamId) ?? null : null;
    const s = p.stats;
    const gp = Math.max(1, s.gp);
    const groups = Object.entries(ATTRIBUTE_GROUPS).map(([key, attrs]) => ({
      key,
      attrs: [...attrs] as AttributeKey[],
      avg: Math.round(attrs.reduce((sum, a) => sum + p.attrs[a], 0) / attrs.length),
    }));
    return {
      ...this.row(p),
      heightCm: p.heightCm,
      wingspanCm: p.wingspanCm,
      team: owner ? this.teamRef(owner) : null,
      status: p.status,
      attrs: { ...p.attrs },
      groups,
      tags: playerTags(p),
      stats: {
        gp: s.gp,
        min: round1(s.min / gp),
        pts: round1(s.pts / gp),
        reb: round1((s.orb + s.drb) / gp),
        ast: round1(s.ast / gp),
        stl: round1(s.stl / gp),
        blk: round1(s.blk / gp),
        eff: round1(efficiency(s) / gp),
        fgPct: s.fga ? Math.round((s.fgm / s.fga) * 1000) / 10 : 0,
        tpPct: s.tpa ? Math.round((s.tpm / s.tpa) * 1000) / 10 : 0,
        ftPct: s.fta ? Math.round((s.ftm / s.fta) * 1000) / 10 : 0,
        tov: round1(s.tov / gp),
      },
      history: p.history.slice(-6).map((h) => {
        const t = this.g.findTeam(h.teamId ?? '');
        const hg = h.stats.gp;
        const per = (v: number) => (hg ? round1(v / hg) : 0);
        return { season: h.season, ovr: Math.round(h.ovr), teamName: t ? teamName(t) : '—', gp: hg, ppg: per(h.stats.pts), rpg: per(h.stats.orb + h.stats.drb), apg: per(h.stats.ast) };
      }),
      skills: this.skillsOf(p),
      recentEff: [...(p.recentEff ?? [])],
      form: this.formOf(p),
      positionOvr: Object.fromEntries(POSITIONS.map((pos) => [pos, Math.round(computeOvr(p.attrs, pos, p.heightCm, p.wingspanCm))])) as Record<Position, number>,
      report: this.reportOf(p),
      youth: (() => {
        const y = p.youthStats;
        if (!y || y.gp === 0) return null;
        const per = (v: number) => round1(v / y.gp);
        return { gp: y.gp, min: per(y.min), pts: per(y.pts), reb: per(y.orb + y.drb), ast: per(y.ast), eff: per(efficiency(y)) };
      })(),
      sentDown: !!owner && isSentDown(owner, p),
      sendDown: p.teamId === this.m.teamId && p.status === 'roster' ? (() => {
        const r = this.canSendDown(p);
        return r.ok ? { ok: true as const } : { ok: false as const, reason: r.reason ?? 'invalid' };
      })() : null,
      rotationSpot: owner && !isSentDown(owner, p) ? (() => {
        const i = owner.rotation.indexOf(p.id);
        return i < 0 ? null : i;
      })() : null,
      isMine: p.teamId === this.m.teamId,
      pendingOfferId: this.m.myOffers.find((o) => o.playerId === p.id)?.id ?? this.sentHumanOffers().find((o) => o.playerId === p.id)?.id ?? null,
      loan: (() => {
        const l = this.g.loanOf(p.id);
        if (!l) return null;
        const a = this.g.findTeam(l.fromTeamId);
        const b = this.g.findTeam(l.toTeamId);
        return { fromName: a ? teamName(a) : '?', toName: b ? teamName(b) : '?', untilSeason: l.untilSeason };
      })(),
      loanedOut: this.g.loanOf(p.id)?.fromTeamId === this.m.teamId,
      loanListed: p.teamId === this.m.teamId ? (this.m.loanListed?.find((x) => x.playerId === p.id)?.minMinutes ?? null) : null,
      borrowed: this.g.loanOf(p.id)?.toTeamId === this.m.teamId,
      releaseCost: Math.round(((p.contract?.salary ?? 0) * (p.contract?.yearsLeft ?? 0) * 0.5) / 1000) * 1000,
      condition: p.teamId === this.m.teamId ? this.condition(p) : null,
      scouting: this.scouting(p),
      advice: p.teamId === this.m.teamId && p.status === 'roster' ? this.advice(p, this.condition(p)) : null,
      morale: p.teamId === this.m.teamId ? Math.round(moraleOf(p)) : null,
      isCaptain: !!owner && owner.captainId === p.id,
      honours: {
        rounds: p.honours && p.honours.season === lg.season ? p.honours.rounds : 0,
        awards: [...(p.honours?.awards ?? [])].reverse(),
      },
    };
  }

  /** Skill of my best scout, or an average 50 without one. */
  private scoutSkill(): number {
    return staffSkill(this.myLeague, this.myTeam, 'scout');
  }

  private scouting(p: Player): PlayerCard['scouting'] {
    const scout = staffMember(this.myLeague, this.myTeam, 'scout') ?? null;
    const skill = this.scoutSkill();
    const own = p.teamId === this.m.teamId;
    const shown = this.row(p);
    const range = p.age >= 27 ? 0 : Math.max(1, Math.round((shown.potHi - shown.potLo) / 2));
    return {
      scout: scout ? `${scout.firstName} ${scout.lastName}` : null,
      skill,
      potRange: range,
      traits: scoutedTraits(this.myTeam, p, skill),
      needSkill: traitThreshold(own),
    };
  }

  /** What the coaches suggest for one of my players: load, focus and why. */
  private advice(p: Player, c: PlayerCondition): TrainingAdvice {
    const lg = this.myLeague;
    const team = this.myTeam;
    const reasons: TrainingAdvice['reasons'] = [];
    // Focus: the skill group with the most room that his position rewards.
    const w = OVR_WEIGHTS[p.position];
    let focus: TrainingFocus = 'balanced';
    let best = -1;
    let weakest: string | null = null;
    for (const [g, keys] of Object.entries(ATTRIBUTE_GROUPS)) {
      let score = 0;
      for (const k of keys) score += w[k] * (100 - p.attrs[k]);
      // Focus points are spread over the group, so a big group gains less per attribute.
      score /= keys.length;
      if (score > best) {
        best = score;
        focus = g as TrainingFocus;
        weakest = [...keys].filter((k) => w[k] > 0.02).sort((a, b) => p.attrs[a] - p.attrs[b])[0] ?? keys[0] ?? null;
      }
    }
    reasons.push({ key: 'focus', params: { group: focus, attr: weakest ?? '' } });
    const coachRole: Record<string, StaffRole> = { physical: 'fitnessCoach', shooting: 'shootingCoach', playmaking: 'assistantOffense', defense: 'assistantDefense', rebounding: 'bigMenCoach' };
    const role = coachRole[focus];
    if (role && staffSkill(lg, team, role) < 45) reasons.push({ key: 'weakCoach', params: { role } });
    // Load: health first, then age and potential.
    let load: PlayerLoad = 'normal';
    const potHi = this.row(p).potHi;
    if (p.injuryGames > 0) {
      load = 'rest';
      reasons.unshift({ key: 'injured', params: { n: p.injuryGames } });
    } else if (c.fitness < 55) {
      load = 'rest';
      reasons.unshift({ key: 'exhausted', params: { n: c.fitness } });
    } else if (c.fitness < 70) {
      load = 'light';
      reasons.unshift({ key: 'tired', params: { n: c.fitness } });
    } else if (c.load === 'hard' && (team.training?.hardStreak?.[p.id] ?? 0) >= HARD_STREAK_LIMIT - 1) {
      load = 'normal';
      reasons.push({ key: 'grumbling', params: {} });
    } else if (p.age >= 31) {
      load = 'light';
      reasons.push({ key: 'veteran', params: { n: Math.floor(p.age) } });
    } else if (p.age <= 24 && potHi - p.ovr >= 6 && c.fitness >= 80 && c.injuryRisk < 0.03) {
      load = 'hard';
      reasons.push({ key: 'talent', params: { pot: potHi } });
    }
    return { load, focus, reasons, followed: c.load === load && c.focus === focus };
  }

  /** Minutes a player usually plays (season average, or a guess from his rotation spot). */
  private usualMinutes(p: Player): number {
    if (p.stats.gp > 0) return p.stats.min / p.stats.gp;
    const i = this.myTeam.rotation.indexOf(p.id);
    return i < 0 ? 5 : i < 5 ? 30 : i < 10 ? 16 : i < 12 ? 8 : 5;
  }

  private condition(p: Player): PlayerCondition {
    const lg = this.myLeague;
    const team = this.myTeam;
    const t = team.training ?? DEFAULT_TRAINING;
    const start = p.seasonStart?.season === lg.season ? p.seasonStart : null;
    const seasonAttrs = start
      ? (Object.keys(p.attrs) as AttributeKey[])
          .map((k) => ({ key: k as string, delta: p.attrs[k] - start.attrs[k] }))
          .filter((x) => x.delta !== 0)
          .sort((a, b) => b.delta - a.delta)
      : [];
    return {
      fitness: Math.round(fitnessOf(p)),
      injuryRisk: p.status === 'roster' ? Math.round(injuryRisk(lg, team, p, this.usualMinutes(p)) * 1000) / 1000 : 0,
      load: playerLoadOf(team, p.id),
      focus: t.playerFocus?.[p.id] ?? t.focus,
      ownLoad: t.playerLoad?.[p.id] !== undefined,
      ownFocus: t.playerFocus?.[p.id] !== undefined,
      seasonOvrDelta: start ? p.ovr - start.ovr : 0,
      seasonAttrs,
    };
  }

  market(f: MarketFilter): MarketDto {
    const me = this.m.teamId;
    const cands: { p: Player; lg: League }[] = [];
    for (const d of this.world.divisions) {
      for (const p of Object.values(d.league.players)) {
        if (p.teamId === me) continue;
        if (f.scope === 'freeAgents' ? p.status !== 'freeAgent' : p.status !== 'roster' && p.status !== 'freeAgent') continue;
        if (f.position !== 'any' && p.position !== f.position) continue;
        if (p.age >= f.maxAge + 1) continue;
        if (f.maxFee !== null && p.marketValue > f.maxFee * 1.2) continue;
        cands.push({ p, lg: d.league });
      }
    }
    const mine = this.myTeam;
    const key = (x: { p: Player }): number => {
      if (f.sort === 'ovr') return -x.p.ovr;
      if (f.sort === 'pot') return -scoutedPotential(mine, x.p, this.scoutSkill());
      if (f.sort === 'age') return x.p.age;
      return x.p.marketValue;
    };
    cands.sort((a, b) => key(a) - key(b) || b.p.ovr - a.p.ovr);
    const rows: MarketRow[] = [];
    for (const c of cands) {
      if (rows.length >= 40) break;
      const r = this.marketRow(c.p, c.lg);
      if (r.onLoan) continue;
      if (r.askingFee === null && !r.humanOwned) continue;
      if (f.maxFee !== null && (r.askingFee ?? c.p.marketValue) > f.maxFee) continue;
      rows.push(r);
    }
    const myOffers = [...this.m.myOffers.map((o) => ({ ...o, toPerson: false })), ...this.sentHumanOffers().map((o) => ({ ...o, toPerson: true }))].flatMap((o) => {
      const found = this.g.findPlayer(o.playerId);
      return found ? [{ id: o.id, player: this.marketRow(found.p, found.lg), fee: o.fee, salary: o.salary, years: o.years, kind: o.kind ?? 'transfer', toPerson: o.toPerson }] : [];
    });
    return { rows, myOffers, total: cands.length };
  }

  private logOffer(e: Omit<OfferLogEntry, 'day' | 'season' | 'round' | 'status'>, patch: Partial<OfferLogEntry> = {}): void {
    const lg = this.myLeague;
    addLog(this.m, { ...e, day: this.g.save.day, season: lg.season, round: lg.round, status: 'pending', ...patch });
  }

  /** Every offer this club made, grouped by player, with what would interest him and his club now. */
  negotiations(): NegotiationsDto {
    const log = this.m.offerLog ?? [];
    const order: string[] = [];
    const byPlayer = new Map<string, OfferLogEntry[]>();
    for (const e of log) {
      if (!byPlayer.has(e.playerId)) {
        byPlayer.set(e.playerId, []);
        order.push(e.playerId);
      }
      byPlayer.get(e.playerId)!.push(e);
    }
    const skill = this.scoutSkill();
    const me = this.myTeam;
    const items = order.map((playerId): NegotiationDto => {
      const entries = byPlayer.get(playerId)!;
      const attempts = entries.map((e) => ({
        id: e.id,
        kind: e.kind,
        toPerson: !!e.toPerson,
        fee: e.fee,
        steps: e.steps ?? [],
        paid: e.paid ?? null,
        salary: e.salary,
        years: e.years,
        season: e.season,
        round: e.round,
        status: e.status,
        reason: e.reason ?? null,
        why: e.why ?? [],
        askingFee: e.askingFee ?? null,
        clubName: e.clubId ? (() => { const t = this.g.findTeam(e.clubId); return t ? teamName(t) : null; })() : null,
      }));
      const found = this.g.findPlayer(playerId);
      const pending = entries.some((e) => e.status === 'pending');
      const base = { playerId, playerName: entries[0]!.playerName, attempts, pending };
      if (!found || found.p.status === 'retired') return { ...base, player: null, own: false, wishes: null, club: null, next: null };
      const { p, lg } = found;
      const own = p.teamId === me.id;
      const w = playerWishes(withPlayer(this.myLeague, p), p, me, skill);
      const wishes = { salaryLo: w.salaryLo, salaryHi: w.salaryHi, years: w.years, betterPlayers: w.betterPlayers, roleOk: w.roleOk, wantsWinner: w.wantsWinner, winnerOk: w.winnerOk };
      const owner = !own && p.teamId ? this.g.findTeam(p.teamId) : undefined;
      const onLoan = !!this.g.loanOf(p.id);
      const askingFee = owner && owner.controller === 'ai' && !onLoan ? aiAskingFee(lg, p) : owner ? null : 0;
      const loanFee = owner && owner.controller === 'ai' && !onLoan ? this.g.aiLoanFee(p) : null;
      const club = owner ? { name: teamName(owner), stance: clubStance(lg, p), askingFee, loanFee } : null;
      const last = entries[0]!;
      let next: NegotiationDto['next'] = null;
      if (last.status === 'accepted' || pending || last.kind === 'sale') {
        // Done deal or still waiting: nothing to offer now.
      } else if (own) {
        if (p.status === 'roster' && !onLoan) next = { kind: 'extension', fee: 0, salary: w.salaryLikely, years: w.years };
      } else if (!onLoan) {
        const human = !!owner && owner.controller !== 'ai';
        const wantLoan = last.kind === 'loan' && !!owner && p.status === 'roster';
        if (wantLoan && (loanFee !== null || human)) {
          next = { kind: 'loan', fee: human ? Math.round((last.fee * 1.2) / 1000) * 1000 : loanFee!, salary: p.contract?.salary ?? 0, years: 1 };
        } else if (human || askingFee !== null) {
          const fee = human ? Math.max(Math.round((last.fee * 1.15) / 1000) * 1000, Math.round(p.marketValue / 1000) * 1000) : askingFee!;
          next = { kind: 'transfer', fee, salary: Math.max(w.salaryLikely, last.kind === 'transfer' ? last.salary : 0), years: w.years };
        }
      }
      return { ...base, player: this.marketRow(p, lg), own, wishes, club, next };
    });
    return { items };
  }

  /** Another person offers this player for a loan: the minutes they ask the borrower to promise. */
  private loanListingOf(p: Player): LoanListing | undefined {
    if (!p.teamId || p.teamId === this.m.teamId) return undefined;
    return this.g.save.managers[p.teamId]?.loanListed?.find((x) => x.playerId === p.id);
  }

  /**
   * Players I could borrow: those other people offer for a loan (with the minutes they ask for),
   * then AI clubs' players they would lend.
   */
  loanMarket(f: { position: Position | 'any'; maxAge: number }): LoanMarketDto {
    const me = this.m.teamId;
    const fits = (p: Player) => (f.position === 'any' || p.position === f.position) && p.age < f.maxAge + 1;
    const people: LoanMarketRow[] = [];
    for (const m of Object.values(this.g.save.managers)) {
      if (m.teamId === me) continue;
      for (const x of m.loanListed ?? []) {
        const found = this.g.findPlayer(x.playerId);
        if (!found || found.p.teamId !== m.teamId || this.g.loanOf(x.playerId) || !fits(found.p)) continue;
        people.push({ ...this.marketRow(found.p, found.lg), loanFee: personLoanFee(found.p, x.minMinutes), minMinutes: x.minMinutes, person: true });
      }
    }
    people.sort((a, b) => b.ovr - a.ovr);
    const ai: LoanMarketRow[] = [];
    const cands: { p: Player; lg: League }[] = [];
    for (const d of this.world.divisions) {
      for (const p of Object.values(d.league.players)) {
        if (p.teamId === me || p.status !== 'roster' || !fits(p)) continue;
        cands.push({ p, lg: d.league });
      }
    }
    cands.sort((a, b) => b.p.ovr - a.p.ovr);
    let total = 0;
    for (const c of cands) {
      const fee = this.g.aiLoanFee(c.p);
      if (fee === null) continue;
      total++;
      if (ai.length < 40) ai.push({ ...this.marketRow(c.p, c.lg), loanFee: fee, minMinutes: 0, person: false });
    }
    return { people, ai, aiTotal: total, myListed: (this.m.loanListed ?? []).length };
  }

  offerQuote(playerId: string): OfferQuoteDto | null {
    const found = this.g.findPlayer(playerId);
    if (!found) return null;
    const { p, lg } = found;
    const team = this.myTeam;
    const budget = wageBudget(team);
    const pay = payroll(this.myLeague, team.id);
    const listing = this.loanListingOf(p);
    return {
      player: this.marketRow(p, lg),
      askingFee: aiAskingFee(lg, p),
      salaryDemand: salaryDemand(p),
      preferredYears: preferredYears(p),
      marketValue: p.marketValue,
      cash: team.finances.cash,
      payroll: pay,
      wageBudget: budget,
      wageRoom: budget - pay - Math.max(0, -team.finances.cash) * 0.5,
      rosterFull: false,
      humanOwned: this.marketRow(p, lg).humanOwned,
      loanFee: this.g.aiLoanFee(p) ?? (listing ? personLoanFee(p, listing.minMinutes) : null),
      loanMinutes: listing ? listing.minMinutes : null,
      academy: isAcademyDeal(p),
    };
  }

  standings(divisionKey?: string): StandingsDto {
    const world = this.world;
    const d = world.divisions.find((x) => x.league.id === divisionKey) ?? world.divisions.find((x) => x.league === this.myLeague)!;
    return {
      division: { key: d.league.id, tier: d.tier, index: d.index },
      divisions: world.divisions.map((x) => ({ key: x.league.id, tier: x.tier, index: x.index })),
      rows: this.standingRows(d.league),
      round: d.league.round,
      totalRounds: this.totalRounds(d.league),
      phase: d.league.phase,
      playoffs: d.league.playoffs.map((s) => ({
        round: s.round,
        high: this.teamRef(this.g.findTeam(s.highSeedId)!),
        low: this.teamRef(this.g.findTeam(s.lowSeedId)!),
        highWins: s.highWins,
        lowWins: s.lowWins,
        winnerId: s.winnerId,
      })),
    };
  }

  /** My division has finished: what the world still waits for before the off-season runs. */
  private seasonWait(): Overview['seasonWait'] {
    const mine = this.myLeague;
    if (mine.phase === 'regular') return null;
    if (mine.phase === 'playoffs' && mine.schedule.some((g) => !g.result && (g.homeId === this.m.teamId || g.awayId === this.m.teamId))) return null;
    if (mine.phase === 'playoffs' && mine.playoffs.some((s) => !s.winnerId && (s.highSeedId === this.m.teamId || s.lowSeedId === this.m.teamId))) return null;
    const busy = this.world.divisions.filter((d) => d.league.phase !== 'offseason');
    if (busy.length === 0) return { kind: 'close' };
    let maxDays = 0;
    let key = busy[0]!.league.id;
    for (const d of busy) {
      const lg = d.league;
      const w = lg.config.playoffWinsNeeded;
      const perRound = 2 * w - 1;
      const totalRounds = Math.ceil(Math.log2(Math.max(2, lg.config.playoffTeams)));
      let days: number;
      if (lg.phase === 'regular') days = this.totalRounds(lg) - lg.round + totalRounds * perRound;
      else {
        const cur = Math.max(0, ...lg.playoffs.map((s) => s.round));
        const left = Math.max(0, ...lg.playoffs.filter((s) => s.round === cur && !s.winnerId).map((s) => perRound - s.highWins - s.lowWins));
        days = left + (totalRounds - 1 - cur) * perRound;
      }
      if (days + 1 > maxDays) {
        maxDays = days + 1;
        key = lg.id;
      }
    }
    if (mine.phase === 'playoffs') key = mine.id;
    return { kind: 'playoffs', maxDays, divisionKey: key };
  }

  /** EuroLeague-style team ratings and player leaders of one division (default: the manager's). */
  leagueStats(divisionKey?: string): LeagueStatsDto {
    const world = this.world;
    const d = world.divisions.find((x) => x.league.id === divisionKey) ?? world.divisions.find((x) => x.league === this.myLeague)!;
    const lg = d.league;
    const rows: TeamStatsRow[] = [];
    for (const t of lg.teams) {
      const rec = lg.standings[t.id];
      const adv = rec ? teamAdvancedOf(rec) : null;
      if (!rec || !adv) continue;
      const values = {} as Record<TeamStatKey, number>;
      for (const k of TEAM_STAT_KEYS) values[k] = adv[k];
      rows.push({ team: this.teamRef(t), games: adv.games, w: rec.w, l: rec.l, values, ranks: {} as Record<TeamStatKey, number> });
    }
    for (const k of TEAM_STAT_KEYS) {
      const low = LOWER_IS_BETTER.includes(k);
      const sorted = [...rows].sort((a, b) => (low ? a.values[k] - b.values[k] : b.values[k] - a.values[k]));
      sorted.forEach((r, i) => {
        // Ties share the better place.
        const prev = sorted[i - 1];
        r.ranks[k] = prev && Math.abs(prev.values[k] - r.values[k]) < 1e-9 ? prev.ranks[k] : i + 1;
      });
    }
    rows.sort((a, b) => a.ranks.net - b.ranks.net);

    const teamGames = rows.length ? Math.round(rows.reduce((s, r) => s + r.games, 0) / rows.length) : 0;
    const minGames = Math.max(1, Math.ceil(teamGames / 2));
    const teams = new Map(lg.teams.map((t) => [t.id, t]));
    const pool = Object.values(lg.players)
      .filter((p) => p.status === 'roster' && p.teamId && teams.has(p.teamId) && (p.stats.gp ?? 0) >= minGames)
      .map((p) => ({ p, a: playerAdvanced(p.stats) }));
    // Shooting leaders need enough attempts, as in EuroLeague's tables.
    const qualifies: Partial<Record<PlayerStatKey, (a: (typeof pool)[number]['a']) => boolean>> = {
      ts: (a) => a.fga >= 5 * a.gp,
      efg: (a) => a.fga >= 5 * a.gp,
      threePct: (a) => a.tpa >= 1.5 * a.gp,
      ftPct: (a) => a.fta >= 1.2 * a.gp,
    };
    const leaders = {} as Record<PlayerStatKey, PlayerLeaderRow[]>;
    for (const k of PLAYER_STAT_KEYS) {
      const q = qualifies[k];
      leaders[k] = pool
        .filter((x) => x.a.mpg >= 10 && (!q || q(x.a)))
        .sort((a, b) => b.a[k] - a.a[k])
        .slice(0, 15)
        .map(({ p, a }) => ({ id: p.id, name: fullName(p), team: this.teamRef(teams.get(p.teamId!)!), position: p.position, age: p.age, gp: a.gp, value: a[k] }));
    }
    return {
      division: { key: lg.id, tier: d.tier, index: d.index },
      divisions: world.divisions.map((x) => ({ key: x.league.id, tier: x.tier, index: x.index })),
      rows,
      leaders,
      minGames,
      teamGames,
    };
  }

  extension(playerId: string): ExtensionDto | null {
    const lg = this.myLeague;
    const p = lg.players[playerId];
    if (!p || p.teamId !== this.m.teamId || p.status !== 'roster') return null;
    const q = extensionQuote(lg, this.m.teamId, playerId);
    const team = this.myTeam;
    return {
      playerId,
      name: fullName(p),
      currentSalary: p.contract?.salary ?? 0,
      yearsLeft: p.contract?.yearsLeft ?? 0,
      salaryDemand: q.salaryDemand,
      preferredYears: q.preferredYears,
      wageRoom: wageBudget(team) - payroll(lg, team.id),
    };
  }

  // ---------- actions ----------

  /**
   * Offer for a player: to an AI club or a free agent (answered on the next game
   * day), or to another person's club (they accept or decline). `kind` 'loan'
   * borrows him until the end of the season: the fee goes to the owner and the
   * borrower pays his wages.
   */
  submitOffer(playerId: string, fee: number, salary: number, years: number, kind: 'transfer' | 'loan' = 'transfer', minMinutes = 0): ActionResult {
    if (![fee, salary, years, minMinutes].every((x) => Number.isFinite(x) && x >= 0)) return { ok: false, reason: 'invalid' };
    if (kind !== 'transfer' && kind !== 'loan') return { ok: false, reason: 'invalid' };
    const found = this.g.findPlayer(playerId);
    if (!found) return { ok: false, reason: 'gone' };
    if (found.p.teamId === this.m.teamId) return { ok: false, reason: 'own' };
    if (this.g.loanOf(playerId)) return { ok: false, reason: 'onLoan' };
    if (this.m.myOffers.some((o) => o.playerId === playerId) || this.sentHumanOffers().some((o) => o.playerId === playerId)) return { ok: false, reason: 'duplicate' };
    const owner = found.p.teamId ? this.g.findTeam(found.p.teamId) : undefined;
    if (kind === 'loan') {
      if (!owner || found.p.status !== 'roster') return { ok: false, reason: 'notForSale' };
      salary = found.p.contract?.salary ?? 0;
      years = 1;
    }
    const lg = this.myLeague;
    // Budget checks run against the person's own division books.
    const pre = precheckOffer(withPlayer(lg, found.p), this.m.teamId, playerId, { fee, salary, years });
    if (!pre.ok) return { ok: false, reason: pre.reason };
    const committed = this.m.myOffers.reduce((s, o) => s + o.fee, 0) + this.sentHumanOffers().reduce((s, o) => s + o.fee, 0);
    if (committed + fee > this.myTeam.finances.cash) return { ok: false, reason: 'cash' };
    const offer = { id: `o${this.g.save.nextId++}`, playerId, fee: Math.round(fee), salary: Math.round(salary), years: Math.round(years), day: this.g.save.day, kind };
    const toPerson = !!owner && owner.controller !== 'ai';
    const ownerM = toPerson ? this.g.save.managers[owner!.id] : undefined;
    if (toPerson && !ownerM) return { ok: false, reason: 'gone' };
    this.logOffer({ id: offer.id, playerId, playerName: fullName(found.p), clubId: owner?.id ?? null, kind, toPerson, fee: offer.fee, salary: offer.salary, years: offer.years });
    if (toPerson) {
      // A player offered for a loan comes with the minutes the owner asked for.
      const promise = kind === 'loan' ? Math.min(40, Math.max(Math.round(minMinutes), ownerM!.loanListed?.find((x) => x.playerId === playerId)?.minMinutes ?? 0)) : 0;
      this.g.save.humanOffers = [...(this.g.save.humanOffers ?? []), { ...offer, fromTeamId: this.m.teamId, toTeamId: owner!.id, ...(promise ? { minMinutes: promise } : {}) }];
      // The owner keeps the bid in their own history too.
      if (kind === 'transfer') {
        const olg = leagueOfTeam(this.world, owner!.id) ?? lg;
        addLog(ownerM!, { id: offer.id, playerId, playerName: fullName(found.p), clubId: this.m.teamId, kind: 'sale', toPerson: true, paid: acquisitionOf(found.p, this.world.divisions.map((d) => d.league)).fee, fee: offer.fee, salary: offer.salary, years: offer.years, day: this.g.save.day, season: olg.season, round: olg.round, status: 'pending', steps: [{ by: 'them', fee: offer.fee }] });
      }
      return { ok: true };
    }
    this.m.myOffers.push(offer);
    return { ok: true };
  }

  cancelOffer(id: string): ActionResult {
    settleOffer(this.m, id, this.g.save.day, { status: 'withdrawn' });
    this.m.myOffers = this.m.myOffers.filter((o) => o.id !== id);
    this.g.save.humanOffers = (this.g.save.humanOffers ?? []).filter((o) => !(o.id === id && o.fromTeamId === this.m.teamId));
    return { ok: true };
  }

  sentHumanOffers(): HumanOffer[] {
    return (this.g.save.humanOffers ?? []).filter((o) => o.fromTeamId === this.m.teamId);
  }

  /** Offers other people made for this club's players. */
  receivedHumanOffers(): HumanOfferDto[] {
    return (this.g.save.humanOffers ?? [])
      .filter((o) => o.toTeamId === this.m.teamId || o.fromTeamId === this.m.teamId)
      .flatMap((o) => {
        const p = this.g.findPlayer(o.playerId)?.p;
        const from = this.g.findTeam(o.fromTeamId);
        const to = this.g.findTeam(o.toTeamId);
        if (!p || !from || !to) return [];
        return [
          {
            id: o.id,
            player: { id: p.id, name: fullName(p), ovr: Math.round(p.ovr), age: Math.floor(p.age), position: p.position },
            from: this.teamRef(from),
            to: this.teamRef(to),
            fee: o.fee,
            salary: o.salary,
            years: o.years,
            kind: o.kind,
            minMinutes: o.minMinutes ?? 0,
            mine: o.fromTeamId === this.m.teamId,
          },
        ];
      });
  }

  /** The owner answers another person's offer. */
  respondHumanOffer(id: string, accept: boolean): ActionResult {
    const s = this.g.save;
    // The buyer answers the owner's asking price.
    const c = (s.humanOffers ?? []).find((x) => x.id === id && x.fromTeamId === this.m.teamId && x.counterFee);
    if (c) {
      const sellerM = s.managers[c.toTeamId];
      const p = this.g.findPlayer(c.playerId)?.p;
      if (!sellerM || !p) return { ok: false, reason: 'gone' };
      const seller = new ClubSession(this.g, sellerM);
      if (!accept) {
        s.humanOffers = (s.humanOffers ?? []).filter((x) => x.id !== id);
        settleOffer(this.m, id, s.day, { status: 'withdrawn' });
        settleOffer(sellerM, id, s.day, { status: 'rejected', reason: 'buyerDeclined' });
        seller.addNews('buyerWalked', { player: fullName(p), playerId: p.id, team: teamName(this.myTeam) });
        return { ok: true };
      }
      const fee = c.counterFee!;
      const others = this.m.myOffers.reduce((x, y) => x + y.fee, 0) + this.sentHumanOffers().reduce((x, y) => x + (y.id === id ? 0 : y.fee), 0);
      if (others + fee > this.myTeam.finances.cash) return { ok: false, reason: 'cash' };
      logStep(this.m, id, 'me', fee);
      logStep(sellerM, id, 'them', fee);
      c.fee = fee;
      delete c.counterFee;
      return seller.sellToPerson(id);
    }
    return this.sellToPerson(id, accept);
  }

  /** The owner answers another person's bid (accept: sell at the bid's fee). */
  private sellToPerson(id: string, accept = true): ActionResult {
    const s = this.g.save;
    const o = (s.humanOffers ?? []).find((x) => x.id === id && x.toTeamId === this.m.teamId);
    if (!o) return { ok: false, reason: 'gone' };
    s.humanOffers = (s.humanOffers ?? []).filter((x) => x.id !== id);
    const p = this.g.findPlayer(o.playerId)?.p;
    const buyer = s.managers[o.fromTeamId];
    if (!p || p.teamId !== this.m.teamId || !buyer) return { ok: false, reason: 'gone' };
    const name = fullName(p);
    const buyerTeam = this.g.findTeam(o.fromTeamId);
    const buyerSession = new ClubSession(this.g, buyer);
    if (!accept) {
      settleOffer(buyer, o.id, s.day, { status: 'rejected', reason: 'ownerDeclined' });
      settleOffer(this.m, o.id, s.day, { status: 'rejected', reason: 'declinedByMe' });
      buyerSession.addNews('dealRejected', { player: name, playerId: p.id, team: teamName(this.myTeam) });
      return { ok: true };
    }
    if (p.status === 'roster' && rosterOf(this.myLeague, this.m.teamId).length <= RULES.personRosterMin) {
      s.humanOffers = [...(s.humanOffers ?? []), o];
      return { ok: false, reason: 'rosterMin' };
    }
    let res: { ok: boolean; reason?: string };
    let why: RefusalReason[] | undefined;
    if (o.kind === 'loan') res = this.g.startLoan(o.fromTeamId, p, o.fee, o.minMinutes ?? 0);
    else
      res = withMarketView(this.world, (view) => {
        const r = resolveHumanOffer(view, o.fromTeamId, o.playerId, { fee: o.fee, salary: o.salary, years: o.years }, this.g.rng(), { sellerAgreed: true });
        const bt = view.teams.find((t) => t.id === o.fromTeamId);
        if (!r.ok && r.reason === 'playerRefused' && bt) why = refusalReasons(view, p, bt, o.salary, o.years);
        return r;
      });
    settleOffer(buyer, o.id, s.day, { status: res.ok ? 'accepted' : 'rejected', reason: res.ok ? undefined : res.reason ?? 'playerRefused', why });
    settleOffer(this.m, o.id, s.day, res.ok ? { status: 'accepted', fee: o.fee } : { status: 'rejected', reason: res.reason ?? 'playerRefused' });
    if (res.ok) {
      this.m.listed = this.m.listed.filter((x) => x !== p.id);
      this.m.incoming = this.m.incoming.filter((x) => x.playerId !== p.id);
      s.humanOffers = (s.humanOffers ?? []).filter((x) => x.playerId !== p.id);
      this.addNews(o.kind === 'loan' ? 'loanOut' : 'sold', { player: name, playerId: p.id, team: buyerTeam ? teamName(buyerTeam) : '?', fee: o.fee });
      buyerSession.addNews(o.kind === 'loan' ? 'loanIn' : 'playerBought', { player: name, playerId: p.id, team: teamName(this.myTeam), fee: o.fee });
      return { ok: true };
    }
    buyerSession.addNews('dealRejected', { player: name, playerId: p.id, team: teamName(this.myTeam), reason: res.reason ?? '' });
    return { ok: false, reason: res.reason ?? 'playerRefused' };
  }

  /** Let a player go: he becomes a free agent and gets half of the rest of his contract. */
  releasePlayer(playerId: string): ActionResult {
    const lg = this.myLeague;
    const p = lg.players[playerId];
    if (!p || p.teamId !== this.m.teamId) return { ok: false, reason: 'gone' };
    if (this.g.loanOf(p.id)) return { ok: false, reason: 'onLoan' };
    if (p.status === 'roster' && rosterOf(lg, this.m.teamId).length <= RULES.personRosterMin) return { ok: false, reason: 'rosterMin' };
    const cost = Math.round(((p.contract?.salary ?? 0) * (p.contract?.yearsLeft ?? 0) * 0.5) / 1000) * 1000;
    if (cost > 0) addExpense(this.myTeam, 'releases', cost);
    const team = this.myTeam;
    team.rotation = team.rotation.filter((id) => id !== p.id);
    p.teamId = null;
    p.status = 'freeAgent';
    p.contract = null;
    p.faRounds = 0;
    this.m.listed = this.m.listed.filter((id) => id !== p.id);
    this.m.incoming = this.m.incoming.filter((o) => o.playerId !== p.id);
    this.addNews('released', { player: fullName(p), playerId: p.id, fee: cost });
    return { ok: true };
  }

  // ---------- matches ----------

  schedule(): ScheduleDto {
    const lg = this.myLeague;
    const me = this.m.teamId;
    const reports = this.g.save.reports ?? {};
    const fixtures: FixtureDto[] = lg.schedule
      .filter((g) => g.homeId === me || g.awayId === me)
      .map((g: ScheduledGame) => {
        const home = g.homeId === me;
        const opp = this.g.findTeam(home ? g.awayId : g.homeId);
        const r = g.result;
        const my = r ? (home ? r.homeScore : r.awayScore) : 0;
        const op = r ? (home ? r.awayScore : r.homeScore) : 0;
        return {
          gameId: g.id,
          round: g.round,
          playoff: g.playoff,
          home,
          opponent: opp ? this.teamRef(opp) : { id: '?', name: '?', abbrev: '?', colors: ['#888', '#fff'], isMine: false },
          result: r ? { my, opp: op, won: my > op } : null,
          hasReport: !!reports[g.id],
        };
      });
    return { team: this.teamRef(this.myTeam), season: lg.season, fixtures };
  }

  gameReport(gameId: string): GameReportDto | null {
    const r = this.g.save.reports?.[gameId];
    if (!r) return null;
    const ref = (id: string): TeamRef => {
      const t = this.g.findTeam(id);
      return t ? this.teamRef(t) : { id, name: '?', abbrev: '?', colors: ['#888', '#fff'], isMine: false };
    };
    return {
      gameId: r.gameId,
      season: r.season,
      round: r.round,
      playoff: r.playoff,
      home: ref(r.homeId),
      away: ref(r.awayId),
      score: r.score,
      periods: r.periods,
      overtimes: r.overtimes,
      attendance: r.attendance,
      box: r.box,
      events: r.events,
      youth: !!r.youth,
    };
  }

  // ---------- club: money, arena, academy, sponsors ----------

  club(): ClubDto {
    const lg = this.myLeague;
    const team = this.myTeam;
    const f = team.finances;
    const games = lg.schedule.filter((g) => g.homeId === team.id && g.result);
    const avgAttendance = games.length ? Math.round(games.reduce((s, g) => s + (g.result?.attendance ?? 0), 0) / games.length) : 0;
    const offers: Record<string, SponsorDto[]> = {};
    if (this.canSwitchSponsors()) for (const [slot, list] of Object.entries(this.m.sponsorOffers ?? {})) offers[slot] = list.map(sponsorDto);
    return {
      team: this.teamRef(team),
      season: lg.season,
      round: lg.round,
      cash: Math.round(f.cash),
      seasonRevenue: roundAll(f.seasonRevenue),
      seasonExpenses: roundAll(f.seasonExpenses),
      lastSeasonRevenue: f.lastSeasonRevenue,
      payroll: payroll(lg, team.id),
      wageBudget: wageBudget(team),
      ticketPrice: f.ticketPrice,
      arenaCapacity: f.arenaCapacity,
      avgAttendance,
      arenaExpandSeats: ARENA_STEP,
      arenaExpandCost: arenaExpandCost(f.arenaCapacity),
      fans: Math.round(f.fans),
      followers: Math.round(f.followers),
      mood: Math.round(f.mood),
      academyLevel: f.academyLevel,
      academyUpgradeCost: f.academyLevel >= 10 ? null : academyUpgradeCost(f.academyLevel),
      academyUpkeep: academyUpkeep(f.academyLevel),
      academyUpkeepNext: academyUpkeep(Math.min(10, f.academyLevel + 1)),
      sponsors: f.sponsors.map(sponsorDto),
      sponsorOffers: offers,
      chemistry: Math.round(team.chemistry ?? 50),
    };
  }

  setTicketPrice(price: number): ActionResult {
    if (!Number.isFinite(price)) return { ok: false, reason: 'invalid' };
    this.myTeam.finances.ticketPrice = Math.max(5, Math.min(80, Math.round(price)));
    return { ok: true };
  }

  expandArena(): ActionResult {
    const f = this.myTeam.finances;
    if (f.arenaCapacity >= ARENA_MAX) return { ok: false, reason: 'max' };
    const cost = arenaExpandCost(f.arenaCapacity);
    if (f.cash < cost) return { ok: false, reason: 'cash' };
    addExpense(this.myTeam, 'arenaBuild', cost);
    f.arenaCapacity += ARENA_STEP;
    return { ok: true };
  }

  upgradeAcademy(): ActionResult {
    const f = this.myTeam.finances;
    if (f.academyLevel >= 10) return { ok: false, reason: 'max' };
    const cost = academyUpgradeCost(f.academyLevel);
    if (f.cash < cost) return { ok: false, reason: 'cash' };
    addExpense(this.myTeam, 'academyUpgrade', cost);
    f.academyLevel += 1;
    return { ok: true };
  }

  canSwitchSponsors(): boolean {
    const lg = this.myLeague;
    return lg.phase === 'regular' && lg.round < SPONSOR_SWITCH_ROUNDS;
  }

  /** New alternative deals for every sponsor slot (after the season changes, or on joining). */
  refreshSponsorOffers(): void {
    const rng = this.g.rng();
    const out: Record<string, SponsorDeal[]> = {};
    for (const slot of new Set(this.myTeam.finances.sponsors.map((s) => s.slot))) out[slot] = sponsorOffers(this.myTeam, rng, slot);
    this.m.sponsorOffers = out;
  }

  chooseSponsor(slot: string, index: number): ActionResult {
    if (!this.canSwitchSponsors()) return { ok: false, reason: 'late' };
    const offer = this.m.sponsorOffers?.[slot]?.[index];
    if (!offer) return { ok: false, reason: 'gone' };
    const list = this.myTeam.finances.sponsors;
    const i = list.findIndex((s) => s.slot === slot);
    if (i < 0) return { ok: false, reason: 'gone' };
    list[i] = { ...offer };
    delete this.m.sponsorOffers![slot];
    this.addNews('sponsorSigned', { company: offer.company, fee: offer.fixed });
    return { ok: true };
  }

  // ---------- training and staff ----------

  training(): TrainingDto {
    const team = this.myTeam;
    const t = team.training ?? DEFAULT_TRAINING;
    const staff = this.myStaff();
    const held = new Set(staff.map((s) => s.role));
    const lg = this.myLeague;
    const roster = rosterOf(lg, team.id);
    const order = new Map(team.rotation.map((id, i) => [id, i]));
    roster.sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99));
    const lastLog = team.trainingLog?.at(-1);
    const lastDelta = new Map((lastLog?.season === lg.season ? lastLog.players : []).map((x) => [x.id, x.delta]));
    const players = roster.map((p) => {
      const c = this.condition(p);
      return {
        id: p.id,
        name: fullName(p),
        position: p.position,
        age: Math.floor(p.age),
        ovr: Math.round(p.ovr),
        seasonOvrDelta: c.seasonOvrDelta,
        lastStepDelta: lastDelta.get(p.id) ?? 0,
        fitness: c.fitness,
        injuryRisk: c.injuryRisk,
        injuryGames: p.injuryGames,
        load: c.load,
        focus: c.focus,
        ownLoad: c.ownLoad,
        ownFocus: c.ownFocus,
        topAttrs: [...c.seasonAttrs.filter((x) => x.delta > 0).slice(0, 2), ...c.seasonAttrs.filter((x) => x.delta < 0).slice(-1)],
        advice: this.advice(p, c),
        mentor: (() => {
          const m = mentorOf(lg, team, p);
          return m ? { id: m.id, name: fullName(m) } : null;
        })(),
        mentee: (() => {
          const id = Object.entries(t.mentors ?? {}).find(([, v]) => v === p.id)?.[0];
          const m = id ? lg.players[id] : undefined;
          return m && m.teamId === team.id ? { id: m.id, name: fullName(m) } : null;
        })(),
        retrain: t.retrain?.[p.id] ? { to: t.retrain[p.id]!.to, progress: t.retrain[p.id]!.progress } : null,
        grumbling: grumbling(team, p.id),
        hardStreak: t.hardStreak?.[p.id] ?? 0,
      };
    });
    const weeks = (team.trainingLog ?? [])
      .filter((w) => w.season === lg.season)
      .map((w) => {
        const mine = w.players.filter((x) => lg.players[x.id]?.teamId === team.id);
        const best = mine.reduce<(typeof mine)[number] | null>((b, x) => (!b || x.delta > b.delta ? x : b), null);
        return {
          round: w.round,
          total: mine.reduce((sum, x) => sum + x.delta, 0),
          up: mine.filter((x) => x.delta > 0).length,
          down: mine.filter((x) => x.delta < 0).length,
          best: best && best.delta > 0 ? { name: fullName(lg.players[best.id]!), delta: best.delta } : null,
          players: mine
            .filter((x) => Math.round(x.delta) !== 0 || x.attrs.length > 0)
            .map((x) => {
              const pl = lg.players[x.id]!;
              return {
                id: x.id,
                name: fullName(pl),
                position: pl.position,
                ovr: Math.round(x.ovr),
                delta: Math.round(x.delta),
                attrs: x.attrs.map(([key, d]) => ({ key, delta: Math.round(d) })).filter((a) => a.delta !== 0),
              };
            })
            .sort((a, b) => b.delta - a.delta || a.name.localeCompare(b.name)),
        };
      })
      .reverse();
    const healthy = players.filter((p) => p.injuryGames === 0);
    const every = lg.config.progressionEveryRounds;
    const stats = {
      avgFitness: healthy.length ? Math.round(healthy.reduce((s, p) => s + p.fitness, 0) / healthy.length) : 100,
      tired: healthy.filter((p) => p.fitness < 70).length,
      injured: players.length - healthy.length,
      avgRisk: healthy.length ? Math.round((healthy.reduce((s, p) => s + p.injuryRisk, 0) / healthy.length) * 1000) / 1000 : 0,
      seasonOvr: players.reduce((s, p) => s + p.seasonOvrDelta, 0),
      improved: players.filter((p) => p.seasonOvrDelta > 0).length,
      declined: players.filter((p) => p.seasonOvrDelta < 0).length,
      nextStepIn: lg.phase === 'regular' ? every - (lg.round % every) : 0,
    };
    const coach = staff.find((s) => s.role === 'headCoach');
    return {
      load: t.load,
      focus: t.focus,
      players,
      weeks,
      stats,
      report: { author: coach ? `${coach.firstName} ${coach.lastName}` : null, notes: this.staffNotes(players, stats, staff, held) },
      facilityLevel: t.facilityLevel,
      facilityUpgradeCost: t.facilityLevel >= 10 ? null : facilityCost(t.facilityLevel),
      chemistry: Math.round(team.chemistry ?? 50),
      staff: staff.map((s) => staffDto(s, lg.season)),
      emptyRoles: STAFF_ROLES.filter((r) => !held.has(r)),
      staffBudgetNote: staff.reduce((s, x) => s + x.salary, 0),
      camp: {
        done: t.camp?.season === lg.season ? t.camp.level : null,
        open: lg.phase === 'regular' && lg.round < CAMP_LAST_ROUND && t.camp?.season !== lg.season,
        lastRound: CAMP_LAST_ROUND,
        options: CAMP_LEVELS.slice(1).map((c, i) => ({ level: i + 1, cost: c.cost, chemistry: c.chemistry, growth: Math.round(c.growth * 100) })),
      },
      mentorAges: { mentor: MENTOR_MIN_AGE, mentee: MENTEE_MAX_AGE },
    };
  }

  /** Pair a young player with a veteran ('none' ends it). One mentee per mentor. */
  setMentor(menteeId: string, mentorId: string): ActionResult {
    const team = this.myTeam;
    const lg = this.myLeague;
    const p = lg.players[menteeId];
    if (!p || p.teamId !== team.id || p.status !== 'roster') return { ok: false, reason: 'gone' };
    const t = { ...(team.training ?? DEFAULT_TRAINING) };
    const mentors = { ...(t.mentors ?? {}) };
    if (mentorId === 'none') delete mentors[menteeId];
    else {
      const m = lg.players[mentorId];
      if (!m || m.teamId !== team.id || m.status !== 'roster') return { ok: false, reason: 'gone' };
      if (p.age >= MENTEE_MAX_AGE + 1 || m.age < MENTOR_MIN_AGE) return { ok: false, reason: 'mentorAge' };
      for (const [k, v] of Object.entries(mentors)) if (v === mentorId) delete mentors[k];
      mentors[menteeId] = mentorId;
    }
    t.mentors = mentors;
    team.training = t;
    return { ok: true };
  }

  /** Start (or stop with 'none') learning a neighbouring position (one or two steps away). */
  retrainPosition(playerId: string, to: string): ActionResult {
    const team = this.myTeam;
    const lg = this.myLeague;
    const p = lg.players[playerId];
    if (!p || p.teamId !== team.id || p.status !== 'roster') return { ok: false, reason: 'gone' };
    const t = { ...(team.training ?? DEFAULT_TRAINING) };
    const retrain = { ...(t.retrain ?? {}) };
    if (to === 'none') delete retrain[playerId];
    else {
      if (!(POSITIONS as readonly string[]).includes(to) || to === p.position) return { ok: false, reason: 'invalid' };
      const d = positionDistance(p.position, to as Position);
      if (d > 2) return { ok: false, reason: 'tooFar' };
      retrain[playerId] = { to: to as Position, progress: retrain[playerId]?.to === to ? retrain[playerId]!.progress : 0 };
    }
    t.retrain = retrain;
    team.training = t;
    return { ok: true };
  }

  /** Pre-season camp (early in the season, once): chemistry now, faster development all season, everyone fresh. */
  trainingCamp(level: number): ActionResult {
    const team = this.myTeam;
    const lg = this.myLeague;
    const c = CAMP_LEVELS[level];
    if (!c || level < 1) return { ok: false, reason: 'invalid' };
    const t = team.training ?? DEFAULT_TRAINING;
    if (t.camp?.season === lg.season) return { ok: false, reason: 'late' };
    if (lg.phase !== 'regular' || lg.round >= CAMP_LAST_ROUND) return { ok: false, reason: 'late' };
    if (team.finances.cash < c.cost) return { ok: false, reason: 'cash' };
    addExpense(team, 'trainingCamp', c.cost);
    team.training = { ...t, camp: { season: lg.season, level } };
    team.chemistry = Math.min(100, (team.chemistry ?? 50) + c.chemistry);
    for (const p of rosterOf(lg, team.id)) p.fitness = 100;
    this.addNews('trainingCamp', { level, chemistry: c.chemistry });
    return { ok: true };
  }

  setTraining(load: string, focus: string): ActionResult {
    const loads: TrainingLoad[] = ['light', 'normal', 'hard'];
    const focuses: TrainingFocus[] = ['balanced', 'physical', 'shooting', 'playmaking', 'defense', 'rebounding'];
    if (!loads.includes(load as TrainingLoad) || !focuses.includes(focus as TrainingFocus)) return { ok: false, reason: 'invalid' };
    const team = this.myTeam;
    team.training = { ...(team.training ?? DEFAULT_TRAINING), load: load as TrainingLoad, focus: focus as TrainingFocus };
    return { ok: true };
  }

  /** What the coaching staff tells the manager: who is tired, at risk, improving, and what to change. */
  private staffNotes(players: TrainingPlayerDto[], stats: TrainingDto['stats'], staff: StaffMember[], held: Set<string>): StaffNote[] {
    const notes: StaffNote[] = [];
    const t = this.myTeam.training ?? DEFAULT_TRAINING;
    const names = (list: TrainingPlayerDto[]) => list.slice(0, 3).map((p) => p.name).join(', ');
    const healthy = players.filter((p) => p.injuryGames === 0);
    const exhausted = healthy.filter((p) => p.fitness < 60 && p.load !== 'rest');
    const tired = healthy.filter((p) => p.fitness >= 60 && p.fitness < 72 && p.load !== 'rest' && p.load !== 'light');
    if (exhausted.length) notes.push({ kind: 'exhausted', tone: 'bad', params: { players: names(exhausted) } });
    if (tired.length) notes.push({ kind: 'tired', tone: 'warn', params: { players: names(tired) } });
    const risky = healthy.filter((p) => p.injuryRisk >= 0.04).sort((a, b) => b.injuryRisk - a.injuryRisk);
    if (risky.length) notes.push({ kind: 'risk', tone: 'warn', params: { players: names(risky), pct: Math.round(risky[0]!.injuryRisk * 100) } });
    if (t.load === 'hard' && stats.avgFitness < 75) notes.push({ kind: 'hardLoad', tone: 'warn', params: { fit: stats.avgFitness } });
    if (t.load === 'light' && stats.avgFitness >= 90) notes.push({ kind: 'lightLoad', tone: 'info', params: {} });
    const rested = healthy.filter((p) => p.load === 'rest' && p.fitness >= 95);
    if (rested.length) notes.push({ kind: 'rested', tone: 'info', params: { players: names(rested) } });
    const up = [...players].filter((p) => p.seasonOvrDelta > 0).sort((a, b) => b.seasonOvrDelta - a.seasonOvrDelta);
    if (up.length) notes.push({ kind: 'improving', tone: 'good', params: { players: up.slice(0, 3).map((p) => `${p.name} +${p.seasonOvrDelta}`).join(', ') } });
    const down = players.filter((p) => p.seasonOvrDelta <= -2);
    if (down.length) notes.push({ kind: 'declining', tone: 'warn', params: { players: down.slice(0, 3).map((p) => `${p.name} ${p.seasonOvrDelta}`).join(', ') } });
    // Weakest skill group of the starting five: a hint for the team focus.
    const lg = this.myLeague;
    const starters = this.myTeam.rotation.slice(0, 5).map((id) => lg.players[id]).filter((p): p is Player => !!p);
    if (starters.length === 5) {
      const groups = (['physical', 'shooting', 'playmaking', 'defense', 'rebounding'] as const).map((g) => {
        const keys = ATTRIBUTE_GROUPS[g]!;
        return { g, avg: starters.reduce((s, p) => s + keys.reduce((x, k) => x + p.attrs[k], 0) / keys.length, 0) / 5 };
      });
      const weak = groups.reduce((a, b) => (b.avg < a.avg ? b : a));
      if (t.focus !== weak.g) notes.push({ kind: 'focusHint', tone: 'info', params: { group: weak.g } });
    }
    for (const role of ['headCoach', 'fitnessCoach', 'medic'] as const) if (!held.has(role)) notes.push({ kind: 'missing', tone: 'info', params: { role } });
    const weakStaff = staff.filter((s) => s.skill < 45);
    if (weakStaff.length) notes.push({ kind: 'weakStaff', tone: 'info', params: { name: `${weakStaff[0]!.firstName} ${weakStaff[0]!.lastName}`, role: weakStaff[0]!.role } });
    const chem = Math.round(this.myTeam.chemistry ?? 50);
    if (chem < 45) notes.push({ kind: 'chemistryLow', tone: 'warn', params: { n: chem } });
    if (notes.every((n) => n.tone === 'good' || n.tone === 'info') && !exhausted.length) notes.unshift({ kind: 'allGood', tone: 'good', params: { fit: stats.avgFitness } });
    return notes;
  }

  /** A player's own training: load ('team' = follow the team) and focus ('team' = follow the team). */
  setPlayerTraining(playerId: string, load: string, focus: string): ActionResult {
    const team = this.myTeam;
    const p = this.myLeague.players[playerId];
    if (!p || p.teamId !== team.id) return { ok: false, reason: 'gone' };
    const loads: (PlayerLoad | 'team')[] = ['team', 'rest', 'light', 'normal', 'hard'];
    const focuses: (TrainingFocus | 'team')[] = ['team', 'balanced', 'physical', 'shooting', 'playmaking', 'defense', 'rebounding'];
    if (!loads.includes(load as PlayerLoad) || !focuses.includes(focus as TrainingFocus)) return { ok: false, reason: 'invalid' };
    const t = { ...(team.training ?? DEFAULT_TRAINING) };
    const pl = { ...(t.playerLoad ?? {}) };
    const pf = { ...(t.playerFocus ?? {}) };
    if (load === 'team') delete pl[playerId];
    else pl[playerId] = load as PlayerLoad;
    if (focus === 'team') delete pf[playerId];
    else pf[playerId] = focus as TrainingFocus;
    t.playerLoad = pl;
    t.playerFocus = pf;
    team.training = t;
    return { ok: true };
  }

  /** Follow the coaches' suggestion for one player, or for the whole first team ('all'). */
  applyAdvice(playerId: string): ActionResult {
    const team = this.myTeam;
    const lg = this.myLeague;
    const ids = playerId === 'all' ? rosterOf(lg, team.id).map((p) => p.id) : [playerId];
    let changed = 0;
    for (const id of ids) {
      const p = lg.players[id];
      if (!p || p.teamId !== team.id || p.status !== 'roster') {
        if (playerId !== 'all') return { ok: false, reason: 'gone' };
        continue;
      }
      const a = this.advice(p, this.condition(p));
      if (a.followed) continue;
      const t = team.training ?? DEFAULT_TRAINING;
      // Keep it tidy: a suggestion equal to the team setting follows the team.
      const r = this.setPlayerTraining(id, a.load === t.load ? 'team' : a.load, a.focus === t.focus ? 'team' : a.focus);
      if (r.ok) changed++;
    }
    return { ok: true, message: String(changed) };
  }

  /** Send a staff member on a course: skill grows (more for those far from their ceiling), once a season. */
  staffCourse(staffId: string): ActionResult {
    const lg = this.myLeague;
    const s = lg.staff?.[staffId];
    const team = this.myTeam;
    if (!s || s.teamId !== team.id) return { ok: false, reason: 'gone' };
    if (s.courseSeason === lg.season) return { ok: false, reason: 'late' };
    if (s.courseDaysLeft) return { ok: false, reason: 'onCourse' };
    if (s.skill >= licenceCap(s)) return { ok: false, reason: 'licenceCap' };
    const cost = courseCost(s);
    if (team.finances.cash < cost) return { ok: false, reason: 'cash' };
    addExpense(team, 'staffCourses', cost);
    const gain = Math.max(1, Math.round((Math.max(s.potential, s.skill + 3) - s.skill) * 0.25 + 1));
    s.skill = Math.min(licenceCap(s), s.skill + gain);
    s.potential = Math.max(s.potential, s.skill);
    s.courseSeason = lg.season;
    this.addNews('staffCourse', { name: `${s.firstName} ${s.lastName}`, gain, skill: s.skill });
    return { ok: true };
  }

  /** Send a coach for the next licence: costs money, takes a few game days (works at 3/4 meanwhile), raises his ceiling. */
  staffLicence(staffId: string): ActionResult {
    const lg = this.myLeague;
    const s = lg.staff?.[staffId];
    const team = this.myTeam;
    if (!s || s.teamId !== team.id) return { ok: false, reason: 'gone' };
    s.licence ??= licenceOf(s);
    if (s.licence >= 3) return { ok: false, reason: 'max' };
    if (s.courseDaysLeft) return { ok: false, reason: 'onCourse' };
    if (!licenceReady(s)) return { ok: false, reason: 'notReady' };
    const c = LICENCE_COURSE[s.licence + 1]!;
    if (team.finances.cash < c.cost) return { ok: false, reason: 'cash' };
    addExpense(team, 'staffCourses', c.cost);
    s.courseDaysLeft = c.days;
    this.addNews('licenceStart', { name: `${s.firstName} ${s.lastName}`, licence: LICENCE_NAMES[s.licence + 1] ?? '', days: c.days });
    return { ok: true };
  }

  upgradeFacility(): ActionResult {
    const team = this.myTeam;
    const t = team.training ?? { ...DEFAULT_TRAINING };
    if (t.facilityLevel >= 10) return { ok: false, reason: 'max' };
    const cost = facilityCost(t.facilityLevel);
    if (team.finances.cash < cost) return { ok: false, reason: 'cash' };
    addExpense(team, 'facility', cost);
    team.training = { ...t, facilityLevel: t.facilityLevel + 1 };
    return { ok: true };
  }

  // ---------- staff academy ----------

  /** My trainees (used by the game day). */
  myTrainees(): StaffMember[] {
    const lg = this.myLeague;
    return (this.myTeam.staffTrainees ?? []).map((id) => lg.staff?.[id]).filter((s): s is StaffMember => !!s);
  }
  leagueOf(): League {
    return this.myLeague;
  }
  teamOf(): Team {
    return this.myTeam;
  }

  /** Young people who want to learn at the club this season (fixed per season and club). */
  private traineeCandidates(): StaffMember[] {
    const lg = this.myLeague;
    const key = `trainee:${lg.season}:${this.m.teamId}`;
    let h = 2166136261;
    for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
    const rng = Rng.fromSeed(h >>> 0);
    const counter = { nextId: 0 };
    return [0, 1, 2, 3, 4].map((i) => {
      const role = rng.pick(STAFF_ROLES);
      const s = generateTrainee(counter, rng, role);
      const id = `t${lg.season}-${this.m.teamId}-${i}`;
      return lg.staff?.[id] ?? { ...s, id };
    });
  }

  /** The academy head judges a trainee's ceiling: the better he is, the narrower the range. */
  private traineePot(s: StaffMember): [number, number] {
    const judge = staffSkill(this.myLeague, this.myTeam, 'academyHead');
    const err = Math.max(2, Math.round((100 - judge) / 5));
    let h = 0;
    for (let i = 0; i < s.id.length; i++) h = (h * 31 + s.id.charCodeAt(i)) >>> 0;
    const shift = ((h % 1000) / 1000 - 0.5) * err;
    const mid = s.potential + shift;
    return [Math.max(s.skill, Math.round(mid - err)), Math.min(99, Math.round(mid + err))];
  }

  private traineeDto(s: StaffMember): TraineeDto {
    const lg = this.myLeague;
    const holder = this.myStaff().find((x) => x.role === s.role) ?? null;
    const [potLo, potHi] = this.traineePot(s);
    const bar = holder ? holder.skill : 45;
    return {
      id: s.id,
      name: `${s.firstName} ${s.lastName}`,
      age: Math.floor(s.age),
      role: s.role,
      skill: s.skill,
      potLo,
      potHi,
      salary: s.salary,
      contractYears: s.contractYears,
      xp: Math.round(s.xp ?? 0),
      xpNeed: XP_PER_POINT,
      mentor: holder ? `${holder.firstName} ${holder.lastName}` : null,
      mentorSkill: staffSkill(lg, this.myTeam, s.role),
      holderSkill: holder ? holder.skill : null,
      ready: s.skill >= bar ? 'ready' : s.skill >= bar - 8 ? 'soon' : 'learning',
      promoteSalary: staffFairSalary(s.skill, s.reputation),
      replaceCost: holder ? Math.round(holder.salary * 0.5) : 0,
    };
  }

  staffAcademy(): StaffAcademyDto {
    const mine = this.myTrainees();
    const head = staffMember(this.myLeague, this.myTeam, 'academyHead') ?? null;
    return {
      slots: TRAINEE_SLOTS,
      trainees: mine.map((s) => this.traineeDto(s)),
      candidates: this.traineeCandidates().filter((s) => !s.teamId).map((s) => this.traineeDto(s)),
      judge: head ? `${head.firstName} ${head.lastName}` : null,
      salary: TRAINEE_SALARY,
    };
  }

  hireTrainee(staffId: string): ActionResult {
    const lg = this.myLeague;
    const team = this.myTeam;
    const s = this.traineeCandidates().find((x) => x.id === staffId);
    if (!s || s.teamId) return { ok: false, reason: 'gone' };
    if ((team.staffTrainees ?? []).length >= TRAINEE_SLOTS) return { ok: false, reason: 'traineeSlots' };
    lg.staff ??= {};
    lg.staff[s.id] = s;
    s.teamId = team.id;
    s.contractYears = 3;
    team.staffTrainees = [...(team.staffTrainees ?? []), s.id];
    this.addNews('traineeHired', { name: `${s.firstName} ${s.lastName}`, role: s.role });
    return { ok: true };
  }

  /** Trainee takes the main job in his role; whoever held it leaves with half a season's pay. */
  promoteTrainee(staffId: string): ActionResult {
    const lg = this.myLeague;
    const team = this.myTeam;
    const s = lg.staff?.[staffId];
    if (!s || s.teamId !== team.id || !(team.staffTrainees ?? []).includes(s.id)) return { ok: false, reason: 'gone' };
    const old = this.myStaff().find((x) => x.role === s.role);
    if (old && team.finances.cash < Math.round(old.salary * 0.5)) return { ok: false, reason: 'cash' };
    if (old) this.fireStaff(old.id);
    team.staffTrainees = (team.staffTrainees ?? []).filter((id) => id !== s.id);
    s.trainee = false;
    s.salary = Math.max(s.salary, staffFairSalary(s.skill, s.reputation));
    s.contractYears = Math.max(2, s.contractYears);
    s.xp = 0;
    s.licence ??= licenceOf(s);
    if (s.role === 'headCoach') s.specialty ??= specialtyOf(s);
    team.staff = [...(team.staff ?? []), s.id];
    this.addNews('traineePromoted', { name: `${s.firstName} ${s.lastName}`, role: s.role });
    return { ok: true };
  }

  releaseTrainee(staffId: string): ActionResult {
    const lg = this.myLeague;
    const team = this.myTeam;
    const s = lg.staff?.[staffId];
    if (!s || s.teamId !== team.id || !(team.staffTrainees ?? []).includes(s.id)) return { ok: false, reason: 'gone' };
    team.staffTrainees = (team.staffTrainees ?? []).filter((id) => id !== s.id);
    s.teamId = null;
    return { ok: true };
  }

  // ---------- staff market ----------

  /** My staff and trainees (both can be sold). */
  private myStaffAll(): StaffMember[] {
    return [...this.myStaff(), ...this.myTrainees()];
  }

  /** Game day: old bids expire; computer clubs may bid for listed staff (fixed by day and person). */
  staffMarketDay(day: number): NewsItem[] {
    const lg = this.myLeague;
    const news: NewsItem[] = [];
    const mine = new Set(this.myStaffAll().map((x) => x.id));
    this.m.staffBids = (this.m.staffBids ?? []).filter((b) => {
      const st = lg.staff?.[b.staffId];
      return b.expiresDay >= day && mine.has(b.staffId) && !!st && (b.kind === 'loan' ? !!st.loanListed : !!st.listedFee);
    });
    const buyers = lg.teams.filter((t) => t.controller === 'ai');
    if (!buyers.length) return news;
    for (const st of this.myStaffAll()) {
      if (!st.loanListed || this.m.staffBids.some((b) => b.staffId === st.id)) continue;
      if (hash01('staffLoanReq', day, st.id) >= 0.3) continue;
      // Only a club with nobody in that job asks.
      const free = buyers.filter((t) => !(t.staff ?? []).some((id) => lg.staff?.[id]?.role === st.role && lg.staff?.[id]?.teamId === t.id));
      if (!free.length) continue;
      const buyer = free.reduce((b, t) => (hash01('staffBorrower', day, st.id, t.id) > hash01('staffBorrower', day, st.id, b.id) ? t : b));
      const fee = staffLoanFee(st);
      this.m.staffBids.push({ id: `sl${day}-${st.id}`, staffId: st.id, buyerId: buyer.id, fee, expiresDay: day + 3, kind: 'loan' });
      news.push(this.addNews('staffLoanRequest', { name: `${st.firstName} ${st.lastName}`, team: teamName(buyer), fee }));
    }
    for (const st of this.myStaffAll()) {
      if (!st.listedFee || this.m.staffBids.some((b) => b.staffId === st.id)) continue;
      const value = staffValue(st);
      const ratio = st.listedFee / value;
      const chance = ratio <= 1 ? 0.35 : ratio <= 1.3 ? 0.05 + (0.3 * (1.3 - ratio)) / 0.3 : ratio <= 1.6 ? 0.05 : 0;
      if (hash01('staffBid', day, st.id) >= chance) continue;
      const buyer = buyers.reduce((b, t) => (hash01('staffBuyer', day, st.id, t.id) > hash01('staffBuyer', day, st.id, b.id) ? t : b));
      const fee = Math.round(Math.min(st.listedFee, value * (0.85 + 0.3 * hash01('staffFee', day, st.id))) / 1000) * 1000;
      const bid: StaffBid = { id: `sb${day}-${st.id}`, staffId: st.id, buyerId: buyer.id, fee, expiresDay: day + 3 };
      this.m.staffBids.push(bid);
      news.push(this.addNews('staffBid', { name: `${st.firstName} ${st.lastName}`, team: teamName(buyer), fee }));
    }
    return news;
  }

  /** Selling one of my staff: his value, my asking fee and the bids. */
  staffDeal(staffId: string): StaffDealDto | null {
    const lg = this.myLeague;
    const s = lg.staff?.[staffId];
    if (!s || s.teamId !== this.m.teamId) return null;
    return {
      id: s.id,
      name: `${s.firstName} ${s.lastName}`,
      role: s.role,
      age: Math.floor(s.age),
      skill: s.skill,
      trainee: !!s.trainee,
      value: staffValue(s),
      listedFee: s.listedFee ?? null,
      loanListed: !!s.loanListed,
      loanFee: staffLoanFee(s),
      onLoanFrom: s.loan ? teamName(this.g.findTeam(s.loan.fromTeamId) ?? this.myTeam) : null,
      bids: (this.m.staffBids ?? [])
        .filter((b) => b.staffId === s.id)
        .map((b) => {
          const t = this.g.findTeam(b.buyerId);
          return { id: b.id, team: t ? teamName(t) : '?', fee: b.fee, expiresInDays: Math.max(0, b.expiresDay - this.g.save.day), loan: b.kind === 'loan' };
        }),
    };
  }

  /** Offer a staff member to other clubs for a fee (0 takes him off the market). */
  setStaffListed(staffId: string, fee: number): ActionResult {
    const s = this.myLeague.staff?.[staffId];
    if (!s || s.teamId !== this.m.teamId) return { ok: false, reason: 'gone' };
    if (s.loan) return { ok: false, reason: 'staffOnLoan' };
    if (!(fee > 0)) {
      delete s.listedFee;
      this.m.staffBids = (this.m.staffBids ?? []).filter((b) => b.staffId !== s.id);
    } else s.listedFee = Math.round(fee / 1000) * 1000;
    return { ok: true };
  }

  respondStaffBid(bidId: string, accept: boolean): ActionResult {
    const lg = this.myLeague;
    const bid = (this.m.staffBids ?? []).find((b) => b.id === bidId);
    this.m.staffBids = (this.m.staffBids ?? []).filter((b) => b.id !== bidId);
    if (!bid) return { ok: false, reason: 'gone' };
    if (!accept) return { ok: true };
    const s = lg.staff?.[bid.staffId];
    const buyer = lg.teams.find((t) => t.id === bid.buyerId);
    if (!s || s.teamId !== this.m.teamId || !buyer) return { ok: false, reason: 'gone' };
    if (bid.kind === 'loan') {
      if ((buyer.staff ?? []).some((id) => lg.staff?.[id]?.role === s.role && lg.staff?.[id]?.teamId === buyer.id)) return { ok: false, reason: 'gone' };
      this.lendStaff(s, buyer, lg, bid.fee);
      this.m.staffBids = this.m.staffBids.filter((b) => b.staffId !== s.id);
      return { ok: true };
    }
    this.detachStaff(s);
    // A computer club puts him straight into the job; whoever held it leaves.
    for (const id of buyer.staff ?? []) {
      const o = lg.staff?.[id];
      if (o && o.role === s.role) o.teamId = null;
    }
    buyer.staff = [...(buyer.staff ?? []).filter((id) => lg.staff?.[id]?.teamId === buyer.id), s.id];
    s.teamId = buyer.id;
    s.trainee = false;
    s.contractYears = Math.max(2, s.contractYears);
    addRevenue(this.myTeam, 'staffSales', bid.fee);
    addExpense(buyer, 'staffSigning', bid.fee);
    this.m.staffBids = this.m.staffBids.filter((b) => b.staffId !== s.id);
    this.addNews('staffSold', { name: `${s.firstName} ${s.lastName}`, team: teamName(buyer), fee: bid.fee });
    return { ok: true };
  }

  /** Lend my staff member to another club until the season ends. */
  private lendStaff(s: StaffMember, to: Team, toLg: League, fee: number): void {
    this.detachStaff(s);
    delete s.loanListed;
    s.loan = { fromTeamId: this.m.teamId, day: this.g.save.day, fee, skillStart: s.skill };
    this.g.moveStaffRecord(s, toLg);
    s.teamId = to.id;
    to.staff = [...(to.staff ?? []).filter((id) => toLg.staff?.[id]?.teamId === to.id), s.id];
    addRevenue(this.myTeam, 'staffLoans', fee);
    addExpense(to, 'staffLoans', fee);
    this.addNews('staffLent', { name: `${s.firstName} ${s.lastName}`, team: teamName(to), fee });
  }

  /** Offer a staff member (or trainee) to other clubs for a loan until the season ends. */
  setStaffLoanListed(staffId: string, on: boolean): ActionResult {
    const s = this.myLeague.staff?.[staffId];
    if (!s || s.teamId !== this.m.teamId) return { ok: false, reason: 'gone' };
    if (s.loan) return { ok: false, reason: 'staffOnLoan' };
    if (on) s.loanListed = true;
    else {
      delete s.loanListed;
      this.m.staffBids = (this.m.staffBids ?? []).filter((b) => !(b.staffId === s.id && b.kind === 'loan'));
    }
    return { ok: true };
  }

  /** My staff working at other clubs on loan. */
  staffLoansOut(): StaffLoanOutDto[] {
    const out: StaffLoanOutDto[] = [];
    for (const { st } of this.g.allStaff()) {
      if (st.loan?.fromTeamId !== this.m.teamId) continue;
      const to = st.teamId ? this.g.findTeam(st.teamId) : undefined;
      const days = this.g.save.day - st.loan.day;
      out.push({
        id: st.id,
        name: `${st.firstName} ${st.lastName}`,
        role: st.role,
        trainee: !!st.trainee,
        team: to ? teamName(to) : '?',
        skillStart: st.loan.skillStart,
        skill: st.skill,
        days,
        canRecall: days >= STAFF_RECALL_DAYS,
        recallInDays: Math.max(0, STAFF_RECALL_DAYS - days),
        recallCost: Math.round(st.loan.fee / 2 / 1000) * 1000,
      });
    }
    return out;
  }

  /** Bring a loaned staff member home early (after 5 game days, paying back half the fee). */
  recallStaff(staffId: string): ActionResult {
    const found = this.g.allStaff().find((x) => x.st.id === staffId);
    const st = found?.st;
    if (!st || st.loan?.fromTeamId !== this.m.teamId) return { ok: false, reason: 'gone' };
    if (this.g.save.day - st.loan.day < STAFF_RECALL_DAYS) return { ok: false, reason: 'tooEarly' };
    const back = Math.round(st.loan.fee / 2 / 1000) * 1000;
    if (this.myTeam.finances.cash < back) return { ok: false, reason: 'cash' };
    const borrower = st.teamId ? this.g.findTeam(st.teamId) : undefined;
    addExpense(this.myTeam, 'staffLoans', back);
    if (borrower) addRevenue(borrower, 'staffLoans', back);
    const bm = borrower ? this.g.save.managers[borrower.id] : undefined;
    const name = `${st.firstName} ${st.lastName}`;
    this.g.returnStaffLoan(st);
    if (bm) new ClubSession(this.g, bm).addNews('staffRecalled', { name });
    return { ok: true };
  }

  /** Borrow a staff member another person offers for a loan (the job must be empty). */
  borrowStaff(staffId: string): ActionResult {
    const row = this.staffExchange().find((r) => r.id === staffId && r.loanFee !== null);
    if (!row) return { ok: false, reason: 'gone' };
    const found = this.g.allStaff().find((x) => x.st.id === staffId);
    const seller = found?.st.teamId ? this.g.save.managers[found.st.teamId] : undefined;
    if (!found || !seller) return { ok: false, reason: 'gone' };
    if (this.myStaff().some((x) => x.role === found.st.role)) return { ok: false, reason: 'roleTaken' };
    if (this.myTeam.finances.cash < row.loanFee!) return { ok: false, reason: 'cash' };
    const sellerSession = new ClubSession(this.g, seller);
    seller.staffBids = (seller.staffBids ?? []).filter((b) => b.staffId !== staffId);
    sellerSession.lendStaff(found.st, this.myTeam, this.myLeague, row.loanFee!);
    return { ok: true };
  }

  /** Take a staff member out of my club (sale or loan); keeps him in the league's staff map. */
  private detachStaff(s: StaffMember): void {
    const team = this.myTeam;
    team.staff = (team.staff ?? []).filter((id) => id !== s.id);
    team.staffTrainees = (team.staffTrainees ?? []).filter((id) => id !== s.id);
    delete s.listedFee;
  }

  /** Staff other people offer for sale (all divisions). */
  staffExchange(): StaffExchangeRow[] {
    const rows: StaffExchangeRow[] = [];
    for (const m of Object.values(this.g.save.managers)) {
      if (m.teamId === this.m.teamId) continue;
      const lg = leagueOfTeam(this.world, m.teamId);
      const team = this.g.findTeam(m.teamId);
      if (!lg || !team) continue;
      for (const id of [...(team.staff ?? []), ...(team.staffTrainees ?? [])]) {
        const s = lg.staff?.[id];
        if (!s || (!s.listedFee && !s.loanListed) || s.teamId !== team.id || s.loan) continue;
        const holder = this.myStaff().find((x) => x.role === s.role) ?? null;
        rows.push({
          id: s.id,
          name: `${s.firstName} ${s.lastName}`,
          role: s.role,
          age: Math.floor(s.age),
          skill: s.skill,
          trainee: !!s.trainee,
          salary: s.salary,
          contractYears: s.contractYears,
          fee: s.listedFee ?? null,
          loanFee: s.loanListed ? staffLoanFee(s) : null,
          team: teamName(team),
          holderSkill: s.trainee ? null : holder ? holder.skill : null,
          replaceCost: !s.trainee && holder ? Math.round(holder.salary * 0.5) : 0,
        });
      }
    }
    return rows.sort((a, b) => b.skill - a.skill);
  }

  /** Buy a staff member another person listed, at the asking fee (the price is his owner's choice). */
  buyStaff(staffId: string): ActionResult {
    const row = this.staffExchange().find((r) => r.id === staffId);
    if (!row || row.fee === null) return { ok: false, reason: 'gone' };
    let seller: ManagerState | undefined;
    let fromLg: League | undefined;
    for (const m of Object.values(this.g.save.managers)) {
      const lg = leagueOfTeam(this.world, m.teamId);
      if (lg?.staff?.[staffId]?.teamId === m.teamId) {
        seller = m;
        fromLg = lg;
      }
    }
    const s = fromLg?.staff?.[staffId];
    if (!seller || !fromLg || !s) return { ok: false, reason: 'gone' };
    const team = this.myTeam;
    if (s.trainee && (team.staffTrainees ?? []).length >= TRAINEE_SLOTS) return { ok: false, reason: 'traineeSlots' };
    const fee = row.fee;
    if (team.finances.cash < fee + row.replaceCost) return { ok: false, reason: 'cash' };
    const sellerSession = new ClubSession(this.g, seller);
    sellerSession.detachStaff(s);
    seller.staffBids = (seller.staffBids ?? []).filter((b) => b.staffId !== s.id);
    addRevenue(sellerSession.myTeam, 'staffSales', fee);
    sellerSession.addNews('staffSold', { name: row.name, team: teamName(team), fee });
    const lg = this.myLeague;
    delete fromLg.staff![s.id];
    lg.staff ??= {};
    lg.staff[s.id] = s;
    addExpense(team, 'staffSigning', fee);
    s.contractYears = Math.max(1, s.contractYears);
    if (s.trainee) {
      s.teamId = team.id;
      team.staffTrainees = [...(team.staffTrainees ?? []), s.id];
    } else {
      const old = this.myStaff().find((x) => x.role === s.role);
      if (old) this.fireStaff(old.id);
      s.teamId = team.id;
      team.staff = [...(team.staff ?? []), s.id];
    }
    this.addNews('staffBought', { name: row.name, team: row.team, fee });
    return { ok: true };
  }

  /** My club's staff (used by the game day for experience and courses). */
  myStaffMembers(): StaffMember[] {
    return this.myStaff();
  }

  private myStaff(): StaffMember[] {
    const lg = this.myLeague;
    return (this.myTeam.staff ?? []).map((id) => lg.staff?.[id]).filter((s): s is StaffMember => !!s);
  }

  /**
   * Candidates for a role (a fresh list each season, per club). Worked out from
   * a fixed seed so that looking does not change the world (the server replays
   * only actions, never queries).
   */
  private staffCandidates(role: StaffRole): StaffMember[] {
    const lg = this.myLeague;
    // Lower divisions attract weaker staff; better ones cost more.
    const tier = this.divRef(lg).tier;
    const maxTier = Math.max(...this.world.divisions.map((d) => d.tier));
    const base = 0.3 + ((maxTier - tier) / Math.max(1, maxTier)) * 0.35;
    const key = `${lg.season}:${this.m.teamId}:${role}`;
    let h = 2166136261;
    for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
    const rng = Rng.fromSeed(h >>> 0);
    const counter = { nextId: 0 };
    return [0, 1, 2, 3].map((i) => {
      const s = generateStaff(counter, rng, role, Math.min(0.95, base + i * 0.08));
      const id = `c${lg.season}-${this.m.teamId}-${role}-${i}`;
      return lg.staff?.[id] ?? { ...s, id };
    });
  }

  staffMarket(role: string): StaffMarketDto | null {
    if (!STAFF_ROLES.includes(role as StaffRole)) return null;
    const current = this.myStaff().find((s) => s.role === role) ?? null;
    return {
      role,
      candidates: this.staffCandidates(role as StaffRole).filter((s) => !s.teamId).map((s) => staffDto(s)),
      current: current ? staffDto(current, this.myLeague.season) : null,
    };
  }

  hireStaff(staffId: string): ActionResult {
    const lg = this.myLeague;
    const role = STAFF_ROLES.find((r) => staffId.endsWith(`-${r}-${staffId.slice(-1)}`));
    const s = role ? this.staffCandidates(role).find((x) => x.id === staffId) : undefined;
    if (!s || s.teamId) return { ok: false, reason: 'gone' };
    const team = this.myTeam;
    const signing = Math.round(s.salary * 0.25);
    // One person per role: the old one leaves with half a season's pay.
    const old = this.myStaff().find((x) => x.role === s.role);
    const oldCost = old ? Math.round(old.salary * 0.5) : 0;
    if (team.finances.cash < signing + oldCost) return { ok: false, reason: 'cash' };
    if (old) this.fireStaff(old.id);
    addExpense(team, 'staffSigning', signing);
    lg.staff ??= {};
    lg.staff[s.id] = s;
    s.teamId = team.id;
    s.contractYears = 2;
    s.licence ??= licenceOf(s);
    if (s.role === 'headCoach') s.specialty ??= specialtyOf(s);
    team.staff = [...(team.staff ?? []), s.id];
    this.addNews('staffHired', { name: `${s.firstName} ${s.lastName}`, role: s.role });
    return { ok: true };
  }

  /** My staff in the last season of their deal (they leave in the off-season). */
  private endingStaff(): StaffMember[] {
    return this.myStaff().filter((s) => s.contractYears <= 1);
  }

  /** What a staff member wants to stay. */
  staffExtension(staffId: string): StaffExtensionDto | null {
    const s = this.myLeague.staff?.[staffId];
    if (!s || s.teamId !== this.m.teamId) return null;
    return {
      id: s.id,
      name: `${s.firstName} ${s.lastName}`,
      role: s.role,
      age: Math.floor(s.age),
      skill: s.skill,
      currentSalary: s.salary,
      yearsLeft: s.contractYears,
      salaryDemand: staffSalaryDemand(s),
      preferredYears: staffPreferredYears(s),
    };
  }

  /** New contract for a staff member (replaces the years left). */
  extendStaff(staffId: string, salary: number, years: number): ActionResult {
    const s = this.myLeague.staff?.[staffId];
    if (!s || s.teamId !== this.m.teamId) return { ok: false, reason: 'gone' };
    if (s.loan) return { ok: false, reason: 'staffOnLoan' };
    const y = Math.max(1, Math.min(4, Math.round(years)));
    if (!(salary > 0)) return { ok: false, reason: 'staffRefused' };
    if (!staffAcceptsExtension(s, salary, y)) return { ok: false, reason: 'staffRefused' };
    s.salary = Math.round(salary / 1000) * 1000;
    s.contractYears = y;
    this.addNews('staffExtended', { name: `${s.firstName} ${s.lastName}`, years: y });
    return { ok: true };
  }

  fireStaff(staffId: string): ActionResult {
    const lg = this.myLeague;
    const s = lg.staff?.[staffId];
    const team = this.myTeam;
    if (!s || s.teamId !== team.id) return { ok: false, reason: 'gone' };
    if (s.loan) {
      // A borrowed person is sent back to his club, free of charge.
      this.g.returnStaffLoan(s);
      return { ok: true };
    }
    addExpense(team, 'staffReleases', Math.round(s.salary * 0.5));
    s.teamId = null;
    team.staff = (team.staff ?? []).filter((id) => id !== s.id);
    return { ok: true };
  }

  // ---------- loans ----------

  loans(): LoanDto[] {
    return (this.g.save.loans ?? [])
      .filter((l) => l.fromTeamId === this.m.teamId || l.toTeamId === this.m.teamId)
      .flatMap((l) => {
        const d = this.loanDto(l);
        return d ? [d] : [];
      });
  }

  private loanDto(l: Loan): LoanDto | null {
    const p = this.g.findPlayer(l.playerId)?.p;
    const a = this.g.findTeam(l.fromTeamId);
    const b = this.g.findTeam(l.toTeamId);
    if (!p || !a || !b) return null;
    const games = l.games ?? [];
    const played = games.filter((g) => !g.dnp);
    return {
      playerId: p.id,
      name: fullName(p),
      from: this.teamRef(a),
      to: this.teamRef(b),
      fee: l.fee,
      untilSeason: l.untilSeason,
      out: l.fromTeamId === this.m.teamId,
      position: p.position,
      age: Math.floor(p.age),
      ovr: Math.round(p.ovr),
      ovrStart: l.startOvr ?? Math.round(p.ovr),
      teamGames: games.length,
      gp: played.length,
      mpg: round1(loanMinutesPerGame(l)),
      eff: played.length ? round1(played.reduce((x, g) => x + g.eff, 0) / played.length) : 0,
      minMinutes: l.minMinutes ?? 0,
      clause: loanClause(l),
    };
  }

  /** Players I offer for a loan. */
  loanListings(): LoanListingDto[] {
    return (this.m.loanListed ?? []).map((x) => ({ ...x }));
  }

  /** Offer a player to other clubs for a loan (minMinutes: what they must promise), or stop (null). */
  setLoanListed(playerId: string, minMinutes: number | null): ActionResult {
    const p = this.myLeague.players[playerId];
    if (!p || p.teamId !== this.m.teamId) return { ok: false, reason: 'gone' };
    if (this.g.loanOf(p.id)) return { ok: false, reason: 'onLoan' };
    const rest = (this.m.loanListed ?? []).filter((x) => x.playerId !== playerId);
    if (minMinutes === null) {
      this.m.loanListed = rest;
      this.m.incoming = this.m.incoming.filter((o) => !(o.playerId === playerId && o.kind === 'loan'));
      return { ok: true };
    }
    if (!(LOAN_MINUTES as readonly number[]).includes(minMinutes)) return { ok: false, reason: 'invalid' };
    if (p.status !== 'roster') return { ok: false, reason: 'notForSale' };
    this.m.loanListed = [...rest, { playerId, minMinutes }];
    // Requests made for other terms no longer stand.
    this.m.incoming = this.m.incoming.filter((o) => !(o.playerId === playerId && o.kind === 'loan' && o.minMinutes !== minMinutes));
    return { ok: true };
  }

  /** Take my loaned-out player back early. */
  recallLoan(playerId: string): ActionResult {
    const l = this.g.loanOf(playerId);
    if (!l || l.fromTeamId !== this.m.teamId) return { ok: false, reason: 'gone' };
    const p = this.g.findPlayer(playerId)?.p;
    const borrower = this.g.findTeam(l.toTeamId);
    const res = this.g.recallLoan(l);
    if (!res.ok) return { ok: false, reason: res.reason ?? 'invalid' };
    if (p && borrower) {
      this.addNews('loanBack', { player: fullName(p), playerId, team: teamName(borrower), fee: res.cost ?? 0 });
      const bm = this.g.save.managers[borrower.id];
      if (bm) new ClubSession(this.g, bm).addNews('loanRecalled', { player: fullName(p), playerId, team: teamName(this.myTeam), fee: res.cost ?? 0 });
    }
    return { ok: true };
  }

  /** The loan page: games, minutes, growth, coach and scout reports, and the recall terms. */
  loanReport(playerId: string): LoanReportDto | null {
    const l = this.g.loanOf(playerId);
    if (!l || (l.fromTeamId !== this.m.teamId && l.toTeamId !== this.m.teamId)) return null;
    const dto = this.loanDto(l);
    const found = this.g.findPlayer(playerId);
    const borrowerLg = leagueOfTeam(this.world, l.toTeamId);
    if (!dto || !found || !borrowerLg) return null;
    const { p } = found;
    const row = this.row(p);
    const games = l.games ?? [];
    const played = games.filter((g) => !g.dnp);
    const per = (k: 'pts' | 'reb' | 'ast' | 'eff') => (played.length ? round1(played.reduce((x, g) => x + g[k], 0) / played.length) : 0);
    const out = l.fromTeamId === this.m.teamId;
    const skillsNow = skillGroups(p);
    const skillsStart = l.startSkills ?? skillsNow;
    // The head coach's notes, in plain words.
    const notes: LoanReportDto['coach']['notes'] = [];
    const delta = dto.ovr - dto.ovrStart;
    if (games.length === 0) notes.push({ key: 'noGames', tone: 'info' });
    else {
      const mpg = dto.mpg;
      notes.push(mpg >= 25 ? { key: 'playsLots', tone: 'good' } : mpg >= 15 ? { key: 'playsSome', tone: 'good' } : mpg >= 5 ? { key: 'playsLittle', tone: 'bad' } : { key: 'notPlaying', tone: 'bad' });
    }
    if (dto.clause === 'broken') notes.push({ key: 'clauseBroken', tone: 'bad', params: { min: dto.minMinutes } });
    else if (dto.clause === 'low') notes.push({ key: 'clauseLow', tone: 'bad', params: { min: dto.minMinutes } });
    if (delta > 0) notes.push({ key: 'improving', tone: 'good', params: { n: delta } });
    else if (delta < 0) notes.push({ key: 'declining', tone: 'bad', params: { n: -delta } });
    else if (games.length >= 3) notes.push({ key: 'steady', tone: 'info' });
    const form = this.formOf(p);
    if (form === 'up') notes.push({ key: 'formUp', tone: 'good' });
    else if (form === 'down') notes.push({ key: 'formDown', tone: 'bad' });
    const best = (Object.keys(skillsNow) as (keyof RosterSkills)[]).map((k) => [k, skillsNow[k] - skillsStart[k]] as const).sort((a, b) => b[1] - a[1])[0];
    if (best && best[1] >= 1) notes.push({ key: 'grewSkill', tone: 'good', params: { skill: best[0], n: best[1] } });
    if (p.injuryGames > 0) notes.push({ key: 'injured', tone: 'bad', params: { n: p.injuryGames } });
    const verdict: LoanReportDto['coach']['verdict'] =
      dto.clause === 'broken' || (games.length >= 3 && dto.mpg < 8 && delta <= 0) ? 'recall' : games.length >= 3 && dto.mpg >= 15 && delta >= 0 ? 'keep' : 'watch';
    const coach = staffMember(this.myLeague, this.myTeam, 'headCoach');
    const scout = staffMember(this.myLeague, this.myTeam, 'scout');
    return {
      loan: dto,
      potLo: row.potLo,
      potHi: row.potHi,
      injuryGames: p.injuryGames,
      division: this.divRef(borrowerLg),
      daysOn: Math.max(0, this.g.save.day - (l.startDay ?? this.g.save.day)),
      avg: { pts: per('pts'), reb: per('reb'), ast: per('ast'), eff: per('eff') },
      games: [...games]
        .reverse()
        .slice(0, 12)
        .flatMap((g) => {
          const opp = this.g.findTeam(g.oppId);
          return opp ? [{ ...g, opp: this.teamRef(opp), score: [...g.score] as [number, number], won: g.score[0] > g.score[1] }] : [];
        }),
      ovrTrend: [...(l.ovrLog ?? [])],
      skillsStart: { ...skillsStart },
      skillsNow,
      report: this.reportOf(p),
      coach: { name: coach ? `${coach.firstName} ${coach.lastName}` : null, notes, verdict },
      scout: { name: scout ? `${scout.firstName} ${scout.lastName}` : null, skill: this.scoutSkill() },
      recall: out ? loanRecallTerms(l, this.g.save.day) : null,
    };
  }

  // ---------- contracts ending ----------

  /** Own players (first team, second team, on loan elsewhere) whose contract ends after this season. */
  private endingContracts(years = 1): Player[] {
    const lg = this.myLeague;
    const own = rosterOf(lg, this.m.teamId);
    for (const l of this.g.save.loans ?? []) {
      if (l.fromTeamId !== this.m.teamId) continue;
      const p = this.g.findPlayer(l.playerId)?.p;
      if (p && !own.includes(p)) own.push(p);
    }
    return own.filter((p) => this.g.loanOf(p.id)?.toTeamId !== this.m.teamId && (years === 1 ? (p.contract?.yearsLeft ?? 0) <= 1 : (p.contract?.yearsLeft ?? 0) === years));
  }

  /** The person already decided: listed for sale or letting him go. */
  private decidedContract(p: Player): boolean {
    return this.m.listed.includes(p.id) || (this.m.letGo ?? []).includes(p.id);
  }

  /** Team > Contracts: every ending contract with a full report and the staff's advice. */
  contracts(): ContractsDto {
    const lg = this.myLeague;
    const team = this.myTeam;
    const coach = staffMember(lg, team, 'headCoach');
    const scout = staffMember(lg, team, 'scout');
    const first = rosterOf(lg, team.id).filter((p) => !isSentDown(team, p));
    const byOvr = [...first].sort((a, b) => b.ovr - a.ovr);
    const games = teamGamesPlayed(lg, team.id);
    // Efficiency per game of players with a few games, best first.
    const effs = first.filter((p) => p.stats.gp >= 3).map((p) => efficiency(p.stats) / p.stats.gp).sort((a, b) => b - a);
    const ending = this.endingContracts();
    const endingIds = new Set(ending.map((p) => p.id));
    // AI clubs of this division that could buy (cash, wages, room, and he makes them better).
    const buyers = lg.teams.filter((t) => t.controller === 'ai' && t.id !== team.id).map((t) => ({ t, roster: rosterOf(lg, t.id), room: wageRoom(lg, t) }));
    const room = wageBudget(team) - payroll(lg, team.id);
    const out: ContractPlayerDto[] = ending.map((p) => {
      const gp = p.stats.gp;
      const per = (v: number) => (gp ? round1(v / gp) : 0);
      const onLoan = !!this.g.loanOf(p.id);
      const spot = team.rotation.filter((id) => first.some((x) => x.id === id)).indexOf(p.id);
      const rank = byOvr.indexOf(p);
      const role: ContractPlayerDto['role'] =
        onLoan || isSentDown(team, p) || spot < 0 ? 'out' : rank >= 0 && rank <= 1 && spot < 5 ? 'star' : spot < 5 ? 'starter' : spot < 8 ? 'rotation' : spot < 12 ? 'bench' : 'out';
      const report = this.reportOf(p);
      const form = this.formOf(p);
      const demand = salaryDemand(p);
      const quote = p.status === 'roster' && !onLoan ? extensionQuote(lg, team.id, p.id) : null;
      const rise = demand - (p.contract?.salary ?? 0);
      const affordable = rise <= 0 || rise <= room;
      const mv = p.marketValue;
      const canBuy = buyers.filter(({ t, roster, room: r }) => t.finances.cash >= mv * 1.1 && r >= demand && roster.length < RULES.rosterMax && dealGain(lg, t, [p], [], roster) > 0.25).length;
      const sale = { lo: Math.round((mv * 0.85) / 5000) * 5000, hi: Math.round((mv * 1.1) / 5000) * 5000, buyers: canBuy };
      const traitOf = (k: string) => report.traits.find((x) => x.key === k);

      // ----- head coach: how he plays and whether the team needs him -----
      const cn: ContractNote[] = [];
      let cs = { star: 3, starter: 2, rotation: 1, bench: 0, out: -1 }[role];
      cn.push({ key: `role.${role}`, tone: role === 'star' || role === 'starter' ? 'good' : role === 'out' ? 'bad' : 'info' });
      if (gp >= 3) {
        const e = efficiency(p.stats) / gp;
        const pos = effs.findIndex((x) => x <= e);
        if (pos >= 0 && pos < 3) {
          cn.push({ key: 'topEff', tone: 'good', params: { n: pos + 1 } });
          cs += 0.5;
        } else if (pos >= Math.ceil(effs.length * 0.66)) {
          cn.push({ key: 'lowEff', tone: 'bad' });
          cs -= 0.5;
        }
      } else if (!onLoan) cn.push({ key: 'fewGames', tone: 'info' });
      if (form === 'up') cn.push({ key: 'formUp', tone: 'good' });
      else if (form === 'down') cn.push({ key: 'formDown', tone: 'bad' });
      if (report.outlook === 'grow') {
        cn.push({ key: 'grows', tone: 'good' });
        cs += 1;
      } else if (report.outlook === 'decline') {
        cn.push({ key: 'declines', tone: 'bad' });
        cs -= 0.5;
      } else if (report.outlook === 'declineFast') {
        cn.push({ key: 'declinesFast', tone: 'bad' });
        cs -= 1.5;
      }
      // Who would play his position if he left.
      const cover = first.filter((x) => x.id !== p.id && x.position === p.position && !endingIds.has(x.id) && x.ovr >= p.ovr - 2);
      if (role !== 'out' && role !== 'bench') {
        if (cover.length === 0) {
          cn.push({ key: 'noCover', tone: 'bad', params: { pos: p.position } });
          cs += 1;
        } else {
          cn.push({ key: 'cover', tone: 'info', params: { name: fullName(cover[0]!) } });
          cs -= 0.5;
        }
      }
      // Character counts in the advice; the scout's report below already names it.
      if (traitOf('leadership')?.level === 'high') {
        cs += 0.5;
      }
      if (traitOf('workEthic')?.level === 'high') {
        cs += 0.5;
      } else if (traitOf('workEthic')?.level === 'low') {
        cs -= 0.5;
      }
      if (traitOf('injuryProne')?.level === 'high') {
        cs -= 0.5;
      }
      const coachVerdict: ContractVerdict = cs >= 1.5 ? 'extend' : cs <= 0 ? 'letGo' : 'sell';

      // ----- scout: money, market and whether he wants to stay -----
      const sn: ContractNote[] = [];
      const fair = fairSalary(p.ovr, p.age);
      const payRatio = demand / Math.max(1, fair);
      const chance = quote?.chanceAtDemand ?? 0;
      if (quote) {
        sn.push(chance >= 0.65 ? { key: 'wantsStay', tone: 'good' } : chance >= 0.35 ? { key: 'unsure', tone: 'info' } : { key: 'wantsLeave', tone: 'bad' });
        sn.push(payRatio > 1.25 ? { key: 'asksTooMuch', tone: 'bad' } : payRatio < 0.9 ? { key: 'cheap', tone: 'good' } : { key: 'fairPay', tone: 'info' });
        if (!affordable) sn.push({ key: 'noRoom', tone: 'bad' });
      }
      if (report.outlook === 'grow') sn.push({ key: 'valueRises', tone: 'good' });
      else if (report.outlook === 'decline' || report.outlook === 'declineFast') sn.push({ key: 'valueFalls', tone: 'bad' });
      sn.push(canBuy >= 3 ? { key: 'manyBuyers', tone: 'good', params: { n: canBuy } } : canBuy > 0 ? { key: 'fewBuyers', tone: 'info', params: { n: canBuy } } : { key: 'noBuyers', tone: 'bad' });
      sn.push({ key: 'leavesFree', tone: 'info' });
      let scoutVerdict: ContractVerdict;
      const worthKeeping = report.outlook === 'grow' || (payRatio <= 1.1 && report.outlook !== 'declineFast');
      if (!quote) scoutVerdict = canBuy > 0 ? 'sell' : 'letGo';
      else if (worthKeeping && chance >= 0.35 && affordable) scoutVerdict = 'extend';
      else if (canBuy > 0) scoutVerdict = 'sell';
      else scoutVerdict = payRatio > 1.1 || report.outlook === 'declineFast' ? 'letGo' : 'extend';

      // ----- joint advice: the coach wins for key players who will sign, otherwise money decides -----
      let advice: ContractVerdict;
      if (coachVerdict === scoutVerdict) advice = coachVerdict;
      else if (coachVerdict === 'extend' && (role === 'star' || role === 'starter') && quote && affordable && chance >= 0.2) advice = 'extend';
      else if (scoutVerdict === 'sell' || coachVerdict === 'sell') advice = canBuy > 0 ? 'sell' : 'letGo';
      else advice = scoutVerdict === 'extend' && coachVerdict !== 'letGo' ? 'extend' : 'letGo';

      return {
        player: this.row(p),
        role,
        stats: { gp, min: per(p.stats.min), pts: per(p.stats.pts), reb: per(p.stats.orb + p.stats.drb), ast: per(p.stats.ast), eff: per(efficiency(p.stats)) },
        teamGames: games,
        form,
        report,
        ext: quote ? { salaryDemand: demand, preferredYears: quote.preferredYears, chance: Math.round(chance * 100) / 100, affordable } : null,
        sale,
        coach: { notes: cn, verdict: coachVerdict },
        scout: { notes: sn, verdict: scoutVerdict },
        advice,
        lettingGo: (this.m.letGo ?? []).includes(p.id),
        onLoan,
      };
    });
    const order = { star: 0, starter: 1, rotation: 2, bench: 3, out: 4 };
    out.sort((a, b) => order[a.role] - order[b.role] || b.player.ovr - a.player.ovr);
    return {
      season: lg.season,
      coachName: coach ? `${coach.firstName} ${coach.lastName}` : null,
      scoutName: scout ? `${scout.firstName} ${scout.lastName}` : null,
      wageRoom: room,
      ending: out,
      nextYear: this.endingContracts(2).sort((a, b) => b.ovr - a.ovr).map((p) => this.row(p)),
    };
  }

  /** Mark an ending contract as "let him go" (on) or undo it. */
  setLetGo(playerId: string, on: boolean): ActionResult {
    const p = this.g.findPlayer(playerId)?.p;
    if (!p || (p.teamId !== this.m.teamId && this.g.loanOf(p.id)?.fromTeamId !== this.m.teamId)) return { ok: false, reason: 'gone' };
    const list = (this.m.letGo ?? []).filter((x) => x !== playerId);
    if (on) list.push(playerId);
    this.m.letGo = list;
    return { ok: true };
  }

  respondIncoming(id: string, accept: boolean): ActionResult {
    const o = this.m.incoming.find((x) => x.id === id);
    if (!o) return { ok: false, reason: 'gone' };
    this.m.incoming = this.m.incoming.filter((x) => x.id !== id);
    if (!accept) {
      settleOffer(this.m, id, this.g.save.day, { status: 'rejected', reason: 'declinedByMe' });
      return { ok: true };
    }
    return this.sellToAi(o);
  }

  /**
   * Ask a higher fee than offered. A computer club answers at once: yes, a
   * fee in between (its last one when it says so), or it walks away. Another
   * person gets the price to accept, decline or answer with their own.
   */
  counterOffer(id: string, fee: number): ActionResult {
    if (!Number.isFinite(fee) || fee <= 0) return { ok: false, reason: 'invalid' };
    fee = Math.round(fee / 1000) * 1000;
    const s = this.g.save;
    const o = this.m.incoming.find((x) => x.id === id && x.kind !== 'loan');
    if (o) {
      const p = this.myLeague.players[o.playerId];
      if (!p || p.teamId !== this.m.teamId) return { ok: false, reason: 'gone' };
      if (fee <= o.fee) return { ok: false, reason: 'askHigher' };
      if (p.status === 'roster' && rosterOf(this.myLeague, this.m.teamId).length <= RULES.personRosterMin) return { ok: false, reason: 'rosterMin' };
      const maxFee = o.maxFee ?? aiMaxFee(this.g.findTeam(o.buyerId), o, `${this.world.id}:${o.id}`);
      const ans = aiAnswerCounter(o.fee, maxFee, fee, o.rounds ?? 0, !!o.final);
      logStep(this.m, o.id, 'me', fee);
      const buyer = this.g.findTeam(o.buyerId);
      const news = { player: fullName(p), playerId: p.id, team: buyer ? teamName(buyer) : '?' };
      if (ans.kind === 'walkAway') {
        this.m.incoming = this.m.incoming.filter((x) => x.id !== o.id);
        settleOffer(this.m, o.id, s.day, { status: 'rejected', reason: 'walkedAway' });
        this.addNews('buyerWalked', news);
        return { ok: true, message: 'walkAway' };
      }
      if (ans.kind === 'accept') {
        logStep(this.m, o.id, 'them', ans.fee);
        this.m.incoming = this.m.incoming.filter((x) => x.id !== o.id);
        const r = this.sellToAi({ ...o, fee: ans.fee });
        return r.ok ? { ok: true, message: 'accept' } : r;
      }
      logStep(this.m, o.id, 'them', ans.fee);
      Object.assign(o, { fee: ans.fee, rounds: (o.rounds ?? 0) + 1, final: ans.final, asked: fee, maxFee });
      return { ok: true, message: ans.final ? 'final' : 'raise' };
    }
    const h = (s.humanOffers ?? []).find((x) => x.id === id && x.kind === 'transfer');
    if (!h) return { ok: false, reason: 'gone' };
    const sellerSide = h.toTeamId === this.m.teamId && !h.counterFee;
    const buyerSide = h.fromTeamId === this.m.teamId && !!h.counterFee;
    if (!sellerSide && !buyerSide) return { ok: false, reason: 'gone' };
    const p = this.g.findPlayer(h.playerId)?.p;
    const otherM = s.managers[sellerSide ? h.fromTeamId : h.toTeamId];
    if (!p || !otherM) return { ok: false, reason: 'gone' };
    const other = new ClubSession(this.g, otherM);
    const news = { player: fullName(p), playerId: p.id, team: teamName(this.myTeam), fee };
    if (sellerSide) {
      if (fee <= h.fee) return { ok: false, reason: 'askHigher' };
      h.counterFee = fee;
      h.rounds = (h.rounds ?? 0) + 1;
      other.addNews('priceAsked', news);
    } else {
      if (fee <= h.fee || fee >= h.counterFee!) return { ok: false, reason: 'between' };
      const committed = this.m.myOffers.reduce((x, y) => x + y.fee, 0) + this.sentHumanOffers().reduce((x, y) => x + (y.id === h.id ? 0 : y.fee), 0);
      if (committed + fee > this.myTeam.finances.cash) return { ok: false, reason: 'cash' };
      h.fee = fee;
      delete h.counterFee;
      other.addNews('bidRaised', news);
    }
    h.day = s.day;
    logStep(this.m, h.id, 'me', fee);
    logStep(otherM, h.id, 'them', fee);
    return { ok: true, message: 'sent' };
  }

  /** Sell to a computer club at the offer's fee. */
  private sellToAi(o: IncomingSaved): ActionResult {
    const lg = this.myLeague;
    const p = lg.players[o.playerId];
    if (!p) return { ok: false, reason: 'gone' };
    if (p.status === 'roster' && rosterOf(lg, this.m.teamId).length <= RULES.personRosterMin) {
      this.m.incoming.push(o);
      return { ok: false, reason: 'rosterMin' };
    }
    const buyer = this.g.findTeam(o.buyerId);
    const name = fullName(p);
    if (o.kind === 'loan') {
      if (!buyer) return { ok: false, reason: 'gone' };
      const res = this.g.startLoan(o.buyerId, p, o.fee, o.minMinutes ?? 0);
      if (!res.ok) return { ok: false, reason: res.reason ?? 'invalid' };
      this.m.listed = this.m.listed.filter((x) => x !== o.playerId);
      this.m.incoming = this.m.incoming.filter((x) => x.playerId !== o.playerId);
      this.addNews('loanOut', { player: name, playerId: p.id, team: teamName(buyer), fee: o.fee });
      return { ok: true };
    }
    const ok = withMarketView(this.world, (view) => acceptIncomingOffer(view, { playerId: o.playerId, buyerId: o.buyerId, fee: o.fee }, this.g.rng()));
    settleOffer(this.m, o.id, this.g.save.day, ok ? { status: 'accepted', fee: o.fee } : { status: 'rejected', reason: 'playerRefused' });
    if (ok) {
      this.m.listed = this.m.listed.filter((x) => x !== o.playerId);
      for (const x of this.m.incoming) if (x.playerId === o.playerId) settleOffer(this.m, x.id, this.g.save.day, { status: 'withdrawn' });
      this.m.incoming = this.m.incoming.filter((x) => x.playerId !== o.playerId);
      this.addNews('sold', { player: name, playerId: o.playerId, team: buyer ? teamName(buyer) : '?', fee: o.fee });
    } else {
      this.addNews('saleFailed', { player: name, playerId: o.playerId, team: buyer ? teamName(buyer) : '?' });
    }
    return ok ? { ok: true } : { ok: false, reason: 'playerRefused' };
  }

  toggleListed(playerId: string): ActionResult {
    const p = this.myLeague.players[playerId];
    if (!p || p.teamId !== this.m.teamId) return { ok: false, reason: 'gone' };
    if (this.g.loanOf(p.id)) return { ok: false, reason: 'onLoan' };
    const l = this.m.listed;
    this.m.listed = l.includes(playerId) ? l.filter((x) => x !== playerId) : [...l, playerId];
    return { ok: true };
  }

  setRotation(ids: string[]): ActionResult {
    if (!Array.isArray(ids)) return { ok: false, reason: 'invalid' };
    const team = this.myTeam;
    const roster = new Set(rosterOf(this.myLeague, team.id).map((p) => p.id));
    const clean = [...new Set(ids.filter((id) => typeof id === 'string' && roster.has(id)))];
    for (const id of roster) if (!clean.includes(id)) clean.push(id);
    team.rotation = clean;
    // A saved depth chart follows the new starters.
    syncDepthStarters(this.myLeague, team);
    return { ok: true };
  }

  /** Save the depth chart: who is 1st, 2nd and 3rd at each position, minutes and sub habits. */
  setDepth(input: DepthInput): ActionResult {
    if (!input || typeof input !== 'object' || !Array.isArray(input.chart)) return { ok: false, reason: 'invalid' };
    const lg = this.myLeague;
    const team = this.myTeam;
    const d = cleanDepth(lg, team, {
      chart: input.chart.map((l) => (Array.isArray(l) ? l.filter((x): x is string => typeof x === 'string') : [])),
      minutes: input.minutes && typeof input.minutes === 'object' ? input.minutes : {},
      fatigue: input.fatigue,
      fouls: input.fouls,
    });
    const problem = depthProblem(d);
    if (problem) return { ok: false, reason: problem };
    team.depth = d;
    team.rotation = rotationFromDepth(team, d, rosterOf(lg, team.id).map((p) => p.id));
    return { ok: true };
  }

  /** The manager's own kit design; the club colours follow it. */
  setJersey(design: unknown): ActionResult {
    const j = cleanJersey(design);
    if (!j) return { ok: false, reason: 'gone' };
    const team = this.myTeam;
    team.jersey = j;
    team.colors = [j.base, j.accent];
    return { ok: true };
  }

  setCaptain(playerId: string): ActionResult {
    const lg = this.myLeague;
    const p = typeof playerId === 'string' ? lg.players[playerId] : undefined;
    if (!p || p.teamId !== this.m.teamId || p.status !== 'roster') return { ok: false, reason: 'gone' };
    if (this.myTeam.captainId === p.id) return { ok: true };
    engineSetCaptain(lg, this.myTeam, p.id);
    this.addNews('captain', { player: fullName(p), playerId: p.id });
    return { ok: true };
  }

  autoLineup(): ActionResult {
    autoRotation(this.myLeague, this.myTeam);
    // Back to the coach's own depth chart.
    delete this.myTeam.depth;
    return { ok: true };
  }

  setTactics(t: Tactics): ActionResult {
    const cur = this.myTeam.tactics;
    const next = { ...cur };
    // Only keep known keys with the same type as today's value (input may come from the network).
    for (const k of Object.keys(cur) as (keyof Tactics)[]) {
      const v = (t as unknown as Record<string, unknown>)?.[k];
      if (typeof v === typeof cur[k] && (typeof v !== 'number' || Number.isFinite(v))) (next as Record<string, unknown>)[k] = v;
    }
    this.myTeam.tactics = next;
    return { ok: true };
  }

  // ---------- opponent scouting / game plan ----------

  private nextFixture(): { game: ScheduledGame; opp: Team } | null {
    const lg = this.myLeague;
    const me = this.m.teamId;
    if (lg.phase === 'offseason') return null;
    const game = lg.schedule.find((g) => !g.result && (g.homeId === me || g.awayId === me));
    if (!game) return null;
    const opp = lg.teams.find((t) => t.id === (game.homeId === me ? game.awayId : game.homeId));
    return opp ? { game, opp } : null;
  }

  /** The scout's report on the next opponent, with a suggested game plan. */
  opponentReport(): OpponentReportDto | null {
    const next = this.nextFixture();
    if (!next) return null;
    const lg = this.myLeague;
    const team = this.myTeam;
    const { game, opp } = next;
    const r = scoutOpponent(lg, team, opp);
    const rows = this.standingRows(lg);
    const rank = rows.findIndex((x) => x.team.id === opp.id) + 1;
    const rec = lg.standings[opp.id];
    const last = lg.schedule
      .filter((g) => g.result && (g.homeId === opp.id || g.awayId === opp.id))
      .slice(-5)
      .map((g): 'W' | 'L' => {
        const home = g.homeId === opp.id;
        const won = home ? g.result!.homeScore > g.result!.awayScore : g.result!.awayScore > g.result!.homeScore;
        return won ? 'W' : 'L';
      });
    const scoutId = (team.staff ?? []).map((id) => lg.staff?.[id]).filter((x): x is StaffMember => !!x && x.role === 'scout').sort((a, b) => b.skill - a.skill)[0];
    const own = team.gamePlan && team.gamePlan.opponentId === opp.id ? team.gamePlan : null;
    return {
      opponent: this.teamRef(opp),
      home: game.homeId === team.id,
      round: game.round,
      playoff: game.playoff,
      w: rec?.w ?? 0,
      l: rec?.l ?? 0,
      rank,
      ppg: r.ppg,
      oppPpg: r.oppPpg,
      lastResults: last,
      myStrength: round1(teamStrength(lg, team)),
      oppStrength: round1(teamStrength(lg, opp)),
      tactics: r.tactics,
      threeShare: r.threeShare,
      leagueThreeShare: r.leagueThreeShare,
      areas: REPORT_AREAS.map((k) => ({ key: k, theirs: r.areas[k], mine: r.mine[k] })),
      leaders: r.leaders.map((l) => {
        const p = lg.players[l.id] as Player;
        return {
          id: p.id,
          name: fullName(p),
          initials: `${p.firstName[0] ?? ''}${p.lastName[0] ?? ''}`,
          position: p.position,
          age: Math.floor(p.age),
          ovr: l.ovr,
          threat: l.threat,
          ppg: l.ppg,
          rpg: l.rpg,
          apg: l.apg,
          injured: l.injured,
          tags: playerTags(p).filter((t) => t.key !== 'injured'),
        };
      }),
      injured: r.injured.map((id) => {
        const p = lg.players[id] as Player;
        return { id, name: fullName(p), games: p.injuryGames };
      }),
      scout: { name: scoutId ? `${scoutId.firstName} ${scoutId.lastName}` : null, skill: r.scoutSkill, error: r.error, prep: r.prepQuality },
      plan: own ? (JSON.parse(JSON.stringify(own)) as GamePlanDto) : null,
      myTactics: { ...team.tactics },
      ...(() => {
        const tac = own?.tactics ?? team.tactics;
        const pp = planPlayers(lg, team, opp, tac);
        const named = (x: (typeof pp.mine)[number]) => {
          const p = lg.players[x.id] as Player;
          return { ...x, name: fullName(p), position: p.position };
        };
        const m = suggestMatchups(pp.mine, pp.theirs, tac.defense === 'zone');
        return {
          myTeam: this.teamRef(team),
          myPlayers: pp.mine.map(named),
          theirPlayers: pp.theirs.map(named),
          matchupAdvice: m.advice,
          // The assistant's plan now also pairs up the defenders.
          suggested: { ...r.suggested, matchups: m.matchups },
        };
      })(),
    };
  }

  // ---------- transfer scouting ----------

  private scoutInfo(): ScoutInfoDto {
    const lg = this.myLeague;
    const team = this.myTeam;
    const best = (team.staff ?? [])
      .map((id) => lg.staff?.[id])
      .filter((x): x is StaffMember => !!x && x.role === 'scout')
      .sort((a, b) => b.skill - a.skill)[0];
    const skill = staffSkill(lg, team, 'scout');
    return { name: best ? `${best.firstName} ${best.lastName}` : null, skill, firstLookError: Math.round(0.3 * scoutSkillFactor(skill) * 100) / 100 };
  }

  private followDays(playerId: string): number | null {
    const f = this.m.scouting?.find((x) => x.playerId === playerId);
    return f ? Math.max(0, this.g.save.day - f.day) : null;
  }

  private fitOf(p: Player, lg: League, needs: TeamNeeds, skill: number): { fit: FitReport; row: MarketRow } {
    const row = this.marketRow(p, lg);
    const fit = scoutFit(this.myTeam, needs, p, lg, row.onLoan ? null : row.askingFee, skill, this.followDays(p.id) ?? 0, {
      personOwned: row.humanOwned,
    });
    return { fit, row };
  }

  private candidate(p: Player, lg: League, needs: TeamNeeds, skill: number): ScoutCandidateDto {
    const { fit, row } = this.fitOf(p, lg, needs, skill);
    const e = fit.estimate;
    return {
      player: row,
      fit: fit.fit,
      verdict: fit.verdict,
      worth: e.worth,
      worthLo: e.worthLo,
      worthHi: e.worthHi,
      potLo: e.potLo,
      potHi: e.potHi,
      reason: (fit.reasons.find((r) => r.key !== 'affordable' && r.key !== 'fairPrice') ?? fit.reasons[0] ?? null) as ScoutCandidateDto['reason'],
      following: this.followDays(p.id) !== null,
      academy: fit.academy,
    };
  }

  /** The scout's search for players who would help the team, plus the players he follows. */
  scout(f: ScoutSearchFilter): ScoutDto {
    const me = this.m.teamId;
    const team = this.myTeam;
    const info = this.scoutInfo();
    const needs = teamNeeds(this.myLeague, team);
    const position = f.position === 'need' ? needs.positionOrder[0] : f.position;
    const minAge = Number.isFinite(f.minAge) ? f.minAge : 0;
    const maxAge = Number.isFinite(f.maxAge) ? f.maxAge : 99;
    const maxFee = f.maxFee !== null && Number.isFinite(f.maxFee) ? f.maxFee : null;
    const scored: { c: ScoutCandidateDto; key: number }[] = [];
    let looked = 0;
    const myTier = this.divRef(this.myLeague).tier;
    const tier = f.tier ?? 'any';
    // Academy players: only in searches that look ahead.
    const withAcademy = f.focus === 'academy' || f.focus === 'future' || f.focus === 'bargain';
    for (const d of this.world.divisions) {
      if (tier === 'same' && d.tier !== myTier) continue;
      if (tier === 'lower' && d.tier <= myTier) continue;
      if (tier === 'higher' && d.tier >= myTier) continue;
      for (const p of Object.values(d.league.players)) {
        if (p.teamId === me) continue;
        const isAcademy = p.status === 'academy' && p.teamId !== null;
        if (f.focus === 'academy' ? !isAcademy : !(p.status === 'roster' || p.status === 'freeAgent' || (withAcademy && isAcademy))) continue;
        if (position !== 'any' && p.position !== position) continue;
        if (p.age < minAge || p.age >= maxAge + 1) continue;
        if (f.focus === 'future' && p.age >= 24) continue;
        if (maxFee !== null && p.marketValue > maxFee * 1.5) continue;
        if (this.g.loanOf(p.id)) continue;
        looked++;
        const c = this.candidate(p, d.league, needs, info.skill);
        if (c.player.askingFee === null && !c.player.humanOwned) continue;
        const price = c.player.askingFee ?? c.worth;
        if (maxFee !== null && price > maxFee) continue;
        if (c.verdict === 'pass' && f.focus !== 'bargain' && f.focus !== 'academy') continue;
        const potMid = (c.potLo + c.potHi) / 2;
        const key =
          f.focus === 'bargain'
            ? c.worth / Math.max(25_000, price) + c.fit / 200
            : f.focus === 'academy'
              ? potMid + c.fit / 4
              : f.focus === 'future'
                ? c.fit + potMid - c.player.ovr
                : c.fit * 0.4 + c.player.ovr;
        scored.push({ c, key });
      }
    }
    scored.sort((a, b) => b.key - a.key || a.c.player.id.localeCompare(b.c.player.id));
    const resultMax = scoutResultCount(info.skill);
    return {
      scout: info,
      myTier,
      needPositions: needs.positionOrder.slice(0, 2),
      weakGroups: [...needs.weakGroups],
      results: scored.slice(0, resultMax).map((x) => x.c),
      resultMax,
      looked,
      following: this.followed(needs, info.skill),
      followMax: SCOUT_FOLLOW_MAX,
    };
  }

  private followed(needs: TeamNeeds, skill: number): ScoutFollowDto[] {
    return (this.m.scouting ?? []).flatMap((fw) => {
      const found = this.g.findPlayer(fw.playerId);
      if (!found || found.p.status === 'retired' || found.p.teamId === this.m.teamId) return [];
      const c = this.candidate(found.p, found.lg, needs, skill);
      return [{ ...c, days: Math.max(0, this.g.save.day - fw.day), ovrThen: fw.ovr, valueThen: fw.value }];
    });
  }

  /** The scout's full report on one player: why he would fit, what he is worth, what to offer. */
  scoutReport(playerId: string): ScoutReportDto | null {
    const found = this.g.findPlayer(playerId);
    if (!found || found.p.status === 'retired') return null;
    const { p, lg } = found;
    const team = this.myTeam;
    const info = this.scoutInfo();
    const needs = teamNeeds(this.myLeague, team);
    const { fit, row } = this.fitOf(p, lg, needs, info.skill);
    const e = fit.estimate;
    const fw = this.m.scouting?.find((x) => x.playerId === p.id);
    const g = this.skillsOf(p);
    return {
      player: row,
      scout: info,
      fit: fit.fit,
      verdict: fit.verdict,
      reasons: fit.reasons as ScoutReportDto['reasons'],
      concerns: fit.concerns,
      potLo: e.potLo,
      potHi: e.potHi,
      worth: e.worth,
      worthLo: e.worthLo,
      worthHi: e.worthHi,
      worthError: e.worthError,
      traits: e.traits,
      traitSkillNeeded: TRAIT_READ_SKILL,
      groups: SCOUT_GROUPS.map((k) => ({ key: k, player: g[k], team: Math.round(needs.mine[k]) })),
      askingFee: row.onLoan ? null : row.askingFee,
      salaryDemand: row.salaryDemand,
      suggestedFee: fit.suggestedFee,
      following: fw ? { days: Math.max(0, this.g.save.day - fw.day), ovrThen: fw.ovr, valueThen: fw.value, worthThen: fw.worth } : null,
      outlook: fit.outlook,
      academy: fit.academy,
      followCount: this.m.scouting?.length ?? 0,
      followMax: SCOUT_FOLLOW_MAX,
      own: p.teamId === this.m.teamId,
    };
  }

  /** Start or stop following a player. */
  scoutFollow(playerId: string, on: boolean): ActionResult {
    const list = (this.m.scouting ??= []);
    const i = list.findIndex((x) => x.playerId === playerId);
    if (!on) {
      if (i >= 0) list.splice(i, 1);
      return { ok: true };
    }
    if (i >= 0) return { ok: true };
    const found = this.g.findPlayer(playerId);
    if (!found || found.p.status === 'retired' || found.p.teamId === this.m.teamId) return { ok: false, reason: 'gone' };
    if (list.length >= SCOUT_FOLLOW_MAX) return { ok: false, reason: 'followFull' };
    const { p, lg } = found;
    const worth = scoutEstimate(lg, this.myTeam, p, staffSkill(this.myLeague, this.myTeam, 'scout'), 0).worth;
    list.push({ playerId, day: this.g.save.day, ovr: Math.round(p.ovr), value: p.marketValue, worth, teamId: p.teamId });
    return { ok: true };
  }

  /** Save a game plan for the next opponent (null clears it: the assistant plans instead). */
  setGamePlan(plan: GamePlanDto | null): ActionResult {
    const team = this.myTeam;
    if (plan === null) {
      delete team.gamePlan;
      return { ok: true };
    }
    const clean = sanitizePlan(this.myLeague, team, plan);
    if (!clean) return { ok: false, reason: 'invalid' };
    team.gamePlan = clean;
    return { ok: true };
  }

  extend(playerId: string, salary: number, years: number): ActionResult {
    if (![salary, years].every((x) => Number.isFinite(x) && x > 0)) return { ok: false, reason: 'invalid' };
    const lg = this.myLeague;
    const p = lg.players[playerId];
    if (!p || p.teamId !== this.m.teamId) return { ok: false, reason: 'gone' };
    if (this.g.loanOf(p.id)) return { ok: false, reason: 'onLoan' };
    const res = extendContract(lg, this.m.teamId, playerId, salary, Math.round(years), this.g.rng());
    this.logOffer(
      { id: `x${this.g.save.nextId++}`, playerId, playerName: fullName(p), clubId: null, kind: 'extension', fee: 0, salary: Math.round(salary), years: Math.round(years) },
      res.ok
        ? { status: 'accepted', answeredDay: this.g.save.day }
        : { status: 'rejected', answeredDay: this.g.save.day, reason: res.reason, why: res.reason === 'playerRefused' ? refusalReasons(lg, p, this.myTeam, salary, years) : undefined },
    );
    if (res.ok) this.m.letGo = (this.m.letGo ?? []).filter((x) => x !== playerId);
    if (res.ok) this.addNews('extended', { player: fullName(p), playerId: p.id, salary: Math.round(salary), years: Math.round(years) });
    else if (res.reason === 'playerRefused') this.addNews('extensionRefused', { player: fullName(p), playerId: p.id });
    return res.ok ? { ok: true } : { ok: false, reason: res.reason };
  }

  // ---------- second team (academy games) ----------

  /** The first team must keep this many players who are not sent down. */
  static readonly FIRST_TEAM_MIN = RULES.personRosterMin;

  private canSendDown(p: Player): ActionResult {
    const team = this.myTeam;
    if (p.teamId !== team.id || p.status !== 'roster') return { ok: false, reason: 'gone' };
    if (isSentDown(team, p)) return { ok: true };
    const first = rosterOf(this.myLeague, team.id).filter((x) => !isSentDown(team, x)).length;
    if (first - 1 < ClubSession.FIRST_TEAM_MIN) return { ok: false, reason: 'firstTeamShort' };
    return { ok: true };
  }

  /** Send a first-team player to play for the second team (on = true) or call him back. */
  setSecondTeam(playerId: string, on: boolean): ActionResult {
    const lg = this.myLeague;
    const team = this.myTeam;
    const p = lg.players[playerId];
    if (!p || p.teamId !== team.id || p.status !== 'roster') return { ok: false, reason: 'gone' };
    if (on) {
      const ok = this.canSendDown(p);
      if (!ok.ok) return ok;
      p.secondTeam = team.id;
      team.rotation = [...team.rotation.filter((id) => id !== p.id), p.id];
    } else {
      delete p.secondTeam;
      if (!team.rotation.includes(p.id)) team.rotation.push(p.id);
    }
    return { ok: true };
  }

  youth(): YouthDto {
    const lg = this.myLeague;
    const team = this.myTeam;
    const me = team.id;
    const squad = youthSquad(lg, team);
    const role = new Map(squad.map((p, i) => [p.id, i < 5 ? ('starter' as const) : ('bench' as const)]));
    const pool = [...academyOf(lg, me), ...rosterOf(lg, me).filter((p) => isSentDown(team, p))];
    const players: YouthPlayerRow[] = pool.map((p) => {
      const y = p.youthStats;
      const gp = y?.gp ?? 0;
      const per = (v: number) => (gp ? round1(v / gp) : 0);
      const r = this.row(p);
      return {
        id: p.id,
        name: r.name,
        initials: r.initials,
        position: p.position,
        age: r.age,
        ovr: r.ovr,
        potLo: r.potLo,
        potHi: r.potHi,
        kind: p.status === 'academy' ? 'academy' : 'sentDown',
        injuryGames: p.injuryGames,
        fitness: Math.round(fitnessOf(p)),
        gp,
        min: per(y?.min ?? 0),
        pts: per(y?.pts ?? 0),
        reb: per((y?.orb ?? 0) + (y?.drb ?? 0)),
        ast: per(y?.ast ?? 0),
        eff: per(y ? efficiency(y) : 0),
        recentEff: [...(p.youthEff ?? [])],
        role: role.get(p.id) ?? 'out',
      };
    });
    const order = { starter: 0, bench: 1, out: 2 } as const;
    players.sort((a, b) => order[a.role] - order[b.role] || squad.findIndex((p) => p.id === a.id) - squad.findIndex((p) => p.id === b.id) || b.ovr - a.ovr);
    // Read only: before the first second-team game of the season the table is all zeros.
    const live = lg.youth && lg.youth.season === lg.season ? lg.youth.standings : {};
    const table = lg.teams
      .map((t) => live[t.id] ?? { teamId: t.id, w: 0, l: 0, pf: 0, pa: 0 })
      .sort((a, b) => b.w - a.w || b.pf - b.pa - (a.pf - a.pa) || b.pf - a.pf)
      .map((r, i) => ({ rank: i + 1, team: this.teamRef(lg.teams.find((t) => t.id === r.teamId)!), w: r.w, l: r.l, diff: r.pf - r.pa }));
    const reports = this.g.save.reports ?? {};
    const games: YouthGameDto[] = lg.schedule
      .filter((g) => !g.playoff && (g.homeId === me || g.awayId === me))
      .map((g) => {
        const home = g.homeId === me;
        const opp = this.g.findTeam(home ? g.awayId : g.homeId);
        const y = g.youth;
        const my = y ? (home ? y.homeScore : y.awayScore) : 0;
        const op = y ? (home ? y.awayScore : y.homeScore) : 0;
        const rid = `y${g.id}`;
        return {
          id: reports[rid] ? rid : g.id,
          round: g.round,
          home,
          opponent: opp ? this.teamRef(opp) : { id: '?', name: '?', abbrev: '?', colors: ['#888', '#fff'] as [string, string], isMine: false },
          result: y ? { my, opp: op, won: my > op } : null,
          hasReport: !!reports[rid],
        };
      });
    return {
      team: this.teamRef(team),
      season: lg.season,
      players,
      table,
      games,
      trialists: Math.max(0, YOUTH.minPlayers - squad.length),
      firstTeamMin: ClubSession.FIRST_TEAM_MIN,
    };
  }

  // ---------- locker room ----------

  locker(): LockerDto {
    return lockerQuery(this);
  }

  lockerChoice(eventId: number, choice: string): ActionResult {
    return lockerChoiceAction(this.g, this, eventId, choice);
  }

  // ---------- press conferences ----------

  press(): PressDto | null {
    return pressQuery(this.g, this);
  }

  pressAnswer(questionId: number, tone: string): ActionResult {
    return pressAnswerAction(this.g, this, questionId, tone);
  }

  pressSkip(): ActionResult {
    return pressSkipAction(this);
  }

  // ---------- hall of fame ----------

  fame(): FameDto {
    return fameQuery(this.g, this);
  }

  retireJersey(playerId: string): ActionResult {
    return retireJerseyAction(this.g, this, playerId);
  }

  legendNight(): ActionResult {
    return legendNightAction(this);
  }

  hireLegend(playerId: string): ActionResult {
    return hireLegendAction(this.g, this, playerId);
  }

  promoteFromAcademy(playerId: string): ActionResult {
    const lg = this.myLeague;
    const p = lg.players[playerId];
    if (!p || p.teamId !== this.m.teamId || p.status !== 'academy') return { ok: false, reason: 'gone' };
    p.status = 'roster';
    p.contract = { salary: Math.max(30_000, fairSalary(p.ovr, p.age)), yearsLeft: 3 };
    this.myTeam.rotation.push(p.id);
    return { ok: true };
  }
}

const ARENA_STEP = 500;
const ARENA_MAX = 20_000;
const SPONSOR_SWITCH_ROUNDS = 5;

/** Building 500 more seats gets dearer as the arena grows. */
function arenaExpandCost(capacity: number): number {
  return Math.round((ARENA_STEP * 600 * (1 + capacity / 15_000)) / 1000) * 1000;
}

/** Training centre upgrade to the next level. */
function facilityCost(level: number): number {
  return Math.round((250_000 * Math.pow(1.45, level - 4)) / 1000) * 1000;
}

function sponsorDto(s: SponsorDeal): SponsorDto {
  return { slot: s.slot, company: s.company, fixed: s.fixed, bonus: s.bonus, bonusGoal: s.bonusGoal, yearsLeft: s.yearsLeft };
}

function courseCost(s: StaffMember): number {
  return Math.max(10_000, Math.round((s.salary * 0.3) / 1000) * 1000);
}

/** season: set for the club's own staff (shows the course offer). */
function staffDto(s: StaffMember, season?: number): StaffDto {
  return {
    id: s.id,
    name: `${s.firstName} ${s.lastName}`,
    age: Math.floor(s.age),
    role: s.role,
    skill: s.skill,
    reputation: s.reputation,
    salary: s.salary,
    contractYears: s.contractYears,
    courseCost: season !== undefined && s.courseSeason !== season && !s.courseDaysLeft && s.skill < licenceCap(s) ? courseCost(s) : null,
    licence: LICENCE_NAMES[licenceOf(s)] ?? 'C',
    licenceCap: licenceCap(s),
    xp: s.xp ?? 0,
    xpNeed: XP_PER_POINT,
    courseDaysLeft: s.courseDaysLeft ?? 0,
    nextLicence: licenceOf(s) >= 3 ? null : {
      name: LICENCE_NAMES[licenceOf(s) + 1] ?? '',
      cost: LICENCE_COURSE[licenceOf(s) + 1]!.cost,
      days: LICENCE_COURSE[licenceOf(s) + 1]!.days,
      cap: LICENCE_CAP[licenceOf(s) + 1]!,
      needSkill: licenceCap(s) - LICENCE_READY_GAP,
      ready: licenceReady(s),
    },
    specialty: s.role === 'headCoach' ? specialtyOf(s) : null,
    onLoan: !!s.loan,
  };
}

function roundAll(r: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Math.round(v)]));
}

/** Query methods a manager may call (read-only). */
export const QUERY_METHODS = [
  'overview',
  'roster',
  'player',
  'market',
  'offerQuote',
  'standings',
  'leagueStats',
  'extension',
  'schedule',
  'gameReport',
  'club',
  'training',
  'staffMarket',
  'staffExtension',
  'staffAcademy',
  'staffDeal',
  'staffExchange',
  'staffLoansOut',
  'loans',
  'loanReport',
  'loanListings',
  'loanMarket',
  'receivedHumanOffers',
  'youth',
  'honours',
  'opponentReport',
  'scout',
  'scoutReport',
  'negotiations',
  'fame',
  'locker',
  'press',
  'contracts',
  'liveGame',
  'liveBrief',
] as const;
/** Action methods a manager may call (change the world, so they are saved). */
export const ACTION_METHODS = [
  'submitOffer',
  'cancelOffer',
  'respondIncoming',
  'counterOffer',
  'toggleListed',
  'setRotation',
  'setDepth',
  'autoLineup',
  'setTactics',
  'extend',
  'promoteFromAcademy',
  'respondHumanOffer',
  'releasePlayer',
  'setTicketPrice',
  'expandArena',
  'upgradeAcademy',
  'chooseSponsor',
  'setTraining',
  'upgradeFacility',
  'hireStaff',
  'fireStaff',
  'setPlayerTraining',
  'applyAdvice',
  'staffCourse',
  'staffLicence',
  'extendStaff',
  'hireTrainee',
  'promoteTrainee',
  'releaseTrainee',
  'setStaffListed',
  'respondStaffBid',
  'buyStaff',
  'setStaffLoanListed',
  'recallStaff',
  'borrowStaff',
  'setMentor',
  'retrainPosition',
  'trainingCamp',
  'setSecondTeam',
  'setCaptain',
  'setJersey',
  'setGamePlan',
  'scoutFollow',
  'setLoanListed',
  'recallLoan',
  'retireJersey',
  'legendNight',
  'hireLegend',
  'lockerChoice',
  'pressAnswer',
  'pressSkip',
  'setLetGo',
] as const;
export type QueryMethod = (typeof QUERY_METHODS)[number];
export type ActionMethod = (typeof ACTION_METHODS)[number];

// ---------- pure helpers ----------

/** Orders come from the network: only well-formed ones get through. */
function isMatchCommand(c: unknown): c is MatchCommand {
  if (!c || typeof c !== 'object') return false;
  const x = c as Record<string, unknown>;
  if (x.type === 'timeout') return true;
  if (x.type === 'sub') return typeof x.outId === 'string' && typeof x.inId === 'string' && x.outId !== x.inId;
  if (x.type === 'control') return x.control === 'ai' || x.control === 'manual';
  if (x.type === 'tactics') {
    const t = x.tactics as Record<string, unknown> | undefined;
    return !!t && ['slow', 'normal', 'fast'].includes(t.pace as string) && ['balanced', 'three', 'inside'].includes(t.focus as string) && (t.defense === 'man' || t.defense === 'zone');
  }
  return false;
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

/** Six skill groups (0-100) shown on the roster and the loan page. */
function skillGroups(p: Player): RosterSkills {
  const a = p.attrs;
  const avg = (...v: number[]) => Math.round(v.reduce((x, y) => x + y, 0) / v.length);
  return {
    sht: avg(a.mid, a.three, a.ft),
    ins: avg(a.inside, a.dunk, a.strength),
    ply: avg(a.handling, a.passing, a.offIq),
    def: avg(a.perimDef, a.intDef, a.steal, a.block, a.defIq),
    reb: Math.round(a.rebound),
    sta: Math.round(a.stamina),
  };
}

function teamGamesPlayed(lg: League, teamId: string): number {
  let n = 0;
  for (const g of lg.schedule) if (g.result && (g.homeId === teamId || g.awayId === teamId)) n++;
  return n;
}

function lastGameOf(lg: League, teamId: string): ScheduledGame | undefined {
  for (let i = lg.schedule.length - 1; i >= 0; i--) {
    const g = lg.schedule[i]!;
    if (g.result && (g.homeId === teamId || g.awayId === teamId)) return g;
  }
  return undefined;
}

/** Loan fee a person's player is offered at: a tenth of his value, less when they ask for many minutes. */
function personLoanFee(p: Player, minMinutes: number): number {
  return Math.max(5_000, Math.round((p.marketValue * 0.1 * (1 - minMinutes / 60)) / 1000) * 1000);
}

/** Minutes he got per borrower game (games he sat out count as 0). */
export function loanMinutesPerGame(l: Loan): number {
  const games = l.games ?? [];
  return games.length ? games.reduce((x, g) => x + g.min, 0) / games.length : 0;
}

/**
 * Is the borrower keeping the minutes promise? 'low' after 1-2 short games (a warning),
 * 'broken' when the average over 3+ games is below the promise.
 */
export function loanClause(l: Loan): 'none' | 'ok' | 'low' | 'broken' {
  if (!l.minMinutes) return 'none';
  const n = l.games?.length ?? 0;
  if (n === 0) return 'ok';
  const avg = loanMinutesPerGame(l);
  if (avg >= l.minMinutes) return 'ok';
  return n >= 3 ? 'broken' : 'low';
}

/** When and for how much the owner may end a loan early. */
export function loanRecallTerms(l: Loan, day: number): { can: boolean; free: boolean; cost: number; reason?: string; daysLeft: number } {
  const free = loanClause(l) === 'broken';
  const daysOn = day - (l.startDay ?? day - LOAN_RECALL_DAYS);
  const daysLeft = free ? 0 : Math.max(0, LOAN_RECALL_DAYS - daysOn);
  const cost = free ? 0 : Math.round((l.fee * LOAN_RECALL_REFUND) / 1000) * 1000;
  if (daysLeft > 0) return { can: false, free, cost, reason: 'tooEarly', daysLeft };
  return { can: true, free, cost, daysLeft: 0 };
}

function idNum(id: string): number {
  return Number(id.slice(1)) || 0;
}

function fullName(p: Player): string {
  return `${p.firstName} ${p.lastName}`;
}

/** AI clubs show "City Name"; a person's club shows only the name they chose. */
export function teamName(t: Team): string {
  return t.city ? `${t.city} ${t.name}` : t.name;
}

export function leagueOfTeam(world: World, teamId: string): League | undefined {
  return world.divisions.find((d) => d.league.teams.some((t) => t.id === teamId))?.league;
}

/** A shallow league view that also contains one outside player (for budget pre-checks). */
function withPlayer(lg: League, p: Player): League {
  if (lg.players[p.id]) return lg;
  return { ...lg, players: { ...lg.players, [p.id]: p } };
}

/** Short labels derived from visible attributes only (hidden traits stay hidden). */
export function playerTags(p: Player): PlayerCard['tags'] {
  const a = p.attrs;
  const good: [AttributeKey, string][] = [
    ['three', 'sniper'],
    ['speed', 'fast'],
    ['passing', 'playmaker'],
    ['inside', 'finisher'],
    ['rebound', 'rebounder'],
    ['block', 'rimProtector'],
    ['perimDef', 'stopper'],
    ['strength', 'strong'],
    ['ft', 'ftShooter'],
  ];
  const tags: PlayerCard['tags'] = [];
  for (const [k, tag] of good.sort((x, y) => a[y[0]] - a[x[0]])) if (a[k] >= 68 && tags.length < 3) tags.push({ key: tag, tone: 'good' });
  const big = p.position === 'PF' || p.position === 'C';
  if (!big && a.handling < 40) tags.push({ key: 'looseHandle', tone: 'bad' });
  if (big && a.intDef < 40) tags.push({ key: 'softInside', tone: 'bad' });
  if (a.ft < 45) tags.push({ key: 'poorFt', tone: 'bad' });
  if (p.injuryGames > 0) tags.unshift({ key: 'injured', tone: 'bad' });
  return tags.slice(0, 5);
}
