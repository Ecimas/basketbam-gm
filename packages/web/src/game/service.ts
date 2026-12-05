/**
 * The local game "server": owns the world, the person's club and their
 * pending actions, and turns engine state into plain DTOs for the UI.
 * Runs inside a Web Worker in the browser and directly in tests.
 * Later the same methods can sit behind a real server API.
 */
import {
  ATTRIBUTE_GROUPS,
  POSITIONS,
  RULES,
  Rng,
  acceptIncomingOffer,
  aiAskingFee,
  aiOffersForPlayers,
  autoRotation,
  createWorld,
  efficiency,
  extendContract,
  extensionQuote,
  finishWorldSeason,
  playWorldDay,
  rosterOf,
  academyOf,
  salaryDemand,
  preferredYears,
  scoutedPotential,
  sortedStandings,
  takeOverTeam,
  teamStrength,
  wageBudget,
  payroll,
  withMarketView,
  resolveHumanOffer,
  precheckOffer,
  fairSalary,
  type AttributeKey,
  type League,
  type Player,
  type Tactics,
  type Team,
  type World,
} from '@basketbam/engine';
import type {
  ActionResult,
  DayReport,
  Decision,
  DivisionRef,
  ExtensionDto,
  GameResultDto,
  MarketDto,
  MarketFilter,
  MarketRow,
  NewsItem,
  OfferQuoteDto,
  Overview,
  PlayerCard,
  PlayerRow,
  RosterDto,
  StandingRow,
  StandingsDto,
  StarterClub,
  TeamRef,
} from './dto';

export interface MyOffer {
  id: string;
  playerId: string;
  fee: number;
  salary: number;
  years: number;
  day: number;
}

export interface IncomingSaved {
  id: string;
  playerId: string;
  buyerId: string;
  fee: number;
  expiresDay: number;
}

export interface Save {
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

export interface Storage {
  load(): Promise<Save | null>;
  save(s: Save): Promise<void>;
  clear(): Promise<void>;
}

/** Days an AI offer for one of your players stays open. */
const INCOMING_DAYS = 2;
const NEWS_KEEP = 40;

export class GameService {
  private s: Save | null = null;
  /** A world generated for the club picker, not yet saved. */
  private draft: World | null = null;

  constructor(private readonly storage: Storage) {}

  // ---------- lifecycle ----------

  async hasSave(): Promise<boolean> {
    if (this.s) return true;
    this.s = await this.storage.load();
    return this.s !== null;
  }

  /** Make a fresh world and list the clubs a newcomer can take over (lowest tier, as planned). */
  starterClubs(seed?: number): StarterClub[] {
    const world = createWorld(seed ?? Math.floor(Math.random() * 1e9), 3);
    this.draft = world;
    const bottom = Math.max(...world.divisions.map((d) => d.tier));
    const out: StarterClub[] = [];
    for (const d of world.divisions.filter((x) => x.tier === bottom)) {
      for (const t of d.league.teams) {
        out.push({ id: t.id, name: `${t.city} ${t.name}`, division: { key: d.league.id, tier: d.tier, index: d.index }, strength: round1(teamStrength(d.league, t)), cash: t.finances.cash, fans: t.finances.fans });
      }
    }
    return out.sort((a, b) => a.division.index - b.division.index || b.strength - a.strength);
  }

  async startGame(teamId: string, branding: { name: string; abbrev: string; color: string }): Promise<ActionResult> {
    const world = this.draft;
    if (!world) return { ok: false, reason: 'noWorld' };
    const lg = leagueOfTeam(world, teamId);
    if (!lg) return { ok: false, reason: 'noTeam' };
    const name = branding.name.trim();
    if (name.length < 2) return { ok: false, reason: 'nameShort' };
    const team = takeOverTeam(lg, teamId, 'local', { name, abbrev: branding.abbrev || name.slice(0, 3), colors: [branding.color, '#FFFFFF'], city: '' });
    // takeOverTeam keeps the city; a person's club shows only its own name.
    team.city = '';
    autoRotation(lg, team);
    this.s = { v: 1, world, teamId, day: 0, listed: [], myOffers: [], incoming: [], news: [], nextId: 1 };
    this.draft = null;
    await this.persist();
    return { ok: true };
  }

