/**
 * Single-player game in the browser: one shared-world engine (`GameWorld`)
 * with one manager, saved to IndexedDB. Runs inside a Web Worker and directly
 * in tests. The online client talks to the server instead (see remote.ts);
 * both expose the same methods so the screens do not care which one runs.
 */
import { GameWorld, type ClubSession, type IncomingSaved, type MyOffer, type WorldSave } from '@basketbam/game';
import type { JerseyDesign, World } from '@basketbam/engine';
import type {
  ScoutDto,
  ScoutReportDto,
  ScoutSearchFilter,
  OpponentReportDto,
  GamePlanDto,
  LeagueStatsDto,
  YouthDto,
  HonoursDto,
  FameDto,
  LockerDto,
  PressDto,
  ActionResult,
  ClubDto,
  GameReportDto,
  LiveGameDto,
  LiveBrief,
  LiveOrderDto,
  HumanOfferDto,
  LoanDto,
  LoanListingDto,
  LoanMarketDto,
  LoanReportDto,
  ContractsDto,
  ScheduleDto,
  StaffMarketDto,
  StaffExtensionDto,
  StaffAcademyDto,
  StaffDealDto,
  StaffExchangeRow,
  StaffLoanOutDto,
  TrainingDto,
  DayReport,
  ExtensionDto,
  MarketDto,
  MarketFilter,
  NewsItem,
  OfferQuoteDto,
  NegotiationsDto,
  Overview,
  PlayerCard,
  RosterDto,
  ServerInfo,
  StandingsDto,
  StarterClub,
} from '@basketbam/game';

export { playerTags, teamName } from '@basketbam/game';

/** The first save format (one club, before the shared-world refactor). */
export interface SaveV1 {
  v: 1;
  world: World;
  teamId: string;
  day: number;
  listed: string[];
  myOffers: MyOffer[];
  incoming: IncomingSaved[];
  news: NewsItem[];
  nextId: number;
}

export type Save = WorldSave;

export interface Storage {
  load(): Promise<Save | SaveV1 | null>;
  save(s: Save): Promise<void>;
  clear(): Promise<void>;
}

const LOCAL_USER = 'local';

export function migrateSave(s: Save | SaveV1): Save {
  if (s.v === 2) return s;
  return {
    v: 2,
    world: s.world,
    day: s.day,
    nextId: s.nextId,
    managers: {
      [s.teamId]: { userId: LOCAL_USER, teamId: s.teamId, joinedDay: 0, lastActive: Date.now(), listed: s.listed, myOffers: s.myOffers, incoming: s.incoming, news: s.news },
    },
  };
}

export class GameService {
  private g: GameWorld | null = null;
  /** A world generated for the club picker, not yet saved. */
  private draft: GameWorld | null = null;

  constructor(private readonly storage: Storage) {}

  // ---------- lifecycle ----------

  async hasSave(): Promise<boolean> {
    if (this.g) return true;
    const s = await this.storage.load();
    this.g = s ? new GameWorld(migrateSave(s)) : null;
    if (this.g && !this.g.clubOf(LOCAL_USER)) this.g = null;
    return this.g !== null;
  }

  serverInfo(): ServerInfo {
    return { mode: 'local', day: this.g?.save.day ?? 0, season: this.g?.world.season ?? 1, nextDayAt: null, managers: 1 };
  }

  /** Make a fresh world and list the clubs a newcomer can take over (lowest tier, as planned). */
  starterClubs(seed?: number): StarterClub[] {
    this.draft = GameWorld.create(seed ?? Math.floor(Math.random() * 1e9), 3);
    return this.draft.freeClubs();
  }

  async startGame(teamId: string, branding: { name: string; abbrev: string; color: string }): Promise<ActionResult> {
    const g = this.draft;
    if (!g) return { ok: false, reason: 'noWorld' };
    const res = g.join(LOCAL_USER, teamId, branding);
    if (!res.ok) return res;
    this.g = g;
    this.draft = null;
    await this.persist();
    return { ok: true };
  }

  async resetGame(): Promise<void> {
    this.g = null;
    await this.storage.clear();
  }

  private async persist(): Promise<void> {
    if (this.g) await this.storage.save(this.g.save);
  }

  private get c(): ClubSession {
    const id = this.g?.clubOf(LOCAL_USER);
    if (!this.g || !id) throw new Error('no game');
    return this.g.session(id);
  }

  private async act(r: ActionResult): Promise<ActionResult> {
    await this.persist();
    return r;
  }

  // ---------- queries ----------

  overview(): Overview {
    return this.c.overview();
  }
  roster(): RosterDto {
    return this.c.roster();
  }
  player(id: string): PlayerCard | null {
    return this.c.player(id);
  }
  market(f: MarketFilter): MarketDto {
    return this.c.market(f);
  }
  negotiations(): NegotiationsDto {
    return this.c.negotiations();
  }
  offerQuote(playerId: string): OfferQuoteDto | null {
    return this.c.offerQuote(playerId);
  }
  standings(divisionKey?: string): StandingsDto {
    return this.c.standings(divisionKey);
  }
  leagueStats(divisionKey?: string): LeagueStatsDto {
    return this.c.leagueStats(divisionKey);
  }
  extension(playerId: string): ExtensionDto | null {
    return this.c.extension(playerId);
  }

