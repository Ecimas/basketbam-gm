import { pir } from '../advanced.js';
import { clamp } from '../rng.js';
import { staffFromRetiredPlayer, type StaffRole } from '../staff.js';
import type { AwardKind, League, Player, Position, ScheduledGame, SeasonSummary, StatLine, Team } from '../types.js';
import type { MatchResult } from '../match/simulate.js';

/*
 * Hall of fame: club history that grows with the career.
 *
 * - Trophy shelf: titles, finals, first places, promotions and players' season awards.
 * - Alumni: every player's career at the club (seasons, games, points, PIR,
 *   trophies won there). Long and successful careers make club legends.
 * - Records: single-game, season and team records of the club and of the
 *   division (league records).
 * - Jersey numbers: every player wears one; a retired number cannot be worn again.
 *
 * Pure bookkeeping: nothing here touches the random numbers or any result.
 */

export type TrophyKind = 'title' | 'final' | 'firstPlace' | 'promoted' | 'award';

export interface Trophy {
  season: number;
  kind: TrophyKind;
  /** Division name at the time. */
  league: string;
  /** Season awards: who won it. */
  award?: AwardKind;
  playerId?: string;
  name?: string;
}

/** A player's career at one club. */
export interface Alumnus {
  name: string;
  position: Position;
  seasons: number;
  first: number;
  last: number;
  gp: number;
  pts: number;
  reb: number;
  ast: number;
  /** Total PIR over his regular-season games here. */
  pir: number;
  /** Titles, promotions and finals won while he played here. */
  trophies: number;
  /** Season awards won while here. */
  awards: number;
  bestOvr: number;
  number?: number;
  /** What kind of coach he would make (worked out from his game). */
  coach?: { role: StaffRole; skill: number; potential: number; reputation: number };
  /** Already joined the club's staff. */
  hired?: boolean;
}

export interface RetiredJersey {
  number: number;
  playerId: string;
  name: string;
  season: number;
}

export interface RecordEntry {
  value: number;
  name: string;
  season: number;
  playerId?: string;
  teamId?: string;
  oppId?: string;
}

export const GAME_RECORDS = ['gamePts', 'gameReb', 'gameAst', 'gameStl', 'gameBlk', 'gamePir'] as const;
export const SEASON_RECORDS = ['seasonPts', 'seasonPpg', 'seasonRpg', 'seasonApg'] as const;
export const TEAM_RECORDS = ['teamPts', 'teamMargin', 'teamWins'] as const;
export type RecordKey = (typeof GAME_RECORDS)[number] | (typeof SEASON_RECORDS)[number] | (typeof TEAM_RECORDS)[number];
export type Records = Partial<Record<RecordKey, RecordEntry>>;

export interface ClubFame {
  trophies: Trophy[];
  alumni: Record<string, Alumnus>;
  jerseys: RetiredJersey[];
  records: Records;
  /** Season of the last legends' night. */
  legendNight?: number;
}

export const FAME = {
  /** Legend: this many seasons at the club ... */
  legendSeasons: 5,
  /** ... and a trophy, an award or this PIR per game. */
  legendPir: 10,
  /** Great legend (number can be retired): seasons + trophies/awards + PIR, or a very long good career. */
  greatSeasons: 5,
  greatWins: 2,
  greatPir: 12,
  longSeasons: 8,
  longPir: 10,
  /** Season records need this many games. */
  seasonMinGames: 15,
  /** Alumni kept per club (best careers). */
  keepAlumni: 60,
  /** Fans' mood when a number is retired / on a legends' night / when a legend joins the staff. */
  jerseyMood: 8,
  nightMood: 5,
  coachMood: 3,
  /** Reputation a legend brings to the staff. */
  coachReputation: 15,
};

export function fameOf(team: Team): ClubFame {
  return (team.fame ??= { trophies: [], alumni: {}, jerseys: [], records: {} });
}

export function pirPerGame(a: Alumnus): number {
  return a.gp > 0 ? a.pir / a.gp : 0;
}

/** 0 = not a legend, 1 = legend, 2 = great legend (number can be retired). */
export function legendLevel(a: Alumnus): 0 | 1 | 2 {
  const wins = a.trophies + a.awards;
  const ppg = pirPerGame(a);
  if ((a.seasons >= FAME.greatSeasons && wins >= FAME.greatWins && ppg >= FAME.greatPir) || (a.seasons >= FAME.longSeasons && ppg >= FAME.longPir)) return 2;
  if (a.seasons >= FAME.legendSeasons && (wins >= 1 || ppg >= FAME.legendPir)) return 1;
  return 0;
}

