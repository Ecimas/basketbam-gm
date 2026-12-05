import { Rng, clamp } from './rng.js';
import type { Attributes, League, Player, Position, Team, TeamFinances } from './types.js';
import { ATTRIBUTE_KEYS, POSITIONS } from './types.js';
import { CITY_NAMES, COLOR_POOL, FIRST_NAMES, LAST_NAMES, TEAM_NICKNAMES } from './names.js';
import { HEIGHT_BY_POSITION, POSITION_PROFILE, clampAttr, computeOvr } from './ratings.js';
import { emptyStats } from './stats.js';
import { DEFAULT_LEAGUE_CONFIG, RULES } from './constants.js';
import type { LeagueConfig } from './types.js';
import { fairSalary } from './market/value.js';
import { refreshMarketValues } from './market/value.js';
import { createSchedule } from './season/schedule.js';
import { initStandings } from './season/standings.js';
import { autoRotation, autoTactics } from './ai/rotation.js';
import { pickSponsors } from './finance.js';

/** Ids include the league id so teams and players stay unique when they move between divisions. */
export function newId(league: Pick<League, 'nextId' | 'id'>, prefix: string): string {
  league.nextId += 1;
  return `${prefix}${league.id}-${league.nextId}`;
}

export interface GeneratePlayerOptions {
  /** Base talent around which attributes are generated (roughly the resulting OVR). */
  talent: number;
  age: number;
  position?: Position;
  /**
   * If true, `talent` is the level the player is expected to reach at his
   * peak; young players start below it. Keeps ratings stable over seasons.
   */
  peak?: boolean;
}

/** Expected growth left for a player of this age (mean, sd). */
function growthForAge(age: number): [number, number] {
  if (age <= 16) return [24, 8];
  if (age <= 18) return [17, 7];
  if (age <= 20) return [11, 6];
  if (age <= 22) return [7, 4.5];
  if (age <= 24) return [3.5, 3];
  if (age <= 26) return [1.5, 1.5];
  return [0, 0];
}

export function generatePlayer(league: Pick<League, 'nextId' | 'id'>, rng: Rng, opts: GeneratePlayerOptions): Player {
  const position = opts.position ?? rng.pick(POSITIONS);
  const [gMean, gSd] = growthForAge(opts.age);
  const talentNow = opts.peak ? opts.talent - gMean * 0.85 : opts.talent;
  const h = HEIGHT_BY_POSITION[position];
  const heightCm = Math.round(rng.normal(h.mean, h.sd));
  const heightDelta = (heightCm - h.mean) / h.sd;
  const profile = POSITION_PROFILE[position];
  // Each player gets a personal "style" so two players with the same OVR differ.
  const style = { shooter: rng.normal(0, 4), athlete: rng.normal(0, 4), defender: rng.normal(0, 4) };
  const attrs = {} as Attributes;
  for (const k of ATTRIBUTE_KEYS) {
    let v = talentNow + profile[k] + rng.normal(0, 6);
    if (k === 'three' || k === 'mid' || k === 'ft') v += style.shooter;
    if (k === 'speed' || k === 'jumping' || k === 'stamina' || k === 'dunk') v += style.athlete;
    if (k === 'perimDef' || k === 'intDef' || k === 'steal' || k === 'defIq') v += style.defender;
    if (k === 'rebound' || k === 'block' || k === 'strength') v += heightDelta * 3;
    if (k === 'speed') v -= heightDelta * 2;
    attrs[k] = clampAttr(v);
  }
  const wingspanCm = Math.round(heightCm + rng.normal(4, 4));
  const ovr = computeOvr(attrs, position, heightCm, wingspanCm);
  const pot = Math.round(clamp(ovr + Math.max(0, rng.normal(gMean, gSd)), ovr, 99));
  const player: Player = {
    id: newId(league, 'p'),
    firstName: rng.pick(FIRST_NAMES),
    lastName: rng.pick(LAST_NAMES),
    age: opts.age,
    heightCm,
    wingspanCm,
    position,
    attrs,
    ovr,
    pot,
    status: 'freeAgent',
    teamId: null,
    contract: null,
    injuryGames: 0,
    traits: {
      workEthic: rng.next(),
      leadership: rng.next(),
      loyalty: rng.next(),
      ambition: rng.next(),
      composure: rng.next(),
      injuryProne: Math.min(1, Math.max(0, rng.normal(0.4, 0.2))),
    },
    popularity: clamp(Math.round((ovr - 40) * 1.5 + rng.normal(0, 8)), 0, 100),
    academyTeamId: null,
    marketValue: 0,
    faRounds: 0,
    stats: emptyStats(),
    history: [],
  };
  return player;
}