  // ---------- actions ----------

  submitOffer(playerId: string, fee: number, salary: number, years: number, kind: 'transfer' | 'loan' = 'transfer', minMinutes = 0): Promise<ActionResult> {
    return this.act(this.c.submitOffer(playerId, fee, salary, years, kind, minMinutes));
  }
  cancelOffer(id: string): Promise<ActionResult> {
    return this.act(this.c.cancelOffer(id));
  }
  respondIncoming(id: string, accept: boolean): Promise<ActionResult> {
    return this.act(this.c.respondIncoming(id, accept));
  }
  counterOffer(id: string, fee: number): Promise<ActionResult> {
    return this.act(this.c.counterOffer(id, fee));
  }
  toggleListed(playerId: string): Promise<ActionResult> {
    return this.act(this.c.toggleListed(playerId));
  }
  setRotation(ids: string[]): Promise<ActionResult> {
    return this.act(this.c.setRotation(ids));
  }
  setDepth(d: Parameters<ClubSession['setDepth']>[0]): Promise<ActionResult> {
    return this.act(this.c.setDepth(d));
  }
  autoLineup(): Promise<ActionResult> {
    return this.act(this.c.autoLineup());
  }
  setTactics(t: Parameters<ClubSession['setTactics']>[0]): Promise<ActionResult> {
    return this.act(this.c.setTactics(t));
  }
  extend(playerId: string, salary: number, years: number): Promise<ActionResult> {
    return this.act(this.c.extend(playerId, salary, years));
  }
  promoteFromAcademy(playerId: string): Promise<ActionResult> {
    return this.act(this.c.promoteFromAcademy(playerId));
  }

  // ---------- matches, club, training, deals ----------

