import type { Rng } from '../rng.js';
import type { League, Player, Team, TransferListing, TransferRecord } from '../types.js';
import { ECONOMY, RULES } from '../constants.js';
import { addExpense, addRevenue, wageRoom } from '../finance.js';
import { computeMarketValue } from './value.js';
import { salaryDemand, preferredYears, acceptsOffer } from './contracts.js';
import { signToTeam } from '../generator.js';
import { noteAcquired } from './acquired.js';
import { rosterOf } from '../ai/rotation.js';

export function leagueTick(league: League): number {
  return league.season * 100 + (league.phase === 'offseason' ? 99 : league.round);
}

function teamById(league: League, id: string): Team {
  const t = league.teams.find((x) => x.id === id);
  if (!t) throw new Error(`team ${id} not found`);
  return t;
}

export class MarketError extends Error {}

/** Put a player on the transfer market. Works for human and AI sellers alike. */
export function listPlayer(league: League, sellerId: string, playerId: string, askingPrice: number, durationRounds = 2): TransferListing {
  const p = league.players[playerId];
  if (!p || p.teamId !== sellerId || (p.status !== 'roster' && p.status !== 'academy')) throw new MarketError('player is not yours');
  if (league.listings.some((l) => l.playerId === playerId)) throw new MarketError('already listed');
  const seller = teamById(league, sellerId);
  let price = Math.max(0, Math.round(askingPrice));
  if (seller.controller === 'human') price = Math.max(price, Math.round(p.marketValue * ECONOMY.humanMinPriceShare));
  const listing: TransferListing = {
    id: `X${league.nextId++}`,
    playerId,
    sellerId,
    askingPrice: price,
    closesAt: leagueTick(league) + durationRounds,
    bids: [],
  };
  league.listings.push(listing);
  return listing;
}

/** Place or raise a bid. A club may only bid what it can afford. */
export function placeBid(league: League, listingId: string, teamId: string, amount: number): void {
  const l = league.listings.find((x) => x.id === listingId);
  if (!l) throw new MarketError('listing not found');
  if (l.sellerId === teamId) throw new MarketError('cannot bid on own player');
  const team = teamById(league, teamId);
  if (team.finances.cash < amount) throw new MarketError('not enough cash');
  const p = league.players[l.playerId] as Player;
  // Budget rule: a club over its wage budget cannot buy until wages come down.
  if (wageRoom(league, team) < salaryDemand(p)) throw new MarketError('wage budget exceeded');
  if (team.controller === 'human' && teamById(league, l.sellerId).controller === 'human' && amount < p.marketValue * ECONOMY.humanMinPriceShare) {
    throw new MarketError('bid below the minimum allowed between human clubs');
  }
  const existing = l.bids.find((b) => b.teamId === teamId);
  if (existing) {
    if (amount <= existing.amount) throw new MarketError('bids can only be raised');
    existing.amount = amount;
    existing.round = league.round;
  } else {
    l.bids.push({ teamId, amount, round: league.round });
  }
}

/**
 * Complete a sale: fee moves between clubs, the buyer must agree personal terms
 * with the player. Returns false if the player refused.
 */
export function completeTransfer(league: League, listing: TransferListing, buyerId: string, fee: number, rng: Rng): boolean {
  const p = league.players[listing.playerId] as Player;
  const buyer = teamById(league, buyerId);
  const seller = teamById(league, listing.sellerId);
  const salary = salaryDemand(p);
  if (!acceptsOffer(league, p, buyer, salary * 1.05, rng)) return false;
  if (buyer.finances.cash < fee) return false;
  const valueAtSale = computeMarketValue(p, league);
  addExpense(buyer, 'transfersIn', fee);
  addRevenue(seller, 'transfersOut', fee);
  const fromTeamId = p.teamId;
  signToTeam(p, buyer.id, salary, preferredYears(p));
  p.marketValue = valueAtSale;
  const rec: TransferRecord = {
    season: league.season,
    round: league.round,
    playerId: p.id,
    fromTeamId,
    toTeamId: buyer.id,
    fee,
    valueAtSale,
    ovr: p.ovr,
    age: p.age,
    position: p.position,
    kind: 'transfer',
  };
  league.transfers.push(rec);
  noteAcquired(p, rec);
  // Selling a fan favourite hurts the mood.
  if (p.popularity > 50) seller.finances.mood = Math.max(0, seller.finances.mood - (p.popularity - 50) / 8);
  return true;
}

export function removeListing(league: League, listingId: string): void {
  league.listings = league.listings.filter((l) => l.id !== listingId);
}

/** Seller (human) accepts a specific bid. */
export function acceptBid(league: League, listingId: string, bidTeamId: string, rng: Rng): boolean {
  const l = league.listings.find((x) => x.id === listingId);
  if (!l) throw new MarketError('listing not found');
  const bid = l.bids.find((b) => b.teamId === bidTeamId);
  if (!bid) throw new MarketError('bid not found');
  const ok = completeTransfer(league, l, bidTeamId, bid.amount, rng);
  removeListing(league, l.id);
  return ok;
}

/**
 * Close listings whose time is up and whose seller is AI-run: take the best
 * bid at or above 90 % of the asking price; if the player refuses the buyer,
 * fall back to the next bid.
 */
export function resolveAiListings(league: League, rng: Rng, force = false): number {
  let sales = 0;
  const tick = leagueTick(league);
  for (const l of [...league.listings]) {
    const seller = teamById(league, l.sellerId);
    if (seller.controller !== 'ai') continue;
    if (!force && l.closesAt > tick) continue;
    const bids = [...l.bids].sort((a, b) => b.amount - a.amount);
    const sellerRoster = rosterOf(league, seller.id).length;
    let sold = false;
    for (const b of bids) {
      if (b.amount < l.askingPrice * 0.9) break;
      const buyer = teamById(league, b.teamId);
      if (rosterOf(league, buyer.id).length >= RULES.rosterMax) continue;
      const p = league.players[l.playerId] as Player;
      if (p.status === 'roster' && sellerRoster <= RULES.rosterMin - 1) break;
      if (wageRoom(league, buyer) < salaryDemand(p) && buyer.controller === 'ai') continue;
      if (completeTransfer(league, l, b.teamId, b.amount, rng)) {
        sold = true;
        sales++;
        break;
      }
    }
    if (sold || force || l.closesAt <= tick) removeListing(league, l.id);
  }
  return sales;
}
