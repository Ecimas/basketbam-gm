import { Rng } from './rng.js';
import type { League, LeagueConfig, Player } from './types.js';
import { DEFAULT_LEAGUE_CONFIG } from './constants.js';
import { generateLeague } from './generator.js';
import { cityNames } from './names.js';
import { endSeason, midSeasonMarket, playPlayoffDay, playRound } from './season/season.js';
import { offseasonAfterMarket, offseasonBeforeMarket, offseasonMarket, emptyOffseasonReport, type OffseasonReport } from './season/offseason.js';
import { sortedStandings } from './season/standings.js';
import { famePromotion } from './season/fame.js';
import { updateStrategies } from './ai/strategy.js';
import { fillMinimumRosters } from './ai/freeAgency.js';

/**
 * A world is a pyramid of divisions. Tier 0 is the top league with one group;
 * every group has two groups directly below it, so tier t has 2^t groups of
 * 16 clubs. New tiers are added when more people join.
 *
 * After each season the last N clubs of every group drop into the two groups
 * below it, and the winner of each of those groups moves up. Numbers are
 * kept in WorldConfig so the format can change without code changes.
 */
export interface WorldConfig {
  /** How many clubs drop from each group (split between the two groups below). */
  relegated: number;
  /** How promotion is decided: regular-season table winner, or playoff champion. */
  promotionBy: 'table' | 'playoffs';
  /** Base TV money in the top tier; each lower tier gets `tvTierFactor` times less. */
  tvTop: number;
  tvTierFactor: number;
  /** Lower tiers start with weaker players (OVR points per tier). */
  talentPerTier: number;
  /** Lower divisions decide everything by the table (no playoffs). Off by default: every group has playoffs. */
  playoffsOnlyInTop: boolean;
  /** One transfer market and free-agent pool for all divisions (otherwise each division has its own). */
  sharedMarket: boolean;
  group: Omit<LeagueConfig, 'tvMoney'>;
}

export const DEFAULT_WORLD_CONFIG: WorldConfig = {
  relegated: 2,
  promotionBy: 'playoffs',
  tvTop: 1_100_000,
  tvTierFactor: 0.7,
  talentPerTier: 4,
  playoffsOnlyInTop: false,
  sharedMarket: true,
  group: { ...DEFAULT_LEAGUE_CONFIG },
};

export interface Division {
  tier: number;
  index: number;
  /** Display name, e.g. "Aukščiausia lyga", "A lyga 1", "B divizionas 3". */
  name: string;
  league: League;
}

export interface World {
  id: string;
  seed: number;
  season: number;
  config: WorldConfig;
  divisions: Division[];
  movements: Movement[];
  rng: { state: number };
}

export interface Movement {
  season: number;
  teamId: string;
  from: string;
  to: string;
  kind: 'promoted' | 'relegated';
}

/** Tier names: top league, then A, B, C... */
export function divisionName(tier: number, index: number): string {
  if (tier === 0) return 'Aukščiausia lyga';
  const letter = String.fromCharCode('A'.charCodeAt(0) + tier - 1);
  const label = tier === 1 ? `${letter} lyga` : `${letter} divizionas`;
  return `${label} ${index + 1}`;
}

export function groupsInTier(tier: number): number {
  return 2 ** tier;
}

/** Default start: 3 tiers = 1 + 2 + 4 groups = 112 AI clubs. */
export function createWorld(seed: number, tiers = 3, config: WorldConfig = DEFAULT_WORLD_CONFIG): World {
  const world: World = { id: `W${seed}`, seed, season: 1, config, divisions: [], movements: [], rng: { state: seed >>> 0 } };
  for (let t = 0; t < tiers; t++) addTier(world);
  return world;
}