/** Talent ladder for a 14-man roster, best to worst. */
const ROSTER_TALENT = [69, 63, 59, 56, 54, 52, 50, 48, 47, 46, 45, 44, 43, 42];
/** Positions that guarantee a playable roster (2-3 per spot). */
const ROSTER_POSITIONS: Position[] = ['PG', 'SG', 'SF', 'PF', 'C', 'PG', 'SG', 'SF', 'PF', 'C', 'PG', 'SF', 'PF', 'C'];

export function randomAdultAge(rng: Rng): number {
  return Math.round(clamp(rng.normal(26.5, 4), 19, 35));
}

function makeFinances(rng: Rng, marketSize: number): TeamFinances {
  const fans = Math.round(32_000 + marketSize * 30_000 + rng.normal(0, 2500));
  return {
    cash: Math.round(500_000 + marketSize * 1_500_000),
    ticketPrice: 14,
    arenaCapacity: Math.round((4000 + marketSize * 3000) / 100) * 100,
    fans,
    mood: 55,
    followers: Math.round(12_000 + marketSize * 20_000),
    academyLevel: Math.round(clamp(2 + marketSize * 4 + rng.normal(0, 1.2), 1, 8)),
    sponsors: [],
    seasonRevenue: {},
    seasonExpenses: {},
    lastSeasonRevenue: 0,
    baseFans: fans,
  };
}

export interface GenerateLeagueOptions {
  seed: number;
  name?: string;
  /** Unique id; defaults to L<seed>. Must be unique within a world. */
  id?: string;
  /** Shifts the talent of every generated player (lower divisions are weaker). */
  talentOffset?: number;
  /** Fictional cities to use (a world hands out distinct ones). */
  cities?: string[];
  config?: Partial<LeagueConfig>;
  freeAgents?: number;
}