/** How close a player is to legend status, 0..1 (for "future legends"). */
export function legendProgress(a: Alumnus): number {
  const seasons = Math.min(1, a.seasons / FAME.legendSeasons);
  const merit = a.trophies + a.awards > 0 ? 1 : Math.min(1, pirPerGame(a) / FAME.legendPir);
  return Math.round((seasons * 0.6 + merit * 0.4) * 100) / 100;
}

function careerScore(a: Alumnus): number {
  return a.seasons * 3 + (a.trophies + a.awards) * 4 + a.pir / 100;
}

// ---------- jersey numbers ----------

const NUMBER_ORDER = [...Array.from({ length: 56 }, (_, i) => i), 77, 88, 99];

function idHash(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h;
}

/** Give every player of the club a number nobody else there wears and the club has not retired. */
export function ensureNumbers(league: League, team: Team): void {
  const retired = new Set((team.fame?.jerseys ?? []).map((j) => j.number));
  const squad = Object.values(league.players)
    .filter((p) => p.teamId === team.id && (p.status === 'roster' || p.secondTeam))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  const used = new Set<number>(retired);
  const need: Player[] = [];
  for (const p of squad) {
    if (p.number !== undefined && !used.has(p.number)) used.add(p.number);
    else need.push(p);
  }
  for (const p of need) {
    const start = idHash(p.id) % 46;
    for (let k = 0; k < NUMBER_ORDER.length; k++) {
      const n = NUMBER_ORDER[(start + k) % NUMBER_ORDER.length] as number;
      if (!used.has(n)) {
        p.number = n;
        used.add(n);
        break;
      }
    }
  }
}

// ---------- records ----------

function better(records: Records, key: RecordKey, e: RecordEntry): void {
  const cur = records[key];
  if (!cur || e.value > cur.value) records[key] = e;
}

/** After every game: single-game records of both clubs and of the division. */
export function recordGame(league: League, game: ScheduledGame, result: MatchResult): void {
  league.records ??= {};
  const sides = [game.homeId, game.awayId] as const;
  sides.forEach((teamId, side) => {
    const team = league.teams.find((t) => t.id === teamId);
    if (!team) return;
    const oppId = sides[1 - side] as string;
    const fame = fameOf(team);
    const box = result.box[side] ?? {};
    for (const [pid, l] of Object.entries(box)) {
      const p = league.players[pid];
      if (!p || l.min <= 0) continue;
      const name = `${p.firstName} ${p.lastName}`;
      const vals: Record<(typeof GAME_RECORDS)[number], number> = {
        gamePts: l.pts,
        gameReb: l.orb + l.drb,
        gameAst: l.ast,
        gameStl: l.stl,
        gameBlk: l.blk,
        gamePir: pir(l),
      };
      for (const k of GAME_RECORDS) {
        const e = { value: vals[k], name, season: league.season, playerId: pid, teamId, oppId };
        better(fame.records, k, e);
        better(league.records!, k, e);
      }
    }
    const own = result.score[side] ?? 0;
    const opp = result.score[1 - side] ?? 0;
    const tname = `${team.city ? `${team.city} ` : ''}${team.name}`.trim();
    for (const [k, v] of [['teamPts', own], ['teamMargin', own - opp]] as const) {
      const e = { value: v, name: tname, season: league.season, teamId, oppId };
      better(fame.records, k, e);
      better(league.records!, k, e);
    }
  });
}

// ---------- season end ----------

function alumnusFor(fame: ClubFame, p: Player): Alumnus {
  const a = (fame.alumni[p.id] ??= {
    name: `${p.firstName} ${p.lastName}`,
    position: p.position,
    seasons: 0,
    first: 0,
    last: 0,
    gp: 0,
    pts: 0,
    reb: 0,
    ast: 0,
    pir: 0,
    trophies: 0,
    awards: 0,
    bestOvr: 0,
  });
  return a;
}

function trophyFor(fame: ClubFame, t: Trophy): void {
  if (!fame.trophies.some((x) => x.season === t.season && x.kind === t.kind && x.award === t.award && x.playerId === t.playerId)) fame.trophies.push(t);
}

/**
 * Called by endSeason after the season summary and the players' history are in:
 * careers, season records, the trophy shelf and award winners.
 */
