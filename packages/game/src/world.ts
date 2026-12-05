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
  ATTRIBUTE_GROUPS,
  RULES,
  Rng,
  academyOf,
  acceptIncomingOffer,
  aiAskingFee,
  aiOffersForPlayers,
  autoRotation,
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
  salaryDemand,
  scoutedPotential,
  sortedStandings,
  takeOverTeam,
  teamStrength,
  wageBudget,
  withMarketView,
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
} from './dto.js';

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
}

export interface WorldSave {
  v: 2;
  world: World;
  /** Game days played in this world. */
  day: number;
  /** Keyed by team id. */
  managers: Record<string, ManagerState>;
  nextId: number;
}

export interface Branding {
  name: string;
  abbrev: string;
  color: string;
}

/** Days an AI offer for one of your players stays open. */
const INCOMING_DAYS = 2;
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
    autoRotation(lg, team);
    this.save.managers[teamId] = { userId, teamId, joinedDay: this.save.day, lastActive: now, listed: [], myOffers: [], incoming: [], news: [] };
    return { ok: true };
  }

  /** The person leaves: the club goes back to the AI and becomes free for someone else. */
  leave(userId: string): ActionResult {
    const teamId = this.clubOf(userId);
    if (!teamId) return { ok: false, reason: 'noClub' };
    const lg = leagueOfTeam(this.world, teamId);
    if (lg) {
      const team = releaseToAi(lg, teamId);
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
          },
        ];
      }),
    );

    const played = playWorldDay(world);
    let seasonEnded = false;
    if (played) {
      for (const c of sessions) {
        const me = c.teamId;
        const lg = c.myLeague;
        const was = before.get(me)!.playedIds;
        const g = lg.schedule.find((x) => x.result && !was.has(x.id) && (x.homeId === me || x.awayId === me));
        myGame.set(me, g?.result ? c.resultDto(lg, g.homeId === me, g.result.homeScore, g.result.awayScore, g.homeId === me ? g.awayId : g.homeId) : null);
      }
    } else {
      const report = finishWorldSeason(world);
      seasonEnded = true;
      for (const c of sessions) {
        const me = c.teamId;
        const b = before.get(me)!;
        fresh.get(me)!.push(c.addNews('seasonEnd', { season: b.season, rank: b.rank, tier: b.div.tier, index: b.div.index }));
        const mv = report.movements.find((x) => x.teamId === me);
        if (mv) {
          const to = c.divRef(c.myLeague);
          fresh.get(me)!.push(c.addNews(mv.kind === 'promoted' ? 'promoted' : 'relegated', { tier: to.tier, index: to.index }));
        }
        const now = new Set(rosterOf(c.myLeague, me).map((p) => p.id));
        for (const [id, name] of b.roster) {
          const p = this.findPlayer(id)?.p;
          if (!now.has(id) && (!p || p.teamId !== me)) fresh.get(me)!.push(c.addNews('contractEnded', { player: name }));
        }
        c.m.listed = c.m.listed.filter((id) => now.has(id));
        if (c.myTeam.rotation.length === 0) autoRotation(c.myLeague, c.myTeam);
      }
    }
    s.day += 1;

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
      if (fromTeam && fromTeam.controller !== 'ai') res = { ok: false, reason: 'humanOwner' };
      else res = withMarketView(world, (view) => resolveHumanOffer(view, m.teamId, o.playerId, { fee: o.fee, salary: o.salary, years: o.years }, this.rng()));
      if (res.ok) {
        fresh.get(m.teamId)!.push(c.addNews('offerAccepted', { player: name, team: fromTeam ? teamName(fromTeam) : '', fee: o.fee }));
      } else {
        fresh.get(m.teamId)!.push(c.addNews('offerRejected', { player: name, team: fromTeam ? teamName(fromTeam) : '', reason: res.reason ?? 'rejected' }));
      }
    }

    // AI interest in people's players.
    for (const m of managers) {
      const c = new ClubSession(this, m);
      m.incoming = m.incoming.filter((o) => o.expiresDay > s.day && c.myLeague.players[o.playerId]?.teamId === m.teamId);
      const listed = new Set(m.listed);
      const offers = withMarketView(world, (view) => aiOffersForPlayers(view, m.teamId, listed, this.rng(), 2));
      for (const o of offers) {
        if (m.incoming.some((x) => x.playerId === o.playerId && x.buyerId === o.buyerId)) continue;
        m.incoming.push({ id: `i${s.nextId++}`, playerId: o.playerId, buyerId: o.buyerId, fee: o.fee, expiresDay: s.day + INCOMING_DAYS });
      }
    }

    const reports: Record<string, DayReport> = {};
    for (const m of managers) reports[m.teamId] = { played, seasonEnded, news: fresh.get(m.teamId) ?? [], myGame: myGame.get(m.teamId) ?? null };
    return { played, seasonEnded, reports };
  }

  // ---------- shared helpers ----------

  rng(): Rng {
    return new Rng(this.world.rng);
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
    return { id: t.id, name: teamName(t), abbrev: t.abbrev, colors: t.colors, isMine: t.id === this.m.teamId };
  }

  divRef(lg: League): DivisionRef {
    const d = this.world.divisions.find((x) => x.league === lg);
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
      askingFee: owner?.id === this.m.teamId ? null : aiAskingFee(lg, p),
      salaryDemand: salaryDemand(p),
      pendingOffer: this.m.myOffers.some((o) => o.playerId === p.id),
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
      if (tier > 0 && i === 0) zone = 'up';
      else if (tier === 0 && i < lg.config.playoffTeams) zone = 'playoff';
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
      nextGame,
      decisions: this.decisions(),
      standings: rows.slice(from, from + 3),
      myRank,
      groupSize: rows.length,
      relegated: tier < maxTier ? this.world.config.relegated : 0,
      canPromote: tier > 0,
      canRelegate: tier < maxTier,
      lastResults: this.myResults(lg, 5),
      cash: team.finances.cash,
      payroll: payroll(lg, me),
      wageBudget: wageBudget(team),
      fans: Math.round(team.finances.fans),
      followers: Math.round(team.finances.followers),
      mood: Math.round(team.finances.mood),
      news: this.m.news.slice(0, 6),
    };
  }

  private decisions(): Decision[] {
    const lg = this.myLeague;
    const out: Decision[] = [];
    for (const o of this.m.incoming) {
      const p = lg.players[o.playerId];
      const buyer = this.g.findTeam(o.buyerId);
      if (!p || !buyer) continue;
      out.push({ kind: 'incoming', id: o.id, playerId: p.id, playerName: fullName(p), teamName: teamName(buyer), fee: o.fee, expiresInDays: Math.max(0, o.expiresDay - this.g.save.day) });
    }
    const late = lg.phase !== 'regular' || lg.round >= this.totalRounds(lg) / 2;
    if (late) {
      for (const p of rosterOf(lg, this.m.teamId)) {
        if ((p.contract?.yearsLeft ?? 0) <= 1) out.push({ kind: 'expiring', id: `x${p.id}`, playerId: p.id, playerName: fullName(p) });
      }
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
      },
      history: p.history.slice(-6).map((h) => {
        const t = this.g.findTeam(h.teamId ?? '');
        return { season: h.season, ovr: Math.round(h.ovr), teamName: t ? teamName(t) : '—', gp: h.stats.gp, ppg: h.stats.gp ? round1(h.stats.pts / h.stats.gp) : 0 };
      }),
      isMine: p.teamId === this.m.teamId,
      pendingOfferId: this.m.myOffers.find((o) => o.playerId === p.id)?.id ?? null,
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
    const myOffers = this.m.myOffers.flatMap((o) => {
      const found = this.g.findPlayer(o.playerId);
      return found ? [{ id: o.id, player: this.marketRow(found.p, found.lg), fee: o.fee, salary: o.salary, years: o.years }] : [];
    });
    return { rows, myOffers, total: cands.length };
  }

  offerQuote(playerId: string): OfferQuoteDto | null {
    const found = this.g.findPlayer(playerId);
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
    const world = this.world;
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

  submitOffer(playerId: string, fee: number, salary: number, years: number): ActionResult {
    if (![fee, salary, years].every((x) => Number.isFinite(x) && x >= 0)) return { ok: false, reason: 'invalid' };
    const found = this.g.findPlayer(playerId);
    if (!found) return { ok: false, reason: 'gone' };
    if (found.p.teamId === this.m.teamId) return { ok: false, reason: 'own' };
    if (this.m.myOffers.some((o) => o.playerId === playerId)) return { ok: false, reason: 'duplicate' };
    const owner = found.p.teamId ? this.g.findTeam(found.p.teamId) : undefined;
    // Deals between two people need a person-to-person flow (later); for now only AI clubs and free agents.
    if (owner && owner.controller !== 'ai') return { ok: false, reason: 'humanOwner' };
    const lg = this.myLeague;
    // Budget checks run against the person's own division books.
    const pre = precheckOffer(withPlayer(lg, found.p), this.m.teamId, playerId, { fee, salary, years });
    if (!pre.ok) return { ok: false, reason: pre.reason };
    const committed = this.m.myOffers.reduce((s, o) => s + o.fee, 0);
    if (committed + fee > this.myTeam.finances.cash) return { ok: false, reason: 'cash' };
    this.m.myOffers.push({ id: `o${this.g.save.nextId++}`, playerId, fee: Math.round(fee), salary: Math.round(salary), years: Math.round(years), day: this.g.save.day });
    return { ok: true };
  }

  cancelOffer(id: string): ActionResult {
    this.m.myOffers = this.m.myOffers.filter((o) => o.id !== id);
    return { ok: true };
  }

  respondIncoming(id: string, accept: boolean): ActionResult {
    const o = this.m.incoming.find((x) => x.id === id);
    if (!o) return { ok: false, reason: 'gone' };
    this.m.incoming = this.m.incoming.filter((x) => x.id !== id);
    if (!accept) return { ok: true };
    const lg = this.myLeague;
    const p = lg.players[o.playerId];
    if (!p) return { ok: false, reason: 'gone' };
    if (p.status === 'roster' && rosterOf(lg, this.m.teamId).length <= RULES.rosterMin) {
      this.m.incoming.push(o);
      return { ok: false, reason: 'rosterMin' };
    }
    const buyer = this.g.findTeam(o.buyerId);
    const name = fullName(p);
    const ok = withMarketView(this.world, (view) => acceptIncomingOffer(view, { playerId: o.playerId, buyerId: o.buyerId, fee: o.fee }, this.g.rng()));
    if (ok) {
      this.m.listed = this.m.listed.filter((x) => x !== o.playerId);
      this.m.incoming = this.m.incoming.filter((x) => x.playerId !== o.playerId);
      this.addNews('sold', { player: name, team: buyer ? teamName(buyer) : '?', fee: o.fee });
    } else {
      this.addNews('saleFailed', { player: name, team: buyer ? teamName(buyer) : '?' });
    }
    return ok ? { ok: true } : { ok: false, reason: 'playerRefused' };
  }

  toggleListed(playerId: string): ActionResult {
    const p = this.myLeague.players[playerId];
    if (!p || p.teamId !== this.m.teamId) return { ok: false, reason: 'gone' };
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
    return { ok: true };
  }

  autoLineup(): ActionResult {
    autoRotation(this.myLeague, this.myTeam);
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

  extend(playerId: string, salary: number, years: number): ActionResult {
    if (![salary, years].every((x) => Number.isFinite(x) && x > 0)) return { ok: false, reason: 'invalid' };
    const lg = this.myLeague;
    const p = lg.players[playerId];
    if (!p || p.teamId !== this.m.teamId) return { ok: false, reason: 'gone' };
    const res = extendContract(lg, this.m.teamId, playerId, salary, Math.round(years), this.g.rng());
    if (res.ok) this.addNews('extended', { player: fullName(p), salary: Math.round(salary), years: Math.round(years) });
    else if (res.reason === 'playerRefused') this.addNews('extensionRefused', { player: fullName(p) });
    return res.ok ? { ok: true } : { ok: false, reason: res.reason };
  }

  promoteFromAcademy(playerId: string): ActionResult {
    const lg = this.myLeague;
    const p = lg.players[playerId];
    if (!p || p.teamId !== this.m.teamId || p.status !== 'academy') return { ok: false, reason: 'gone' };
    if (rosterOf(lg, this.m.teamId).length >= RULES.rosterMax) return { ok: false, reason: 'rosterFull' };
    p.status = 'roster';
    p.contract = { salary: Math.max(30_000, fairSalary(p.ovr, p.age)), yearsLeft: 3 };
    this.myTeam.rotation.push(p.id);
    return { ok: true };
  }
}

/** Query methods a manager may call (read-only). */
export const QUERY_METHODS = ['overview', 'roster', 'player', 'market', 'offerQuote', 'standings', 'extension'] as const;
/** Action methods a manager may call (change the world, so they are saved). */
export const ACTION_METHODS = [
  'submitOffer',
  'cancelOffer',
  'respondIncoming',
  'toggleListed',
  'setRotation',
  'autoLineup',
  'setTactics',
  'extend',
  'promoteFromAcademy',
] as const;
export type QueryMethod = (typeof QUERY_METHODS)[number];
export type ActionMethod = (typeof ACTION_METHODS)[number];

// ---------- pure helpers ----------

function round1(x: number): number {
  return Math.round(x * 10) / 10;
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
