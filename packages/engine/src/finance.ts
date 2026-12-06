import { Rng, clamp } from './rng.js';
import type { League, SponsorDeal, SponsorGoal, SponsorSlot, Team } from './types.js';
import { ECONOMY } from './constants.js';
import { SPONSOR_NAMES } from './names.js';
import { winPct } from './season/standings.js';

const SLOT_WEIGHT: Record<SponsorSlot, number> = { main: 1, jersey: 0.6, arena: 0.5, minor: 0.12 };

export function addRevenue(team: Team, key: string, amount: number): void {
  const r = team.finances.seasonRevenue;
  r[key] = (r[key] ?? 0) + amount;
  team.finances.cash += amount;
}

export function addExpense(team: Team, key: string, amount: number): void {
  const e = team.finances.seasonExpenses;
  e[key] = (e[key] ?? 0) + amount;
  team.finances.cash -= amount;
}

export function academyUpkeep(level: number): number {
  return ECONOMY.academyUpkeepBase * level * level;
}

export function totalRevenue(team: Team): number {
  return Object.values(team.finances.seasonRevenue).reduce((a, b) => a + b, 0);
}

export function payroll(league: League, teamId: string): number {
  let sum = 0;
  for (const p of Object.values(league.players)) if (p.teamId === teamId && p.status === 'roster' && p.contract) sum += p.contract.salary;
  return sum;
}

/** Budget rule: committed wages may not exceed this. */
export function wageBudget(team: Team): number {
  return Math.round(team.finances.lastSeasonRevenue * ECONOMY.wageBudgetShare);
}

/** Room left under the wage budget. Clubs in debt lose half of the debt from their room. */
export function wageRoom(league: League, team: Team): number {
  return wageBudget(team) - payroll(league, team.id) + Math.min(0, team.finances.cash) * 0.5;
}

/** Match-day: attendance, tickets, food and merch for the home team. */
export function homeGameRevenue(league: League, home: Team, away: Team, playoff: boolean): number {
  const f = home.finances;
  const awayAppeal = 0.85 + winPct(league.standings[away.id]) * 0.3;
  const priceF = clamp(Math.pow(14 / f.ticketPrice, 1.2), 0.3, 1.6);
  const moodF = 0.6 + f.mood / 125;
  const demand = f.fans * 0.11 * moodF * priceF * awayAppeal * (playoff ? 1.4 : 1);
  const attendance = Math.round(Math.min(f.arenaCapacity, demand));
  addRevenue(home, 'tickets', attendance * f.ticketPrice * (playoff ? 1.3 : 1));
  addRevenue(home, 'food', attendance * ECONOMY.foodSpendPerFan);
  addRevenue(home, 'merchArena', attendance * 1.5);
  return attendance;
}

/** After each game: fan mood moves with results. */
export function updateMood(team: Team, won: boolean, margin: number): void {
  const f = team.finances;
  const delta = won ? 1.2 + Math.min(1, margin / 20) : -1 - Math.min(1, -margin / 20);
  f.mood = clamp(f.mood + delta + (50 - f.mood) * 0.02, 0, 100);
}

export function sponsorGoalMet(goal: SponsorGoal, rank: number, pct: number, madePlayoffs: boolean): boolean {
  if (goal === 'playoffs') return madePlayoffs;
  if (goal === 'top4') return rank < 4;
  return pct >= 0.6;
}

/** Offers for each sponsor slot; AI picks according to its risk appetite. */
export function sponsorOffers(team: Team, rng: Rng, slot: SponsorSlot): SponsorDeal[] {
  const f = team.finances;
  const visibility = 450_000 + f.fans * 2.5 + f.followers * 2 + f.mood * 2000;
  const offers: SponsorDeal[] = [];
  const n = rng.int(2, 3);
  for (let i = 0; i < n; i++) {
    const total = visibility * SLOT_WEIGHT[slot] * rng.range(0.85, 1.15);
    const bonusShare = rng.pick([0, 0.25, 0.5]);
    offers.push({
      slot,
      company: rng.pick(SPONSOR_NAMES),
      fixed: Math.round((total * (1 - bonusShare)) / 1000) * 1000,
      // Bonus deals pay more in total if the goal is reached.
      bonus: Math.round((total * bonusShare * 1.6) / 1000) * 1000,
      bonusGoal: rng.pick(['playoffs', 'winPct60', 'top4'] as const),
      yearsLeft: rng.int(1, 3),
    });
  }
  return offers;
}

