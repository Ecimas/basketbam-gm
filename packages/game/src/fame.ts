/**
 * Hall of fame for one person's club: trophy shelf, legends, retired numbers,
 * records. The engine keeps the data (season/fame.ts); this turns it into the
 * page and runs the three actions (retire a number, legends' night, hire a
 * legend as staff).
 */
import {
  FAME,
  GAME_RECORDS,
  SEASON_RECORDS,
  TEAM_RECORDS,
  addExpense,
  clamp,
  fameOf,
  legendLevel,
  legendProgress,
  licenceOf,
  pirPerGame,
  retireJersey,
  specialtyOf,
  staffFairSalary,
  type Alumnus,
  type League,
  type RecordEntry,
  type Records,
  type StaffMember,
  type Team,
} from '@basketbam/engine';
import type { ActionResult, FameDto, LegendDto, RecordDto, TeamRef } from './dto.js';
import type { ClubSession, GameWorld } from './world.js';

function ref(t: Team, mine: string): TeamRef {
  return { id: t.id, name: t.city ? `${t.city} ${t.name}` : t.name, abbrev: t.abbrev, colors: t.colors, isMine: t.id === mine };
}

function statusOf(g: GameWorld, teamId: string, playerId: string): LegendDto['status'] {
  const found = g.findPlayer(playerId);
  if (found && found.p.status !== 'retired') return found.p.teamId === teamId ? 'here' : 'elsewhere';
  return 'retired';
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

function legendDto(g: GameWorld, team: Team, id: string, a: Alumnus, status: LegendDto['status']): LegendDto {
  const fame = fameOf(team);
  const level = legendLevel(a);
  const jerseyRetired = fame.jerseys.some((j) => j.playerId === id);
  const numberTaken = a.number !== undefined && fame.jerseys.some((j) => j.number === a.number);
  const coach = a.coach ? { role: a.coach.role, skill: a.coach.skill, salary: staffFairSalary(a.coach.skill, a.coach.reputation + FAME.coachReputation) } : null;
  return {
    playerId: id,
    name: a.name,
    position: a.position,
    number: a.number ?? null,
    level,
    progress: legendProgress(a),
    seasons: a.seasons,
    first: a.first,
    last: a.last,
    gp: a.gp,
    ppg: a.gp ? round1(a.pts / a.gp) : 0,
    rpg: a.gp ? round1(a.reb / a.gp) : 0,
    apg: a.gp ? round1(a.ast / a.gp) : 0,
    pir: round1(pirPerGame(a)),
    trophies: a.trophies,
    awards: a.awards,
    status,
    jerseyRetired,
    canRetireJersey: level === 2 && status === 'retired' && !jerseyRetired && !numberTaken && a.number !== undefined,
    coach,
    canHire: level >= 1 && status === 'retired' && !a.hired && !!coach,
    hired: !!a.hired,
  };
}

function recordDtos(g: GameWorld, mine: string, recs: Records | undefined, keys: readonly string[]): RecordDto[] {
  const out: RecordDto[] = [];
  for (const key of keys) {
    const e = (recs as Record<string, RecordEntry | undefined> | undefined)?.[key];
    if (!e) continue;
    const t = e.teamId ? g.findTeam(e.teamId) : undefined;
    const o = e.oppId ? g.findTeam(e.oppId) : undefined;
    out.push({ key, value: e.value, name: e.name, season: e.season, ...(e.playerId ? { playerId: e.playerId } : {}), team: t ? ref(t, mine) : null, opp: o ? ref(o, mine) : null });
  }
  return out;
}

/** The alumni record plus this season so far (for current players on their way). */
function withCurrentSeason(lg: League, team: Team, id: string, a: Alumnus | undefined): Alumnus | null {
  const p = lg.players[id];
  if (!p || p.teamId !== team.id || p.status !== 'roster') return a ?? null;
  const s = p.stats;
  const base: Alumnus = a ? { ...a } : { name: `${p.firstName} ${p.lastName}`, position: p.position, seasons: 0, first: lg.season, last: 0, gp: 0, pts: 0, reb: 0, ast: 0, pir: 0, trophies: 0, awards: 0, bestOvr: p.ovr };
  if (p.number !== undefined) base.number = p.number;
  if (lg.phase !== 'offseason' && base.last !== lg.season && s.gp > 0) {
    base.seasons += 1;
    base.last = lg.season;
    base.gp += s.gp;
    base.pts += s.pts;
    base.reb += s.orb + s.drb;
    base.ast += s.ast;
    base.pir += s.pts + s.orb + s.drb + s.ast + s.stl + s.blk + (s.fd ?? 0) - (s.fga - s.fgm) - (s.fta - s.ftm) - s.tov - (s.blka ?? 0) - s.pf;
  }
  return base;
}

export function fameQuery(g: GameWorld, c: ClubSession): FameDto {
  const lg = c.myLeague;
  const team = c.myTeam;
  const fame = fameOf(team);
  const mine = team.id;
  const legends: LegendDto[] = [];
  for (const [id, a] of Object.entries(fame.alumni)) {
    if (legendLevel(a) > 0) legends.push(legendDto(g, team, id, a, statusOf(g, mine, id)));
  }
  legends.sort((x, y) => y.level - x.level || y.seasons - x.seasons || y.pir - x.pir);

  // On the way: current players first (their season so far counts), then former players close to it.
  const future: LegendDto[] = [];
  const seen = new Set(legends.map((l) => l.playerId));
  const ids = new Set([...Object.keys(fame.alumni), ...Object.values(lg.players).filter((p) => p.teamId === mine && p.status === 'roster').map((p) => p.id)]);
  for (const id of ids) {
    if (seen.has(id)) continue;
    const a = withCurrentSeason(lg, team, id, fame.alumni[id]);
    if (!a || a.gp === 0) continue;
    const st = statusOf(g, mine, id);
    if (st !== 'here' && a.seasons < 2) continue;
    const d = legendDto(g, team, id, a, st);
    if (d.level > 0) d.level = 0; // becomes a legend when the season is in the books
    future.push(d);
  }
  future.sort((x, y) => Number(y.status === 'here') - Number(x.status === 'here') || y.progress - x.progress || y.pir - x.pir);

  // Career leaders at the club (finished seasons).
  const alumni = Object.entries(fame.alumni);
  const career: RecordDto[] = [];
  const top = (f: (a: Alumnus) => number, key: string) => {
    const best = alumni.reduce<[string, Alumnus] | null>((b, x) => (!b || f(x[1]) > f(b[1]) ? x : b), null);
    if (best && f(best[1]) > 0) career.push({ key, value: f(best[1]), name: best[1].name, season: best[1].last, playerId: best[0], team: ref(team, mine), opp: null });
  };
  top((a) => a.pts, 'careerPts');
  top((a) => a.gp, 'careerGp');
  top((a) => a.seasons, 'careerSeasons');

  return {
    team: ref(team, mine),
    season: lg.season,
    trophies: [...fame.trophies].sort((a, b) => b.season - a.season),
    legends,
    future: future.slice(0, 6),
    jerseys: [...fame.jerseys].sort((a, b) => a.number - b.number),
    clubRecords: recordDtos(g, mine, fame.records, [...GAME_RECORDS, ...SEASON_RECORDS, ...TEAM_RECORDS]),
    leagueRecords: recordDtos(g, mine, lg.records, [...GAME_RECORDS, ...SEASON_RECORDS, ...TEAM_RECORDS]),
    careerRecords: career,
    canLegendNight: legends.length > 0 && fame.legendNight !== lg.season,
    legendNightDone: fame.legendNight === lg.season,
    rules: {
      legendSeasons: FAME.legendSeasons,
      legendPir: FAME.legendPir,
      greatSeasons: FAME.greatSeasons,
      greatWins: FAME.greatWins,
      greatPir: FAME.greatPir,
      longSeasons: FAME.longSeasons,
      longPir: FAME.longPir,
    },
  };
}

export function retireJerseyAction(g: GameWorld, c: ClubSession, playerId: string): ActionResult {
  const team = c.myTeam;
  const a = fameOf(team).alumni[playerId];
  if (!a || legendLevel(a) < 2) return { ok: false, reason: 'notLegend' };
  if (statusOf(g, team.id, playerId) !== 'retired') return { ok: false, reason: 'stillPlaying' };
  const j = retireJersey(team, playerId, c.myLeague.season);
  if (!j) return { ok: false, reason: 'numberTaken' };
  c.addNews('jerseyRetired', { player: j.name, playerId, number: j.number });
  return { ok: true };
}

export function legendNightAction(c: ClubSession): ActionResult {
  const team = c.myTeam;
  const fame = fameOf(team);
  if (fame.legendNight === c.myLeague.season) return { ok: false, reason: 'oncePerSeason' };
  if (!Object.values(fame.alumni).some((a) => legendLevel(a) > 0)) return { ok: false, reason: 'notLegend' };
  fame.legendNight = c.myLeague.season;
  team.finances.mood = clamp(team.finances.mood + FAME.nightMood, 0, 100);
  c.addNews('legendNight', { mood: FAME.nightMood });
  return { ok: true };
}

/** A retired legend joins the staff in the role that suits him (the current holder leaves with half a season's pay). */
export function hireLegendAction(g: GameWorld, c: ClubSession, playerId: string): ActionResult {
  const lg = c.myLeague;
  const team = c.myTeam;
  const a = fameOf(team).alumni[playerId];
  if (!a || legendLevel(a) < 1 || !a.coach) return { ok: false, reason: 'notLegend' };
  if (a.hired) return { ok: false, reason: 'gone' };
  if (statusOf(g, team.id, playerId) !== 'retired') return { ok: false, reason: 'stillPlaying' };
  const rep = Math.min(100, a.coach.reputation + FAME.coachReputation);
  const salary = staffFairSalary(a.coach.skill, rep);
  const signing = Math.round(salary * 0.25);
  const old = c.myStaffMembers().find((x) => x.role === a.coach!.role);
  const oldCost = old ? Math.round(old.salary * 0.5) : 0;
  if (team.finances.cash < signing + oldCost) return { ok: false, reason: 'cash' };
  if (old) c.fireStaff(old.id);
  addExpense(team, 'staffSigning', signing);
  const [firstName, ...rest] = a.name.split(' ');
  const s: StaffMember = {
    id: `s${lg.nextId++}`,
    firstName: firstName ?? a.name,
    lastName: rest.join(' '),
    age: 36,
    role: a.coach.role,
    skill: a.coach.skill,
    potential: a.coach.potential,
    reputation: rep,
    salary,
    contractYears: 2,
    teamId: team.id,
    formerPlayerId: playerId,
  };
  s.licence = licenceOf(s);
  if (s.role === 'headCoach') s.specialty = specialtyOf(s);
  lg.staff ??= {};
  lg.staff[s.id] = s;
  team.staff = [...(team.staff ?? []), s.id];
  a.hired = true;
  team.finances.mood = clamp(team.finances.mood + FAME.coachMood, 0, 100);
  c.addNews('legendCoach', { name: a.name, role: s.role });
  return { ok: true };
}
