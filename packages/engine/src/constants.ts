/** Tunable game-balance constants. Everything money-related is in euros. */
import type { LeagueConfig } from './types.js';

/** Default league format (proposal; easy to change per league). */
export const DEFAULT_LEAGUE_CONFIG: LeagueConfig = {
  teams: 16,
  meetings: 2,
  playoffTeams: 8,
  playoffWinsNeeded: 2,
  midSeasonWindowRound: 14,
  progressionEveryRounds: 14,
  tvMoney: 650_000,
};

export const RULES = {
  rosterMin: 13,
  rosterMax: 15,
  rotationSize: 10,
  quarterSeconds: 600,
  overtimeSeconds: 300,
  foulOut: 5,
  bonusFouls: 4,
  academyLeaveAge: 19,
  academyIntakeMin: 3,
  academyIntakeMax: 6,
  goldenTalentChance: 0.02,
} as const;

export const ECONOMY = {
  minSalary: 30_000,
  /**
   * No salary cap (European model). Budget rule instead: a club may not commit
   * wages above this share of last season's revenue when signing or buying.
   */
  wageBudgetShare: 0.7,
  staffCost: 220_000,
  academyUpkeepPerLevel: 22_000,
  arenaUpkeepPerSeat: 18,
  foodSpendPerFan: 6,
  merchPerFan: 3.2,
  /** Transfer sale between humans must be at least this share of market value. */
  humanMinPriceShare: 0.5,
  releaseCostShare: 0.5,
} as const;
