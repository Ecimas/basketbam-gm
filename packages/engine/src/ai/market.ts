import type { Rng } from '../rng.js';
import type { League, Player, Team } from '../types.js';
import { RULES } from '../constants.js';
import { wageRoom } from '../finance.js';
import { listPlayer, placeBid, resolveAiListings } from '../market/transfers.js';
import { salaryDemand } from '../market/contracts.js';
import { scoutedPotential } from '../scouting.js';
import { academyOf, rosterOf } from './rotation.js';
import { dealGain, playerUtility, rosterIndex, satiatedTeams } from './evaluate.js';

/**
 * Fee money an AI club may still spend this season: cash above a safety
 * reserve, and at most ~35-50 % of last season's revenue in fees per season,
 * so a rich club cannot simply buy every star.
 */
function spendableCash(team: Team): number {
  const f = team.finances;
  const reserve = f.lastSeasonRevenue * (0.12 + team.personality.frugal * 0.15);
  const seasonCap = f.lastSeasonRevenue * (0.35 + team.personality.risk * 0.15);
  const spent = f.seasonExpenses.transfersIn ?? 0;
  return Math.max(0, Math.min(f.cash - reserve, seasonCap - spent));
}

/** AI clubs decide which players to put on the market. */
export function aiCreateListings(league: League, rng: Rng): void {
  for (const team of league.teams) {
    if (team.controller !== 'ai') continue;
    const roster = rosterOf(league, team.id).sort((a, b) => b.ovr - a.ovr);
    const candidates: Player[] = [];
    // Surplus depth: outside the top 10, or buried behind 3 better players at the same spot.
    roster.slice(10).forEach((p) => candidates.push(p));
    if (team.strategy === 'rebuild') {
      // Sell veterans while they still have value.
      roster.filter((p) => p.age >= 29 && p.ovr >= 55).slice(0, 2).forEach((p) => candidates.push(p));
    }
    if (wageRoom(league, team) < 0) {
      // Over the wage budget: move the worst-value contract among non-core players.
      const nonCore = roster.slice(4).filter((p) => p.contract);
      nonCore.sort((a, b) => (b.contract?.salary ?? 0) / b.ovr - (a.contract?.salary ?? 0) / a.ovr);
      if (nonCore[0]) candidates.push(nonCore[0]);
    }
    // Academy prospects with good upside when the roster is full: "develop or sell".
    if (roster.length >= RULES.rosterMax - 1) {
      academyOf(league, team.id)
        .filter((p) => p.age >= 17 && scoutedPotential(team, p) >= 60)
        .slice(0, 1)
        .forEach((p) => candidates.push(p));
    }
    const unique = [...new Map(candidates.map((p) => [p.id, p])).values()].slice(0, 3);
    for (const p of unique) {
      if (league.listings.some((l) => l.playerId === p.id)) continue;
      if (!rng.chance(0.75)) continue;
      const markup = 1 + (1 - team.personality.frugal) * 0.05 + team.personality.risk * 0.1;
      listPlayer(league, team.id, p.id, Math.round(p.marketValue * markup), 1);
    }
  }
}

/** AI clubs bid on listed players that improve them and that they can afford. */
export function aiBidOnListings(league: League, rng: Rng): void {
  const satiated = satiatedTeams(league, league.divisionOf);
  const rosters = rosterIndex(league);
  for (const listing of league.listings) {
    const p = league.players[listing.playerId] as Player;
    const interested: { team: Team; gain: number }[] = [];
    for (const team of league.teams) {
      if (team.controller !== 'ai' || team.id === listing.sellerId) continue;
      if (satiated.has(team.id)) continue;
      const roster = rosters.get(team.id) ?? [];
      if (roster.length >= RULES.rosterMax) continue;
      const gain = dealGain(league, team, [p], [], roster);
      if (gain <= 0.25) continue;
      if (wageRoom(league, team) < salaryDemand(p)) continue;
      interested.push({ team, gain });
    }
    interested.sort((a, b) => b.gain - a.gain);
    for (const { team, gain } of interested.slice(0, 4)) {
      const eagerness = 0.85 + team.personality.risk * 0.25 + Math.min(0.2, gain * 0.05) + rng.normal(0, 0.05);
      const amount = Math.round((p.marketValue * eagerness) / 1000) * 1000;
      if (amount <= 0 || amount > spendableCash(team)) continue;
      try {
        placeBid(league, listing.id, team.id, amount);
      } catch {
        /* outbid rules or cash: skip */
      }
    }
  }
}

/**
 * Bold clubs also make unsolicited offers for players who are not listed.
 * The owning AI club sells only for a clear premium.
 */
export function aiUnsolicitedBids(league: League, rng: Rng): number {
  let deals = 0;
  const satiated = satiatedTeams(league, league.divisionOf);
  for (const team of league.teams) {
    if (team.controller !== 'ai' || team.strategy !== 'contend') continue;
    if (satiated.has(team.id)) continue;
    if (!rng.chance(0.25 + team.personality.risk * 0.4)) continue;
    if (rosterOf(league, team.id).length >= RULES.rosterMax) continue;
    const room = wageRoom(league, team);
    const cash = spendableCash(team);
    const roster = rosterOf(league, team.id);
    // Only players better than the club's fifth-best can be a real upgrade.
    const bar = [...roster].sort((a, b) => b.ovr - a.ovr)[4]?.ovr ?? 0;
    let best: { p: Player; gain: number } | null = null;
    for (const p of Object.values(league.players)) {
      if (p.status !== 'roster' || !p.teamId || p.teamId === team.id) continue;
      if (p.ovr <= bar) continue;
      if (p.marketValue * 1.3 > cash || salaryDemand(p) > room) continue;
      if (league.listings.some((l) => l.playerId === p.id)) continue;
      const gain = dealGain(league, team, [p], [], roster);
      if (gain > 1.5 && (!best || gain > best.gain)) best = { p, gain };
    }
    if (!best) continue;
    const owner = league.teams.find((t) => t.id === best.p.teamId) as Team;
    const offer = Math.round(best.p.marketValue * (1.2 + team.personality.risk * 0.2));
    const ownerRoster = rosterOf(league, owner.id);
    const rankInOwner = ownerRoster.sort((a, b) => b.ovr - a.ovr).findIndex((q) => q.id === best.p.id);
    const premiumNeeded = owner.strategy === 'rebuild' ? 1.15 : rankInOwner <= 1 ? 1.6 : 1.3;
    if (owner.controller === 'ai' && offer >= best.p.marketValue * premiumNeeded && ownerRoster.length > RULES.rosterMin) {
      const listing = listPlayer(league, owner.id, best.p.id, offer, 0);
      placeBid(league, listing.id, team.id, offer);
      deals += resolveAiListings(league, rng, true);
    }
    // Offers to human-owned players would go to their inbox (not simulated in phase 0).
  }
  return deals;
}

/** One full AI pass over the transfer market. */
export function runAiTransferWindow(league: League, rng: Rng): number {
  aiCreateListings(league, rng);
  aiBidOnListings(league, rng);
  let sales = resolveAiListings(league, rng, true);
  sales += aiUnsolicitedBids(league, rng);
  return sales;
}

export { playerUtility };
