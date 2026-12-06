export * from './types.js';
export * from './constants.js';
export { Rng, hash01, clamp } from './rng.js';
export { generateLeague, generatePlayer, generateYouth } from './generator.js';
export { computeOvr, positionDistance, OVR_WEIGHTS } from './ratings.js';
export { simulateMatch, createLiveMatch, stepMatch, queueCommand, finishMatch, onCourtIds, playerCondition, TIMEOUTS_PER_GAME } from './match/simulate.js';
export type { MatchResult, MatchEvent, MatchEventType, MatchTeamInput, MatchOptions, MatchCommand, LiveMatch, LiveSide, StepResult, SideControl } from './match/simulate.js';
export { playRound, playPlayoffDay, playToSeasonEnd, endSeason, setGameObserver, setMatchOverride, matchInput, nextDayGames } from './season/season.js';
export type { GameObserver, PlayedGame } from './season/season.js';
export { runOffseason } from './season/offseason.js';
export { YOUTH, youthSquad, youthTable, youthMinutes } from './season/youth.js';
export type { OffseasonReport } from './season/offseason.js';
export { sortedStandings, winPct } from './season/standings.js';
export { computeMarketValue, fairSalary, refreshMarketValues } from './market/value.js';
export { salaryDemand, preferredYears } from './market/contracts.js';
export { listPlayer, placeBid, acceptBid, resolveAiListings, MarketError } from './market/transfers.js';
export { aiAcceptsTrade, executeTrade } from './ai/trades.js';
export { autoRotation, autoTactics, rosterOf, rosterCap, academyOf, isSentDown, orderLineup } from './ai/rotation.js';
export { autoDepth, cleanDepth, depthOf, depthPlayers, depthProblem, rotationFromDepth, syncDepthStarters, DEPTH_PER_POSITION, DEPTH_FATIGUE, DEPTH_FOULS, TEAM_MINUTES, GAME_MINUTES } from './depth.js';
export type { DepthChart, DepthFatigue, DepthFouls } from './depth.js';
export { teamStrength, dealGain } from './ai/evaluate.js';
export { scoutedPotential, scoutRange, scoutAccuracy, scoutedTraits, traitThreshold, TRAIT_KEYS, NEUTRAL_SCOUT } from './scouting.js';
export type { TraitLevel } from './scouting.js';
export { payroll, wageBudget, wageRoom, sponsorOffers, academyUpkeep, addExpense, addRevenue } from './finance.js';
export { academyUpgradeCost } from './ai/academy.js';
export { takeOverTeam, releaseToAi } from './league.js';
export { efficiency, emptyStats, addStats } from './stats.js';
export { pir, efgPct, tsPct, teamAdvanced, teamAdvancedOf, playerAdvanced } from './advanced.js';
export type { TeamAdvanced, PlayerAdvanced } from './advanced.js';
export { teamTotals } from './season/season.js';
export { CAPTAIN, BUZZ, moraleOf, captainOf, autoCaptain, setCaptain, playerEdges, pickRoundTeam, seasonAwards, awardRace } from './season/honours.js';
export { createWorld, addTier, playWorldDay, playWorldSeason, finishWorldSeason, applyPromotionRelegation, divisionName, DEFAULT_WORLD_CONFIG } from './world.js';
export type { World, WorldConfig, Division, Movement, WorldSeasonReport } from './world.js';
export {
  aiAskingFee,
  transferQuote,
  precheckOffer,
  isAcademyDeal,
  resolveHumanOffer,
  aiOffersForPlayers,
  acceptIncomingOffer,
  extensionQuote,
  extendContract,
  aiMaxFee,
  aiAnswerCounter,
  COUNTER_ROUNDS,
} from './market/human.js';
export type { TransferQuote, OfferTerms, OfferOutcome, IncomingOffer, ExtensionQuote, CounterAnswer } from './market/human.js';
export { noteAcquired, acquisitionOf } from './market/acquired.js';
export { withMarketView, division, groupsInTier } from './world.js';
export { rosterStrength } from './ai/evaluate.js';
export {
  STAFF_ROLES,
  DEFAULT_TRAINING,
  staffSkill,
  progressionMods,
  injuryMods,
  chemistryOf,
  chemistryEdge,
  updateChemistry,
  stableMinutesShare,
  generateStaff,
  staffFromRetiredPlayer,
  developStaff,
  staffFairSalary,
  staffMember,
  licenceOf,
  licenceCap,
  licenceReady,
  specialtyOf,
  effectiveSkill,
  gainStaffXp,
  tickLicenceCourse,
  LICENCE_NAMES,
  LICENCE_CAP,
  LICENCE_COURSE,
  LICENCE_READY_GAP,
  XP_PER_POINT,
  SPECIALTY_FOCUS,
  mentorOf,
  mentorBonus,
  grumbling,
  trainingStep,
  MENTOR_MIN_AGE,
  MENTEE_MAX_AGE,
  HARD_STREAK_LIMIT,
  RETRAIN_STEP,
  CAMP_LEVELS,
  CAMP_LAST_ROUND,
  staffOffseason,
  staffPreferredYears,
  staffSalaryDemand,
  staffAcceptsExtension,
  TRAINEE_SLOTS,
  TRAINEE_SALARY,
  generateTrainee,
  traineeDay,
  staffValue,
  staffLoanFee,
  STAFF_RECALL_DAYS,
  LOAN_TEACHER_SKILL,
} from './staff.js';
export type { CoachSpecialty, StaffLoan, StaffRole, StaffMember, TrainingLoad, TrainingFocus, TeamTraining, ProgressionMods, InjuryMods, PlayerLoad } from './staff.js';
export { playerLoadOf } from './staff.js';
export { balanceVenues } from './season/schedule.js';
export { fitnessOf, startEnergy, fitnessCost, recoveryRate, fatigueInjuryFactor, injuryRisk, recoverTeams } from './condition.js';
export { planPlayers, suggestMatchups, matchupPps, scoutOpponent, suggestPlan, sanitizePlan, planForGame, scoutError, prepQuality, REPORT_AREAS, AUTO_PLAN_SHARE } from './opponent.js';
export type { PlanPlayer, MatchupAdvice, MatchupOption, Mismatch, GamePlan, MatchPlan, PlayerRole, ShotVolume, ShotZone, DefendFocus, ReportArea, ScoutedPlayer, OpponentScouting } from './opponent.js';
export {
  SCOUT_GROUPS,
  SCOUT_FOLLOW_MAX,
  TRAIT_READ_SKILL,
  teamNeeds,
  scoutEstimate,
  scoutPotRange,
  scoutFit,
  scoutOutlook,
  scoutResultCount,
  scoutSkillFactor,
  followFactor,
  trueWorth,
} from './market/scout.js';
export type { ScoutGroup, TeamNeeds, ScoutEstimate, ScoutOutlook, FitReport, FitReason, FitConcern, TraitBand } from './market/scout.js';
export { playerWishes, refusalReasons, clubStance, acceptChance, likelySalary } from './market/negotiation.js';
export type { PlayerWishes, RefusalReason, ClubStance } from './market/negotiation.js';
export { FAME, GAME_RECORDS, SEASON_RECORDS, TEAM_RECORDS, fameOf, legendLevel, legendProgress, pirPerGame, ensureNumbers, retireJersey } from './season/fame.js';
export type { ClubFame, Alumnus, Trophy, TrophyKind, RetiredJersey, RecordEntry, RecordKey, Records } from './season/fame.js';
export { LOCKER, LOCKER_CHOICES, newLocker, lockerDay, lockerBonds, applyChoice, moodTarget, leadersOf, pairKey } from './season/locker.js';
export type { LockerRoom, LockerEvent, LockerEventKind, LockerChoice, LockerLogEntry, Bond, BondParts } from './season/locker.js';
export { COUNTRIES, nationalityOf, countryName } from './nationality.js';
export type { CountryCode, Country, FlagSpec } from './nationality.js';
export { jerseyOf, cleanJersey } from './jersey.js';