export function pickSponsors(league: League, team: Team, rng: Rng): SponsorDeal[] {
  const slots: SponsorSlot[] = ['main', 'jersey', 'arena', 'minor', 'minor', 'minor'];
  const keep = team.finances.sponsors.filter((s) => s.yearsLeft > 0);
  const out: SponsorDeal[] = [...keep];
  const remaining = [...slots];
  for (const s of keep) {
    const i = remaining.indexOf(s.slot);
    if (i >= 0) remaining.splice(i, 1);
  }
  // Estimated chance to hit a bonus goal from team strength rank.
  const strengthRank = teamStrengthRank(league, team);
  const pGoal = clamp(1 - strengthRank / league.teams.length, 0.05, 0.95);
  for (const slot of remaining) {
    const offers = sponsorOffers(team, rng, slot);
    const best = offers.reduce((a, b) => (expectedSponsorValue(b, pGoal, team.personality.risk) > expectedSponsorValue(a, pGoal, team.personality.risk) ? b : a));
    out.push(best);
  }
  return out;
}

function expectedSponsorValue(d: SponsorDeal, pGoal: number, risk: number): number {
  // Cautious clubs discount uncertain bonus money.
  return d.fixed + d.bonus * pGoal * (0.6 + risk * 0.6);
}

function teamStrengthRank(league: League, team: Team): number {
  const strength = (t: Team) =>
    t.rotation.slice(0, 8).reduce((s, id) => s + (league.players[id]?.ovr ?? 0), 0);
  const sorted = [...league.teams].sort((a, b) => strength(b) - strength(a));
  return sorted.indexOf(team);
}

/** Season-long revenue and costs that are not tied to a single game. */
export function settleSeasonFinances(league: League, team: Team, rank: number, madePlayoffs: boolean): void {
  const f = team.finances;
  const pct = winPct(league.standings[team.id]);
  addRevenue(team, 'tv', league.config.tvMoney);
  // Online merch scales with fans, followers and popular players.
  const stars = Object.values(league.players)
    .filter((p) => p.teamId === team.id && p.status === 'roster')
    .reduce((s, p) => s + p.popularity, 0);
  addRevenue(team, 'merchOnline', f.fans * ECONOMY.merchPerFan * (0.6 + f.mood / 100) + f.followers * 1.2 + stars * 600);
  for (const s of f.sponsors) {
    addRevenue(team, 'sponsors', s.fixed);
    if (sponsorGoalMet(s.bonusGoal, rank, pct, madePlayoffs)) addRevenue(team, 'sponsorBonus', s.bonus);
    s.yearsLeft -= 1;
  }
  f.sponsors = f.sponsors.filter((s) => s.yearsLeft > 0);

  addExpense(team, 'salaries', payroll(league, team.id));
  // Clubs that hired their own staff pay those wages (plus office staff); others a flat cost.
  const hired = [...(team.staff ?? []), ...(team.staffTrainees ?? [])].reduce((s, id) => s + (league.staff?.[id]?.salary ?? 0), 0);
  addExpense(team, 'staff', team.staff?.length ? hired + ECONOMY.staffCost * 0.3 : ECONOMY.staffCost);
  addExpense(team, 'academy', academyUpkeep(f.academyLevel));
  addExpense(team, 'arena', ECONOMY.arenaUpkeepPerSeat * f.arenaCapacity);

  // Fan base and followers grow with success.
  const growth = (pct - 0.5) * 0.12 + (f.mood - 50) / 800 + (madePlayoffs ? 0.01 : -0.01);
  // Success grows the fan base, but it is anchored to the size of the city (at most 2x its natural size).
  const anchored = f.fans * (1 + growth) + (f.baseFans - f.fans) * 0.2;
  f.fans = Math.round(clamp(anchored, f.baseFans * 0.6, f.baseFans * 1.6));
  f.followers = Math.max(1000, Math.round(f.followers * (1 + growth * 1.8 + 0.02)));
  f.lastSeasonRevenue = Math.round(totalRevenue(team));
}

export function resetSeasonBooks(team: Team): void {
  team.finances.seasonRevenue = {};
  team.finances.seasonExpenses = {};
}

/** AI ticket pricing: raise price when sold out, lower when the arena is empty. */
export function aiTicketPrice(team: Team, avgAttendance: number): void {
  const f = team.finances;
  const fill = avgAttendance / f.arenaCapacity;
  if (fill > 0.97) f.ticketPrice = Math.min(60, f.ticketPrice + 1);
  else if (fill < 0.8) f.ticketPrice = Math.max(6, f.ticketPrice - 1);
}