/** Add a new bottom tier full of AI clubs (when the existing tiers fill up with people). */
export function addTier(world: World): Division[] {
  const rng = new Rng(world.rng);
  const tier = world.divisions.length === 0 ? 0 : Math.max(...world.divisions.map((d) => d.tier)) + 1;
  const n = groupsInTier(tier);
  const teams = world.config.group.teams;
  const used = new Set(world.divisions.flatMap((d) => d.league.teams.map((t) => t.city)));
  const pool = cityNames(used.size + n * teams, (a) => rng.shuffle(a)).filter((c) => !used.has(c));
  const created: Division[] = [];
  for (let i = 0; i < n; i++) {
    const league = generateLeague({
      seed: world.seed * 1000 + tier * 100 + i,
      id: `${world.id}T${tier}G${i}`,
      name: divisionName(tier, i),
      cities: pool.slice(i * teams, (i + 1) * teams),
      talentOffset: -tier * world.config.talentPerTier,
      config: {
        ...world.config.group,
        playoffTeams: tier > 0 && world.config.playoffsOnlyInTop ? 0 : world.config.group.playoffTeams,
        marketScope: world.config.sharedMarket ? 'world' : 'division',
        tvMoney: Math.round(world.config.tvTop * world.config.tvTierFactor ** tier),
      },
    });
    league.season = world.season;
    const d: Division = { tier, index: i, name: divisionName(tier, i), league };
    world.divisions.push(d);
    created.push(d);
  }
  return created;
}

export function division(world: World, tier: number, index: number): Division | undefined {
  return world.divisions.find((d) => d.tier === tier && d.index === index);
}

/** Play one game day in every division (all divisions share the same calendar). */
export function playWorldDay(world: World): boolean {
  let any = false;
  let windowDue = false;
  for (const d of world.divisions) {
    const lg = d.league;
    if (lg.phase === 'regular') {
      const round = lg.round;
      playRound(lg);
      if (round === lg.config.midSeasonWindowRound) windowDue = true;
      any = true;
    } else if (lg.phase === 'playoffs') {
      playPlayoffDay(lg);
      any = true;
    }
  }
  if (windowDue && world.config.sharedMarket) {
    withMarketView(world, (view) => midSeasonMarket(view, new Rng(world.rng)));
  }
  return any;
}

/**
 * A temporary league that contains every division's clubs, players,
 * standings and sales history (the same objects, not copies), so the normal
 * market code runs across the whole pyramid. Afterwards every player is put
 * back into the division of his (possibly new) club.
 */
export function withMarketView<T>(world: World, fn: (view: League) => T): T {
  const leagues = world.divisions.map((d) => d.league);
  const base = leagues[0] as League;
  const origin = new Map<string, League>();
  const players: League['players'] = {};
  for (const lg of leagues) for (const p of Object.values(lg.players)) {
    players[p.id] = p;
    origin.set(p.id, lg);
  }
  const divisionOfTeam = new Map(leagues.flatMap((lg) => lg.teams.map((t) => [t.id, lg.id] as const)));
  const transfersBefore = leagues.reduce((s, lg) => s + lg.transfers.length, 0);
  const view: League = {
    ...base,
    id: world.id,
    teams: leagues.flatMap((lg) => lg.teams),
    players,
    standings: Object.assign({}, ...leagues.map((lg) => lg.standings)),
    transfers: leagues.flatMap((lg) => lg.transfers).sort((a, b) => a.season - b.season || a.round - b.round),
    listings: [],
    rng: world.rng,
    nextId: base.nextId,
    divisionOf: (teamId: string) => divisionOfTeam.get(teamId) ?? '',
  };
  const result = fn(view);

  // Put every player into the right division.
  const leagueOfTeam = new Map<string, League>();
  for (const lg of leagues) for (const t of lg.teams) leagueOfTeam.set(t.id, lg);
  for (const p of Object.values(view.players)) {
    const target = (p.teamId && leagueOfTeam.get(p.teamId)) || origin.get(p.id) || base;
    const from = origin.get(p.id);
    if (from && from !== target) delete from.players[p.id];
    target.players[p.id] = p;
  }
  // New sales go to the buyer's division (for its history and comparable-sales values).
  const newRecords = view.transfers.slice(transfersBefore);
  for (const r of newRecords) (leagueOfTeam.get(r.toTeamId) ?? base).transfers.push(r);
  base.nextId = Math.max(base.nextId, view.nextId);
  return result;
}

/** Move a club with its whole squad, academy and finances to another division. */
function moveTeam(from: League, to: League, teamId: string): void {
  const idx = from.teams.findIndex((t) => t.id === teamId);
  if (idx < 0) throw new Error(`team ${teamId} not in ${from.id}`);
  const [team] = from.teams.splice(idx, 1);
  if (!team) return;
  to.teams.push(team);
  for (const p of Object.values(from.players) as Player[]) {
    if (p.teamId === teamId) {
      delete from.players[p.id];
      to.players[p.id] = p;
    }
  }
  from.listings = from.listings.filter((l) => l.sellerId !== teamId);
  delete from.standings[teamId];
  // Staff (only clubs run by people have any) move with the club.
  const staffIds = [...(team.staff ?? []), ...(team.staffTrainees ?? [])];
  if (staffIds.length && from.staff) {
    to.staff ??= {};
    for (const id of staffIds) {
      const s = from.staff[id];
      if (s) {
        to.staff[id] = s;
        delete from.staff[id];
      }
    }
  }
}