  async resetGame(): Promise<void> {
    this.s = null;
    await this.storage.clear();
  }

  private async persist(): Promise<void> {
    if (this.s) await this.storage.save(this.s);
  }

  private get save(): Save {
    if (!this.s) throw new Error('no game');
    return this.s;
  }

  private get myLeague(): League {
    const lg = leagueOfTeam(this.save.world, this.save.teamId);
    if (!lg) throw new Error('team lost');
    return lg;
  }

  private get myTeam(): Team {
    return this.myLeague.teams.find((t) => t.id === this.save.teamId) as Team;
  }

  private rng(): Rng {
    return new Rng(this.save.world.rng);
  }

  private addNews(kind: NewsItem['kind'], params: NewsItem['params']): NewsItem {
    const n: NewsItem = { id: this.save.nextId++, day: this.save.day, kind, params };
    this.save.news.unshift(n);
    this.save.news.length = Math.min(this.save.news.length, NEWS_KEEP);
    return n;
  }

  // ---------- helpers ----------

  private teamRef(t: Team): TeamRef {
    return { id: t.id, name: teamName(t), abbrev: t.abbrev, colors: t.colors, isMine: t.id === this.save.teamId };
  }

  private findTeam(id: string): Team | undefined {
    for (const d of this.save.world.divisions) {
      const t = d.league.teams.find((x) => x.id === id);
      if (t) return t;
    }
    return undefined;
  }

  private findPlayer(id: string): { p: Player; lg: League } | null {
    for (const d of this.save.world.divisions) {
      const p = d.league.players[id];
      if (p) return { p, lg: d.league };
    }
    return null;
  }

  private divRef(lg: League): DivisionRef {
    const d = this.save.world.divisions.find((x) => x.league === lg);
    return { key: lg.id, tier: d?.tier ?? 0, index: d?.index ?? 0 };
  }

  private row(p: Player): PlayerRow {
    const mine = this.myTeam;
    const own = p.teamId === mine.id;
    let lo = p.ovr;
    let hi = p.ovr;
    if (p.age < 27) {
      const est = scoutedPotential(mine, p);
      const r = own ? 3 : 6;
      lo = Math.max(p.ovr, est - r);
      hi = Math.min(99, Math.max(lo, est + r));
    }
    const gp = p.stats.gp;
    return {
      id: p.id,
      name: `${p.firstName} ${p.lastName}`,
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
      listed: this.save.listed.includes(p.id),
      ppg: gp ? round1(p.stats.pts / gp) : 0,
      eff: gp ? round1(efficiency(p.stats) / gp) : 0,
      gp,
    };
  }

  private marketRow(p: Player, lg: League): MarketRow {
    const owner = p.teamId ? lg.teams.find((t) => t.id === p.teamId) ?? null : null;
    const d = this.save.world.divisions.find((x) => x.league === lg);
    return {
      ...this.row(p),
      team: owner ? this.teamRef(owner) : null,
      divisionTier: owner ? d?.tier ?? null : null,
      askingFee: owner?.id === this.save.teamId ? null : aiAskingFee(lg, p),
      salaryDemand: salaryDemand(p),
      pendingOffer: this.save.myOffers.some((o) => o.playerId === p.id),
    };
  }

  private totalRounds(lg: League): number {
    let max = -1;
    for (const g of lg.schedule) if (!g.playoff && g.round > max) max = g.round;
    return max + 1;
  }

