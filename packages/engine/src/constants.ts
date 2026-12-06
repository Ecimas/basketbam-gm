/** Tunable game-balance constants. Everything money-related is in euros. */
import type { LeagueConfig } from './types.js';

/** Default league format (proposal; easy to change per league). */
export const DEFAULT_LEAGUE_CONFIG: LeagueConfig = {
  teams: 16,
  meetings: 2,
  playoffTeams: 8,
  playoffWinsNeeded: 2,
  midSeasonWindowRound: 14,
  progressionEveryRounds: 3,
  talentOffset: 0,
  marketScope: 'division',
  tvMoney: 1_100_000,
};

export const RULES = {
  /** AI clubs keep at least this many first-team players. */
  rosterMin: 13,
  /** Clubs run by people may go down to this many (short squads call up academy players). */
  personRosterMin: 7,
  /** Players needed on the bench sheet to play a game at all (trialists fill the rest). */
  minFielded: 5,
  /** First-team maximum for AI clubs; clubs run by people have none (see rosterCap). */
  rosterMax: 15,
  /** Players registered for a game (European rules): the first healthy ones in the rotation. */
  gameSquad: 12,
  /** Players the AI coach rotates in; the same as the game squad. */
  rotationSize: 12,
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
  /** Academy upkeep grows with the square of its level: level 5 costs 300k a season, level 10 costs 1.2M. */
  academyUpkeepBase: 12_000,
  arenaUpkeepPerSeat: 18,
  foodSpendPerFan: 6,
  merchPerFan: 3.2,
  /** Transfer sale between humans must be at least this share of market value. */
  humanMinPriceShare: 0.5,
  releaseCostShare: 0.5,
} as const;
