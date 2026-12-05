import type { Rng } from '../rng.js';
import type { League, Player, Team } from '../types.js';
import { ECONOMY, RULES } from '../constants.js';
import { generateYouth, signToTeam } from '../generator.js';
import { scoutedPotential } from '../scouting.js';
import { academyOf, rosterOf } from './rotation.js';
import { academyUpkeep, wageRoom } from '../finance.js';

/** New intake of 15-17 year olds; quality depends on the academy level. */
export function academyIntake(league: League, team: Team, rng: Rng): Player[] {
  const n = rng.int(RULES.academyIntakeMin, RULES.academyIntakeMax);
  const out: Player[] = [];
  for (let i = 0; i < n; i++) {
    const p = generateYouth(league, rng, team.finances.academyLevel, rng.int(15, 17));
    p.status = 'academy';
    p.teamId = team.id;
    p.academyTeamId = team.id;
    league.players[p.id] = p;
    out.push(p);
  }
  return out;
}

/**
 * AI decisions for academy players: promote the good ones (they are cheap),
 * release those with little upside, and everyone must leave the academy at 19.
 */
export function aiAcademyDecisions(league: League, team: Team): { promoted: number; released: number } {
  let promoted = 0;
  let released = 0;
  const youths = academyOf(league, team.id).sort((a, b) => scoutedPotential(team, b) - scoutedPotential(team, a));
  const maxPromotions = 1 + (team.personality.youth > 0.6 || team.strategy === 'rebuild' ? 1 : 0);
  for (const p of youths) {
    const potEst = scoutedPotential(team, p);
    const mustLeave = p.age >= RULES.academyLeaveAge;
    const size = rosterOf(league, team.id).length;
    const threshold = 60 - team.personality.youth * 5 - (team.strategy === 'rebuild' ? 3 : 0);
    const room = wageRoom(league, team) >= ECONOMY.minSalary * 2 || size < RULES.rosterMin;
    if (p.age >= 18 && potEst >= threshold && size < RULES.rosterMax && room && promoted < maxPromotions) {
      signToTeam(p, team.id, ECONOMY.minSalary + Math.max(0, (potEst - 55) * 2000), 3);
      promoted++;
    } else if (mustLeave || (p.age >= 17 && potEst < threshold - 12)) {
      p.status = 'freeAgent';
      p.teamId = null;
      released++;
    }
  }
  return { promoted, released };
}

/** AI invests in the academy when it has spare cash. */
export function aiAcademyInvestment(team: Team): void {
  const f = team.finances;
  const cost = academyUpgradeCost(f.academyLevel);
  const appetite = 0.3 + team.personality.youth * 0.7;
  // Only upgrade if the higher running cost stays a modest share of revenue.
  const upkeepOk = academyUpkeep(f.academyLevel + 1) <= f.lastSeasonRevenue * (0.04 + appetite * 0.06);
  if (f.academyLevel < 10 && upkeepOk && f.cash > cost * 3 && f.cash > f.lastSeasonRevenue * (1.6 - appetite)) {
    f.cash -= cost;
    f.seasonExpenses.academyUpgrade = (f.seasonExpenses.academyUpgrade ?? 0) + cost;
    f.academyLevel += 1;
  }
}

/** Upgrading gets steeply more expensive: level 2 costs 200k, level 10 about 2.3M. */
export function academyUpgradeCost(level: number): number {
  return Math.round(200_000 * Math.pow(1.36, level - 1) / 1000) * 1000;
}