  schedule(): ScheduleDto {
    return this.c.schedule();
  }
  /** Live games run on the server only; here game days are played at once. */
  liveGame(gameId?: string): LiveGameDto | null {
    return this.c.liveGame(gameId);
  }
  liveBrief(): LiveBrief | null {
    return this.c.liveBrief();
  }
  liveCommand(_gameId: string, _cmd: LiveOrderDto): ActionResult {
    return { ok: false, reason: 'noLiveGame' };
  }
  gameReport(id: string): GameReportDto | null {
    return this.c.gameReport(id);
  }
  club(): ClubDto {
    return this.c.club();
  }
  training(): TrainingDto {
    return this.c.training();
  }
  staffMarket(role: string): StaffMarketDto | null {
    return this.c.staffMarket(role);
  }
  staffExtension(staffId: string): StaffExtensionDto | null {
    return this.c.staffExtension(staffId);
  }
  staffAcademy(): StaffAcademyDto {
    return this.c.staffAcademy();
  }
  staffDeal(staffId: string): StaffDealDto | null {
    return this.c.staffDeal(staffId);
  }
  staffExchange(): StaffExchangeRow[] {
    return this.c.staffExchange();
  }
  staffLoansOut(): StaffLoanOutDto[] {
    return this.c.staffLoansOut();
  }
  loans(): LoanDto[] {
    return this.c.loans();
  }
  contracts(): ContractsDto {
    return this.c.contracts();
  }
  setLetGo(playerId: string, on: boolean): Promise<ActionResult> {
    return this.act(this.c.setLetGo(playerId, on));
  }
  loanReport(playerId: string): LoanReportDto | null {
    return this.c.loanReport(playerId);
  }
  loanMarket(f: Parameters<ClubSession['loanMarket']>[0]): LoanMarketDto {
    return this.c.loanMarket(f);
  }
  loanListings(): LoanListingDto[] {
    return this.c.loanListings();
  }
  setLoanListed(playerId: string, minMinutes: number | null): Promise<ActionResult> {
    return this.act(this.c.setLoanListed(playerId, minMinutes));
  }
  recallLoan(playerId: string): Promise<ActionResult> {
    return this.act(this.c.recallLoan(playerId));
  }
  youth(): YouthDto {
    return this.c.youth();
  }
  opponentReport(): OpponentReportDto | null {
    return this.c.opponentReport();
  }
  setGamePlan(plan: GamePlanDto | null): Promise<ActionResult> {
    return this.act(this.c.setGamePlan(plan));
  }
  scout(f: ScoutSearchFilter): ScoutDto {
    return this.c.scout(f);
  }
  scoutReport(playerId: string): ScoutReportDto | null {
    return this.c.scoutReport(playerId);
  }
  scoutFollow(playerId: string, on: boolean): Promise<ActionResult> {
    return this.act(this.c.scoutFollow(playerId, on));
  }
  setSecondTeam(playerId: string, on: boolean): Promise<ActionResult> {
    return this.act(this.c.setSecondTeam(playerId, on));
  }
  press(): PressDto | null {
    return this.c.press();
  }
  pressAnswer(questionId: number, tone: string): Promise<ActionResult> {
    return this.act(this.c.pressAnswer(questionId, tone));
  }
  pressSkip(): Promise<ActionResult> {
    return this.act(this.c.pressSkip());
  }
  locker(): LockerDto {
    return this.c.locker();
  }
  lockerChoice(eventId: number, choice: string): Promise<ActionResult> {
    return this.act(this.c.lockerChoice(eventId, choice));
  }
  fame(): FameDto {
    return this.c.fame();
  }
  retireJersey(playerId: string): Promise<ActionResult> {
    return this.act(this.c.retireJersey(playerId));
  }
  legendNight(): Promise<ActionResult> {
    return this.act(this.c.legendNight());
  }
  hireLegend(playerId: string): Promise<ActionResult> {
    return this.act(this.c.hireLegend(playerId));
  }
  honours(divisionKey?: string): HonoursDto {
    return this.c.honours(divisionKey);
  }
  setJersey(design: JerseyDesign): Promise<ActionResult> {
    return this.act(this.c.setJersey(design));
  }
  setCaptain(playerId: string): Promise<ActionResult> {
    return this.act(this.c.setCaptain(playerId));
  }
  receivedHumanOffers(): HumanOfferDto[] {
    return this.c.receivedHumanOffers();
  }
  respondHumanOffer(id: string, accept: boolean): Promise<ActionResult> {
    return this.act(this.c.respondHumanOffer(id, accept));
  }
  releasePlayer(playerId: string): Promise<ActionResult> {
    return this.act(this.c.releasePlayer(playerId));
  }
  setTicketPrice(price: number): Promise<ActionResult> {
    return this.act(this.c.setTicketPrice(price));
  }
  expandArena(): Promise<ActionResult> {
    return this.act(this.c.expandArena());
  }
  upgradeAcademy(): Promise<ActionResult> {
    return this.act(this.c.upgradeAcademy());
  }
  chooseSponsor(slot: string, index: number): Promise<ActionResult> {
    return this.act(this.c.chooseSponsor(slot, index));
  }
  setTraining(load: string, focus: string): Promise<ActionResult> {
    return this.act(this.c.setTraining(load, focus));
  }
  upgradeFacility(): Promise<ActionResult> {
    return this.act(this.c.upgradeFacility());
  }
  hireStaff(staffId: string): Promise<ActionResult> {
    return this.act(this.c.hireStaff(staffId));
  }
  fireStaff(staffId: string): Promise<ActionResult> {
    return this.act(this.c.fireStaff(staffId));
  }
  setPlayerTraining(playerId: string, load: string, focus: string): Promise<ActionResult> {
    return this.act(this.c.setPlayerTraining(playerId, load, focus));
  }
  applyAdvice(playerId: string): Promise<ActionResult> {
    return this.act(this.c.applyAdvice(playerId));
  }
  staffLicence(staffId: string): Promise<ActionResult> {
    return this.act(this.c.staffLicence(staffId));
  }
  setMentor(menteeId: string, mentorId: string): Promise<ActionResult> {
    return this.act(this.c.setMentor(menteeId, mentorId));
  }
  retrainPosition(playerId: string, to: string): Promise<ActionResult> {
    return this.act(this.c.retrainPosition(playerId, to));
  }
  trainingCamp(level: number): Promise<ActionResult> {
    return this.act(this.c.trainingCamp(level));
  }
  setStaffListed(staffId: string, fee: number): Promise<ActionResult> {
    return this.act(this.c.setStaffListed(staffId, fee));
  }
  respondStaffBid(bidId: string, accept: boolean): Promise<ActionResult> {
    return this.act(this.c.respondStaffBid(bidId, accept));
  }
  setStaffLoanListed(staffId: string, on: boolean): Promise<ActionResult> {
    return this.act(this.c.setStaffLoanListed(staffId, on));
  }
  recallStaff(staffId: string): Promise<ActionResult> {
    return this.act(this.c.recallStaff(staffId));
  }
  borrowStaff(staffId: string): Promise<ActionResult> {
    return this.act(this.c.borrowStaff(staffId));
  }
  buyStaff(staffId: string): Promise<ActionResult> {
    return this.act(this.c.buyStaff(staffId));
  }
  hireTrainee(staffId: string): Promise<ActionResult> {
    return this.act(this.c.hireTrainee(staffId));
  }
  promoteTrainee(staffId: string): Promise<ActionResult> {
    return this.act(this.c.promoteTrainee(staffId));
  }
  releaseTrainee(staffId: string): Promise<ActionResult> {
    return this.act(this.c.releaseTrainee(staffId));
  }
  extendStaff(staffId: string, salary: number, years: number): Promise<ActionResult> {
    return this.act(this.c.extendStaff(staffId, salary, years));
  }
  staffCourse(staffId: string): Promise<ActionResult> {
    return this.act(this.c.staffCourse(staffId));
  }

  /** Play one game day for the whole world (or close the season when everything is played). */
  async playDay(): Promise<DayReport> {
    const g = this.g;
    const id = g?.clubOf(LOCAL_USER);
    if (!g || !id) throw new Error('no game');
    const r = g.playDay();
    await this.persist();
    return r.reports[id] ?? { played: r.played, seasonEnded: r.seasonEnded, news: [], myGame: null };
  }
}