  private standingRows(lg: League): StandingRow[] {
    const world = this.save.world;
    const d = world.divisions.find((x) => x.league === lg);
    const tier = d?.tier ?? 0;
    const maxTier = Math.max(...world.divisions.map((x) => x.tier));
    const rows = sortedStandings(lg);
    const n = rows.length;
    const down = tier < maxTier ? world.config.relegated : 0;
    return rows.map((r, i) => {
      const t = lg.teams.find((x) => x.id === r.teamId) as Team;
      let zone: StandingRow['zone'] = null;
      if (tier > 0 && i === 0) zone = 'up';
      else if (tier === 0 && i < lg.config.playoffTeams) zone = 'playoff';
      if (i >= n - down) zone = 'down';
      return { rank: i + 1, team: this.teamRef(t), w: r.w, l: r.l, diff: r.pf - r.pa, zone };
    });
  }

  private myResults(lg: League, limit: number): GameResultDto[] {
    const me = this.save.teamId;
    const games = lg.schedule.filter((g) => g.result && (g.homeId === me || g.awayId === me));
    return games.slice(-limit).map((g) => this.resultDto(lg, g.homeId === me, g.result!.homeScore, g.result!.awayScore, g.homeId === me ? g.awayId : g.homeId));
  }

  private resultDto(lg: League, home: boolean, hs: number, as: number, oppId: string): GameResultDto {
    const my = home ? hs : as;
    const opp = home ? as : hs;
    const t = lg.teams.find((x) => x.id === oppId) ?? this.findTeam(oppId);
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
    const rows = this.standingRows(lg);
    const myRank = rows.findIndex((r) => r.team.id === me) + 1;
    const tier = this.divRef(lg).tier;
    const maxTier = Math.max(...this.save.world.divisions.map((x) => x.tier));
    return {
      team: this.teamRef(team),
      division: this.divRef(lg),
      season: lg.season,
      day: this.save.day,
      round: lg.round,
      totalRounds: this.totalRounds(lg),
      phase: lg.phase,
      nextGame,
      decisions: this.decisions(),
      standings: rows.slice(Math.max(0, Math.min(rows.length - 3, myRank - 2)), Math.max(0, Math.min(rows.length - 3, myRank - 2)) + 3),
      myRank,
      groupSize: rows.length,
      relegated: tier < maxTier ? this.save.world.config.relegated : 0,
      canPromote: tier > 0,
      canRelegate: tier < maxTier,
      lastResults: this.myResults(lg, 5),
      cash: team.finances.cash,
      payroll: payroll(lg, me),
      wageBudget: wageBudget(team),
      fans: Math.round(team.finances.fans),
      followers: Math.round(team.finances.followers),
      mood: Math.round(team.finances.mood),
      news: this.save.news.slice(0, 6),
    };
  }

  private decisions(): Decision[] {
    const lg = this.myLeague;
    const out: Decision[] = [];
    for (const o of this.save.incoming) {
      const p = lg.players[o.playerId];
      const buyer = this.findTeam(o.buyerId);
      if (!p || !buyer) continue;
      out.push({ kind: 'incoming', id: o.id, playerId: p.id, playerName: fullName(p), teamName: teamName(buyer), fee: o.fee, expiresInDays: Math.max(0, o.expiresDay - this.save.day) });
    }
    const late = lg.phase !== 'regular' || lg.round >= this.totalRounds(lg) / 2;
    if (late) {
      for (const p of rosterOf(lg, this.save.teamId)) {
        if ((p.contract?.yearsLeft ?? 0) <= 1) out.push({ kind: 'expiring', id: `x${p.id}`, playerId: p.id, playerName: fullName(p) });
      }
    }
    for (const p of academyOf(lg, this.save.teamId)) {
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
      rotation: roster.map((p) => this.row(p)),
      academy: academyOf(lg, team.id)
        .sort((a, b) => b.ovr - a.ovr)
        .map((p) => this.row(p)),
      tactics: team.tactics,
      rosterMin: RULES.rosterMin,
      rosterMax: RULES.rosterMax,
    };
  }