export function generateLeague(opts: GenerateLeagueOptions): League {
  const rng = Rng.fromSeed(opts.seed);
  const config: LeagueConfig = { ...DEFAULT_LEAGUE_CONFIG, ...opts.config, talentOffset: opts.talentOffset ?? opts.config?.talentOffset ?? 0 };
  const teamCount = config.teams;
  if (!opts.cities && teamCount > CITY_NAMES.length) throw new Error(`at most ${CITY_NAMES.length} teams supported`);
  const league: League = {
    id: opts.id ?? `L${opts.seed}`,
    name: opts.name ?? 'League',
    config,
    season: 1,
    phase: 'regular',
    round: 0,
    teams: [],
    players: {},
    schedule: [],
    playoffs: [],
    standings: {},
    transfers: [],
    listings: [],
    retired: [],
    history: [],
    rng: rng.state,
    nextId: 0,
  };

  const cities = opts.cities ?? rng.shuffle([...CITY_NAMES]).slice(0, teamCount);
  const offset = config.talentOffset;
  const nicknames = rng.shuffle([...TEAM_NICKNAMES]);
  const colors = rng.shuffle([...COLOR_POOL]);
  for (let i = 0; i < teamCount; i++) {
    const marketSize = rng.next();
    const city = cities[i] as string;
    const team: Team = {
      id: newId(league, 't'),
      city,
      name: nicknames[i % nicknames.length] as string,
      abbrev: city.replace(/[^A-Za-zĄČĘĖĮŠŲŪŽ]/g, '').slice(0, 3).toUpperCase(),
      colors: [colors[i % colors.length] as string, '#ffffff'],
      controller: 'ai',
      ownerUserId: null,
      personality: { risk: rng.next(), youth: rng.next(), frugal: rng.next() },
      strategy: 'balanced',
      tactics: { pace: 'normal', focus: 'balanced', defense: 'man' },
      rotation: [],
      finances: makeFinances(rng, marketSize),
    };
    league.teams.push(team);

    // Richer markets start a little stronger, plus random variance.
    const teamQuality = (marketSize - 0.5) * 4 + rng.normal(0, 2.5);
    // Shuffle positions within the top 5 and the bench so the star is not always the point guard.
    const positions = [...rng.shuffle(ROSTER_POSITIONS.slice(0, 5)), ...rng.shuffle(ROSTER_POSITIONS.slice(5))];
    ROSTER_TALENT.forEach((t, idx) => {
      const p = generatePlayer(league, rng, {
        talent: t + teamQuality + offset + rng.normal(0, 2),
        age: randomAdultAge(rng),
        position: positions[idx] as Position,
        peak: true,
      });
      signToTeam(p, team.id, fairSalary(p.ovr, p.age), rng.int(1, 4));
      league.players[p.id] = p;
    });

    // Academy starts with a few youngsters.
    const youths = rng.int(2, 4);
    for (let y = 0; y < youths; y++) {
      const p = generateYouth(league, rng, team.finances.academyLevel, rng.int(15, 18));
      p.status = 'academy';
      p.teamId = team.id;
      p.academyTeamId = team.id;
      league.players[p.id] = p;
    }
  }

  const faCount = opts.freeAgents ?? Math.round(teamCount * 3);
  for (let i = 0; i < faCount; i++) {
    const p = generatePlayer(league, rng, { talent: rng.normal(43 + offset, 6), age: randomAdultAge(rng), peak: true });
    league.players[p.id] = p;
  }

  for (const team of league.teams) {
    team.finances.sponsors = pickSponsors(league, team, rng);
    team.finances.lastSeasonRevenue = estimateStartingRevenue(team, config);
  }
  refreshMarketValues(league);
  for (const team of league.teams) {
    autoRotation(league, team);
    team.tactics = autoTactics(league, team);
  }
  league.schedule = createSchedule(league, rng);
  league.standings = initStandings(league);
  return league;
}

/** What the club would earn in an average season, used as "last season" for the wage budget at the start. */
function estimateStartingRevenue(team: Team, config: LeagueConfig): number {
  const f = team.finances;
  const homeGames = (config.teams - 1) * config.meetings / 2;
  const attendance = Math.min(f.arenaCapacity, f.fans * 0.115);
  const matchDay = attendance * homeGames * (f.ticketPrice + 6 + 1.5);
  const merch = f.fans * 3.7 + f.followers * 1.2 + 150_000;
  const sponsors = f.sponsors.reduce((s, d) => s + d.fixed + d.bonus * 0.4, 0);
  return Math.round(matchDay + merch + sponsors + config.tvMoney);
}

/** Academy youngster: low current level, potential driven by academy level. */
export function generateYouth(league: Pick<League, 'nextId' | 'id'>, rng: Rng, academyLevel: number, age: number): Player {
  const golden = rng.chance(RULES.goldenTalentChance);
  const potTarget = golden ? rng.range(70, 84) : clamp(rng.normal(34 + academyLevel * 1.6, 8), 25, 80);
  const yearsTo25 = 25 - age;
  // Current level is potential minus expected growth.
  const talent = potTarget - yearsTo25 * 3.2 + rng.normal(0, 3);
  const p = generatePlayer(league, rng, { talent, age });
  p.pot = Math.round(clamp(Math.max(p.ovr + 2, potTarget + rng.normal(0, 2)), p.ovr, 99));
  p.popularity = 0;
  return p;
}

export function signToTeam(p: Player, teamId: string, salary: number, years: number): void {
  p.status = 'roster';
  p.teamId = teamId;
  p.contract = { salary: Math.round(salary), yearsLeft: years };
  p.faRounds = 0;
}