export function fameSeasonEnd(league: League, summary: SeasonSummary): void {
  league.records ??= {};
  const season = league.season;
  const players = Object.values(league.players);
  const byTeam = new Map<string, Player[]>();
  for (const p of players) {
    if (!p.teamId || p.stats.gp <= 0) continue;
    const list = byTeam.get(p.teamId) ?? [];
    list.push(p);
    byTeam.set(p.teamId, list);
  }
  const winners = new Set<string>([summary.championId]);
  for (const team of league.teams) {
    const fame = fameOf(team);
    const tname = `${team.city ? `${team.city} ` : ''}${team.name}`.trim();
    for (const p of byTeam.get(team.id) ?? []) {
      const s: StatLine = p.stats;
      const a = alumnusFor(fame, p);
      a.name = `${p.firstName} ${p.lastName}`;
      a.position = p.position;
      if (a.last !== season) a.seasons += 1;
      if (!a.first) a.first = season;
      a.last = season;
      a.gp += s.gp;
      a.pts += s.pts;
      a.reb += s.orb + s.drb;
      a.ast += s.ast;
      a.pir += pir(s);
      a.bestOvr = Math.max(a.bestOvr, p.ovr);
      if (p.number !== undefined) a.number = p.number;
      const c = staffFromRetiredPlayer({ nextId: 0 }, p);
      a.coach = { role: c.role, skill: c.skill, potential: c.potential, reputation: c.reputation };
      if (winners.has(team.id)) a.trophies += 1;
      const name = a.name;
      const base = { name, season, playerId: p.id, teamId: team.id };
      const se: [RecordKey, number, boolean][] = [
        ['seasonPts', s.pts, true],
        ['seasonPpg', Math.round((s.pts / s.gp) * 10) / 10, s.gp >= FAME.seasonMinGames],
        ['seasonRpg', Math.round(((s.orb + s.drb) / s.gp) * 10) / 10, s.gp >= FAME.seasonMinGames],
        ['seasonApg', Math.round((s.ast / s.gp) * 10) / 10, s.gp >= FAME.seasonMinGames],
      ];
      for (const [k, v, ok] of se) {
        if (!ok) continue;
        better(fame.records, k, { ...base, value: v });
        better(league.records, k, { ...base, value: v });
      }
    }
    const rec = league.standings[team.id];
    if (rec) {
      const e = { value: rec.w, name: tname, season, teamId: team.id };
      better(fame.records, 'teamWins', e);
      better(league.records, 'teamWins', e);
    }
  }

  const teamById = new Map(league.teams.map((t) => [t.id, t]));
  const champ = teamById.get(summary.championId);
  if (champ) trophyFor(fameOf(champ), { season, kind: 'title', league: league.name });
  if (league.playoffs.length > 0) {
    const ru = teamById.get(summary.runnerUpId);
    if (ru) trophyFor(fameOf(ru), { season, kind: 'final', league: league.name });
    const first = summary.standings[0]?.teamId;
    const ft = first ? teamById.get(first) : undefined;
    if (ft) trophyFor(fameOf(ft), { season, kind: 'firstPlace', league: league.name });
  }
  for (const aw of summary.awards ?? []) {
    const t = teamById.get(aw.teamId);
    if (!t) continue;
    const fame = fameOf(t);
    trophyFor(fame, { season, kind: 'award', league: league.name, award: aw.kind, playerId: aw.playerId, name: aw.name });
    const a = fame.alumni[aw.playerId];
    if (a) a.awards += 1;
  }

  // Keep the best careers only (legends and numbers on the wall always stay).
  for (const team of league.teams) {
    const fame = fameOf(team);
    const ids = Object.keys(fame.alumni);
    if (ids.length <= FAME.keepAlumni) continue;
    const keep = new Set(fame.jerseys.map((j) => j.playerId));
    const ranked = ids.sort((x, y) => careerScore(fame.alumni[y]!) - careerScore(fame.alumni[x]!));
    for (const id of ranked.slice(FAME.keepAlumni)) if (!keep.has(id) && legendLevel(fame.alumni[id]!) === 0) delete fame.alumni[id];
  }
}

/** A promotion goes on the shelf; the players there count it as a trophy. */
export function famePromotion(league: League, team: Team, season: number, from: string): void {
  const fame = fameOf(team);
  trophyFor(fame, { season, kind: 'promoted', league: from });
  for (const [id, a] of Object.entries(fame.alumni)) {
    const p = league.players[id];
    if (a.last === season && p && p.teamId === team.id) a.trophies += 1;
  }
}

/** Retire a number on the wall. */
export function retireJersey(team: Team, playerId: string, season: number): RetiredJersey | null {
  const fame = fameOf(team);
  const a = fame.alumni[playerId];
  if (!a || a.number === undefined || legendLevel(a) < 2) return null;
  if (fame.jerseys.some((j) => j.playerId === playerId || j.number === a.number)) return null;
  const j = { number: a.number, playerId, name: a.name, season };
  fame.jerseys.push(j);
  team.finances.mood = clamp(team.finances.mood + FAME.jerseyMood, 0, 100);
  return j;
}