  player(id: string): PlayerCard | null {
    const found = this.findPlayer(id);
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
    const allTeams = this.save.world.divisions.flatMap((d) => d.league.teams);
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
      },
      history: p.history.slice(-6).map((h) => {
        const t = allTeams.find((x) => x.id === h.teamId);
        return { season: h.season, ovr: Math.round(h.ovr), teamName: t ? teamName(t) : '—', gp: h.stats.gp, ppg: h.stats.gp ? round1(h.stats.pts / h.stats.gp) : 0 };
      }),
      isMine: p.teamId === this.save.teamId,
      pendingOfferId: this.save.myOffers.find((o) => o.playerId === p.id)?.id ?? null,
    };
  }

  market(f: MarketFilter): MarketDto {
    const me = this.save.teamId;
    const cands: { p: Player; lg: League }[] = [];
    for (const d of this.save.world.divisions) {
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
      if (f.sort === 'pot') return -scoutedPotential(mine, x.p);
      if (f.sort === 'age') return x.p.age;
      return x.p.marketValue;
    };
    cands.sort((a, b) => key(a) - key(b) || b.p.ovr - a.p.ovr);
    const rows: MarketRow[] = [];
    for (const c of cands) {
      if (rows.length >= 40) break;
      const r = this.marketRow(c.p, c.lg);
      if (r.askingFee === null) continue;
      if (f.maxFee !== null && r.askingFee > f.maxFee) continue;
      rows.push(r);
    }
    const myOffers = this.save.myOffers.flatMap((o) => {
      const found = this.findPlayer(o.playerId);
      return found ? [{ id: o.id, player: this.marketRow(found.p, found.lg), fee: o.fee, salary: o.salary, years: o.years }] : [];
    });
    return { rows, myOffers, total: cands.length };
  }

  offerQuote(playerId: string): OfferQuoteDto | null {
    const found = this.findPlayer(playerId);
    if (!found) return null;
    const { p, lg } = found;
    const team = this.myTeam;
    const budget = wageBudget(team);
    const pay = payroll(this.myLeague, team.id);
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
      rosterFull: rosterOf(this.myLeague, team.id).length >= RULES.rosterMax,
    };
  }

  standings(divisionKey?: string): StandingsDto {
    const world = this.save.world;
    const d = world.divisions.find((x) => x.league.id === divisionKey) ?? world.divisions.find((x) => x.league === this.myLeague)!;
    return {
      division: { key: d.league.id, tier: d.tier, index: d.index },
      divisions: world.divisions.map((x) => ({ key: x.league.id, tier: x.tier, index: x.index })),
      rows: this.standingRows(d.league),
      round: d.league.round,
      totalRounds: this.totalRounds(d.league),
    };
  }

  extension(playerId: string): ExtensionDto | null {
    const lg = this.myLeague;
    const p = lg.players[playerId];
    if (!p || p.teamId !== this.save.teamId || p.status !== 'roster') return null;
    const q = extensionQuote(lg, this.save.teamId, playerId);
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

  async submitOffer(playerId: string, fee: number, salary: number, years: number): Promise<ActionResult> {
    const found = this.findPlayer(playerId);
    if (!found) return { ok: false, reason: 'gone' };
    if (this.save.myOffers.some((o) => o.playerId === playerId)) return { ok: false, reason: 'duplicate' };
    const lg = this.myLeague;
    // Budget checks run against the person's own division books.
    const pre = precheckOffer(withPlayer(lg, found.p), this.save.teamId, playerId, { fee, salary, years });
    if (!pre.ok) return { ok: false, reason: pre.reason };
    const committed = this.save.myOffers.reduce((s, o) => s + o.fee, 0);
    if (committed + fee > this.myTeam.finances.cash) return { ok: false, reason: 'cash' };
    this.save.myOffers.push({ id: `o${this.save.nextId++}`, playerId, fee: Math.round(fee), salary: Math.round(salary), years, day: this.save.day });
    await this.persist();
    return { ok: true };
  }

  async cancelOffer(id: string): Promise<ActionResult> {
    this.save.myOffers = this.save.myOffers.filter((o) => o.id !== id);
    await this.persist();
    return { ok: true };
  }

  async respondIncoming(id: string, accept: boolean): Promise<ActionResult> {
    const o = this.save.incoming.find((x) => x.id === id);
    if (!o) return { ok: false, reason: 'gone' };
    this.save.incoming = this.save.incoming.filter((x) => x.id !== id);
    if (!accept) {
      await this.persist();
      return { ok: true };
    }
    const lg = this.myLeague;
    const p = lg.players[o.playerId];
    if (!p) return { ok: false, reason: 'gone' };
    if (p.status === 'roster' && rosterOf(lg, this.save.teamId).length <= RULES.rosterMin) {
      this.save.incoming.push(o);
      return { ok: false, reason: 'rosterMin' };
    }
    const buyer = this.findTeam(o.buyerId);
    const name = fullName(p);
    const ok = withMarketView(this.save.world, (view) => acceptIncomingOffer(view, { playerId: o.playerId, buyerId: o.buyerId, fee: o.fee }, this.rng()));
    if (ok) {
      this.save.listed = this.save.listed.filter((x) => x !== o.playerId);
      this.save.incoming = this.save.incoming.filter((x) => x.playerId !== o.playerId);
      this.addNews('sold', { player: name, team: buyer ? teamName(buyer) : '?', fee: o.fee });
    } else {
      this.addNews('saleFailed', { player: name, team: buyer ? teamName(buyer) : '?' });
    }
    await this.persist();
    return ok ? { ok: true } : { ok: false, reason: 'playerRefused' };
  }

  async toggleListed(playerId: string): Promise<ActionResult> {
    const p = this.myLeague.players[playerId];
    if (!p || p.teamId !== this.save.teamId) return { ok: false, reason: 'gone' };
    const l = this.save.listed;
    this.save.listed = l.includes(playerId) ? l.filter((x) => x !== playerId) : [...l, playerId];
    await this.persist();
    return { ok: true };
  }

  async setRotation(ids: string[]): Promise<ActionResult> {
    const team = this.myTeam;
    const roster = new Set(rosterOf(this.myLeague, team.id).map((p) => p.id));
    const clean = ids.filter((id) => roster.has(id));
    for (const id of roster) if (!clean.includes(id)) clean.push(id);
    team.rotation = clean;
    await this.persist();
    return { ok: true };
  }

  async autoLineup(): Promise<ActionResult> {
    autoRotation(this.myLeague, this.myTeam);
    await this.persist();
    return { ok: true };
  }

  async setTactics(t: Tactics): Promise<ActionResult> {
    this.myTeam.tactics = { ...t };
    await this.persist();
    return { ok: true };
  }

  async extend(playerId: string, salary: number, years: number): Promise<ActionResult> {
    const lg = this.myLeague;
    const p = lg.players[playerId];
    if (!p) return { ok: false, reason: 'gone' };
    const res = extendContract(lg, this.save.teamId, playerId, salary, years, this.rng());
    if (res.ok) this.addNews('extended', { player: fullName(p), salary: Math.round(salary), years });
    else if (res.reason === 'playerRefused') this.addNews('extensionRefused', { player: fullName(p) });
    await this.persist();
    return res.ok ? { ok: true } : { ok: false, reason: res.reason };
  }

  async promoteFromAcademy(playerId: string): Promise<ActionResult> {
    const lg = this.myLeague;
    const p = lg.players[playerId];
    if (!p || p.teamId !== this.save.teamId || p.status !== 'academy') return { ok: false, reason: 'gone' };
    if (rosterOf(lg, this.save.teamId).length >= RULES.rosterMax) return { ok: false, reason: 'rosterFull' };
    p.status = 'roster';
    p.contract = { salary: Math.max(30_000, fairSalary(p.ovr, p.age)), yearsLeft: 3 };
    this.myTeam.rotation.push(p.id);
    await this.persist();
    return { ok: true };
  }

  /** Play one game day for the whole world (or close the season when everything is played). */
  async playDay(): Promise<DayReport> {
    const s = this.save;
    const world = s.world;
    const me = s.teamId;
    const before = this.myLeague;
    const playedBefore = new Set(before.schedule.filter((g) => g.result).map((g) => g.id));
    const rosterBefore = new Map(rosterOf(before, me).map((p) => [p.id, fullName(p)]));
    const fresh: NewsItem[] = [];

    const played = playWorldDay(world);
    let seasonEnded = false;
    let myGame: GameResultDto | null = null;
    if (played) {
      const lg = this.myLeague;
      const g = lg.schedule.find((x) => x.result && !playedBefore.has(x.id) && (x.homeId === me || x.awayId === me));
      if (g?.result) myGame = this.resultDto(lg, g.homeId === me, g.result.homeScore, g.result.awayScore, g.homeId === me ? g.awayId : g.homeId);
    } else {
      const fromDiv = this.divRef(before);
      const rows = this.standingRows(before);
      const rank = rows.findIndex((r) => r.team.id === me) + 1;
      const season = before.season;
      const report = finishWorldSeason(world);
      seasonEnded = true;
      fresh.push(this.addNews('seasonEnd', { season, rank, tier: fromDiv.tier, index: fromDiv.index }));
      const mv = report.movements.find((m) => m.teamId === me);
      if (mv) {
        const to = this.divRef(this.myLeague);
        fresh.push(this.addNews(mv.kind === 'promoted' ? 'promoted' : 'relegated', { tier: to.tier, index: to.index }));
      }
      const now = new Set(rosterOf(this.myLeague, me).map((p) => p.id));
      for (const [id, name] of rosterBefore) {
        const p = this.findPlayer(id)?.p;
        if (!now.has(id) && (!p || p.teamId !== me)) fresh.push(this.addNews('contractEnded', { player: name }));
      }
      s.listed = s.listed.filter((id) => now.has(id));
      if (this.myTeam.rotation.length === 0) autoRotation(this.myLeague, this.myTeam);
    }
    s.day += 1;

    // Offers made before today are answered now (the club "answers within a day").
    const due = s.myOffers.filter((o) => o.day < s.day);
    s.myOffers = s.myOffers.filter((o) => o.day >= s.day);
    for (const o of due) {
      const found = this.findPlayer(o.playerId);
      if (!found) continue;
      const name = fullName(found.p);
      const fromTeam = found.p.teamId ? this.findTeam(found.p.teamId) : undefined;
      const res = withMarketView(world, (view) => resolveHumanOffer(view, me, o.playerId, { fee: o.fee, salary: o.salary, years: o.years }, this.rng()));
      if (res.ok) {
        fresh.push(this.addNews('offerAccepted', { player: name, team: fromTeam ? teamName(fromTeam) : '', fee: o.fee }));
      } else {
        fresh.push(this.addNews('offerRejected', { player: name, team: fromTeam ? teamName(fromTeam) : '', reason: res.reason }));
      }
    }

    // AI interest in the person's players.
    s.incoming = s.incoming.filter((o) => o.expiresDay > s.day && this.myLeague.players[o.playerId]?.teamId === me);
    const listed = new Set(s.listed);
    const offers = withMarketView(world, (view) => aiOffersForPlayers(view, me, listed, this.rng(), 2));
    for (const o of offers) {
      if (s.incoming.some((x) => x.playerId === o.playerId && x.buyerId === o.buyerId)) continue;
      s.incoming.push({ id: `i${s.nextId++}`, playerId: o.playerId, buyerId: o.buyerId, fee: o.fee, expiresDay: s.day + INCOMING_DAYS });
    }

    await this.persist();
    return { played, seasonEnded, news: fresh, myGame };
  }
}

// ---------- pure helpers ----------

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

function fullName(p: Player): string {
  return `${p.firstName} ${p.lastName}`;
}

/** AI clubs show "City Name"; a person's club shows only the name they chose. */
export function teamName(t: Team): string {
  return t.city ? `${t.city} ${t.name}` : t.name;
}

function leagueOfTeam(world: World, teamId: string): League | undefined {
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

export { POSITIONS };
