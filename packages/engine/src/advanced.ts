/**
 * Advanced basketball statistics, as EuroLeague and most analysts use them.
 *
 * Team ratings are per 100 possessions, so fast and slow teams compare fairly.
 * Possessions are counted by the match engine (an offensive rebound keeps the
 * same possession, as in the standard definition).
 */
import type { StatLine, TeamRecord } from './types.js';

const div = (a: number, b: number): number => (b > 0 ? a / b : 0);

/** Field-goal and free-throw attempts as "shooting possessions" (0.44 = share of FT trips that end a possession). */
function trueAttempts(s: StatLine): number {
  return s.fga + 0.44 * s.fta;
}

/** EuroLeague PIR (Performance Index Rating, "naudingumo balas"). */
export function pir(s: StatLine): number {
  return (
    s.pts + s.orb + s.drb + s.ast + s.stl + s.blk + (s.fd ?? 0) -
    (s.fga - s.fgm) - (s.fta - s.ftm) - s.tov - (s.blka ?? 0) - s.pf
  );
}

/** Effective FG%: a three counts 1.5 times a two. */
export function efgPct(s: StatLine): number {
  return div(s.fgm + 0.5 * s.tpm, s.fga);
}

/** True shooting %: points per shot, free throws included. */
export function tsPct(s: StatLine): number {
  return div(s.pts, 2 * trueAttempts(s));
}

export interface TeamAdvanced {
  games: number;
  /** Points per game and allowed per game. */
  ppg: number;
  oppPpg: number;
  /** Points scored per 100 possessions. */
  ortg: number;
  /** Points allowed per 100 possessions (lower is better). */
  drtg: number;
  net: number;
  /** Possessions per 40 minutes (both teams averaged). */
  pace: number;
  efg: number;
  ts: number;
  /** Turnovers per 100 possessions. */
  tovPct: number;
  /** Share of own missed shots rebounded. */
  orbPct: number;
  /** Share of opponents' missed shots rebounded. */
  drbPct: number;
  /** Free-throw attempts per field-goal attempt. */
  ftRate: number;
  /** Share of shots that are threes. */
  threeRate: number;
  fgPct: number;
  threePct: number;
  ftPct: number;
  /** Share of made baskets that were assisted. */
  astPct: number;
  /** Steals per 100 opponent possessions. */
  stlPct: number;
  /** Opponents' effective FG% and turnovers per 100 (defensive four factors). */
  oppEfg: number;
  oppTovPct: number;
  /** Team PIR per game. */
  pir: number;
  rpg: number;
  apg: number;
}

export function teamAdvanced(own: StatLine, opp: StatLine, poss: number, oppPoss: number, games: number): TeamAdvanced {
  // Team minutes: 5 players on court, so 200 per regulation game.
  const minutes = own.min > 0 ? own.min / 5 : games * 40;
  return {
    games,
    ppg: div(own.pts, games),
    oppPpg: div(opp.pts, games),
    ortg: 100 * div(own.pts, poss),
    drtg: 100 * div(opp.pts, oppPoss),
    net: 100 * div(own.pts, poss) - 100 * div(opp.pts, oppPoss),
    pace: 40 * div((poss + oppPoss) / 2, minutes),
    efg: efgPct(own),
    ts: tsPct(own),
    tovPct: 100 * div(own.tov, poss),
    orbPct: div(own.orb, own.orb + opp.drb),
    drbPct: div(own.drb, own.drb + opp.orb),
    ftRate: div(own.fta, own.fga),
    threeRate: div(own.tpa, own.fga),
    fgPct: div(own.fgm, own.fga),
    threePct: div(own.tpm, own.tpa),
    ftPct: div(own.ftm, own.fta),
    astPct: div(own.ast, own.fgm),
    stlPct: 100 * div(own.stl, oppPoss),
    oppEfg: efgPct(opp),
    oppTovPct: 100 * div(opp.tov, oppPoss),
    pir: div(pir(own), games),
    rpg: div(own.orb + own.drb, games),
    apg: div(own.ast, games),
  };
}

/** Advanced team stats from a standings row, or null before its first counted game. */
export function teamAdvancedOf(rec: TeamRecord): TeamAdvanced | null {
  if (!rec.box || !rec.opp || !rec.games) return null;
  return teamAdvanced(rec.box, rec.opp, rec.poss ?? 0, rec.oppPoss ?? 0, rec.games);
}

export interface PlayerAdvanced {
  gp: number;
  mpg: number;
  ppg: number;
  rpg: number;
  apg: number;
  spg: number;
  bpg: number;
  /** PIR per game. */
  pir: number;
  efg: number;
  ts: number;
  fgPct: number;
  threePct: number;
  ftPct: number;
  /** Three-pointers made per game. */
  tpmPg: number;
  tpa: number;
  fta: number;
  fga: number;
  /** Plus/minus per game. */
  pm: number;
}

export function playerAdvanced(s: StatLine): PlayerAdvanced {
  const g = s.gp;
  return {
    gp: g,
    mpg: div(s.min, g),
    ppg: div(s.pts, g),
    rpg: div(s.orb + s.drb, g),
    apg: div(s.ast, g),
    spg: div(s.stl, g),
    bpg: div(s.blk, g),
    pir: div(pir(s), g),
    efg: efgPct(s),
    ts: tsPct(s),
    fgPct: div(s.fgm, s.fga),
    threePct: div(s.tpm, s.tpa),
    ftPct: div(s.ftm, s.fta),
    tpmPg: div(s.tpm, g),
    tpa: s.tpa,
    fta: s.fta,
    fga: s.fga,
    pm: div(s.pm, g),
  };
}