/**
 * Promotion and relegation between a group and the two groups below it.
 * The last club drops into the left child, the second-to-last into the
 * right child (more generally they alternate); each child's winner goes up.
 */
export function applyPromotionRelegation(world: World): Movement[] {
  const moves: Movement[] = [];
  const maxTier = Math.max(...world.divisions.map((d) => d.tier));
  // Decide everything first from final standings, then move.
  const plan: { teamId: string; from: Division; to: Division; kind: Movement['kind'] }[] = [];
  for (const parent of world.divisions) {
    if (parent.tier >= maxTier) continue;
    const children = [division(world, parent.tier + 1, parent.index * 2), division(world, parent.tier + 1, parent.index * 2 + 1)].filter(
      (d): d is Division => d !== undefined,
    );
    if (children.length === 0) continue;
    const table = sortedStandings(parent.league);
    const down = table.slice(-world.config.relegated).reverse(); // last place first
    down.forEach((r, i) => plan.push({ teamId: r.teamId, from: parent, to: children[i % children.length] as Division, kind: 'relegated' }));
    // Each child sends up as many as it receives.
    const perChild = new Map<Division, number>();
    down.forEach((_, i) => {
      const c = children[i % children.length] as Division;
      perChild.set(c, (perChild.get(c) ?? 0) + 1);
    });
    for (const [child, count] of perChild) {
      const winners = promotedFrom(world, child.league, count);
      for (const id of winners) plan.push({ teamId: id, from: child, to: parent, kind: 'promoted' });
    }
  }
  for (const m of plan) {
    const team = m.kind === 'promoted' ? m.from.league.teams.find((t) => t.id === m.teamId) : undefined;
    if (team) famePromotion(m.from.league, team, world.season, m.to.name);
    moveTeam(m.from.league, m.to.league, m.teamId);
    moves.push({ season: world.season, teamId: m.teamId, from: m.from.name, to: m.to.name, kind: m.kind });
  }
  world.movements.push(...moves);
  return moves;
}

function promotedFrom(world: World, lg: League, count: number): string[] {
  const table = sortedStandings(lg).map((r) => r.teamId);
  if (world.config.promotionBy === 'table') return table.slice(0, count);
  const finalRound = Math.max(...lg.playoffs.map((s) => s.round));
  const champ = lg.playoffs.find((s) => s.round === finalRound)?.winnerId;
  const order = champ ? [champ, ...table.filter((id) => id !== champ)] : table;
  return order.slice(0, count);
}

export interface WorldSeasonReport {
  season: number;
  movements: Movement[];
  offseason: Record<string, OffseasonReport>;
}

/** Play a whole season everywhere, then promotion/relegation, then every off-season. */
export function playWorldSeason(world: World): WorldSeasonReport {
  while (playWorldDay(world)) {
    /* keep playing until every division reached the off-season */
  }
  return finishWorldSeason(world);
}

/**
 * Close the season once every division has played its last game day:
 * promotion/relegation, then every off-season (shared market included).
 * The world then stands at day one of the next season.
 */
export function finishWorldSeason(world: World): WorldSeasonReport {
  for (const d of world.divisions) if (d.league.phase !== 'offseason') endSeason(d.league);
  const movements = applyPromotionRelegation(world);
  const offseason: Record<string, OffseasonReport> = {};
  for (const d of world.divisions) {
    offseason[d.name] = offseasonBeforeMarket(d.league);
    // Strategy is judged within the club's own division.
    updateStrategies(d.league);
  }
  if (world.config.sharedMarket) {
    const shared = emptyOffseasonReport();
    withMarketView(world, (view) => {
      offseasonMarket(view, shared, { updateStrategy: false });
      fillMinimumRosters(view);
    });
    offseason.market = shared;
  } else {
    for (const d of world.divisions) offseasonMarket(d.league, offseason[d.name] as OffseasonReport);
  }
  for (const d of world.divisions) offseasonAfterMarket(d.league, offseason[d.name] as OffseasonReport);
  world.season += 1;
  return { season: world.season - 1, movements, offseason };
}
