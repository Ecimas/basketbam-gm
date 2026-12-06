/**
 * Transfer actions of a person-run club: buying from AI clubs, signing free
 * agents, answering AI offers for own players and extending contracts.
 *
 * All functions take a league (or a world market view from `withMarketView`)
 * and are deterministic given the league's RNG, so a server can run them
 * exactly like the local client does.
 */
import { hash01, type Rng } from '../rng.js';
import type { League, Player, Team, TransferListing, TransferRecord } from '../types.js';
import { RULES } from '../constants.js';
import { addExpense, addRevenue, wageRoom } from '../finance.js';
import { signToTeam } from '../generator.js';
import { rosterCap, rosterOf } from '../ai/rotation.js';
import { dealGain } from '../ai/evaluate.js';
import { computeMarketValue } from './value.js';
import { acceptsOffer, offerScore, preferredYears, salaryDemand } from './contracts.js';
import { completeTransfer } from './transfers.js';
import { noteAcquired } from './acquired.js';

function team(league: League, id: string): Team {
  const t = league.teams.find((x) => x.id === id);
  if (!t) throw new Error(`team ${id} not found`);
  return t;
}

export interface TransferQuote {
  playerId: string;
  /** Lowest fee the owning AI club accepts; 0 for free agents. Null: not for sale. */
  askingFee: number | null;
  /** What the player asks per season. */
  salaryDemand: number;
  preferredYears: number;
  marketValue: number;
  /** Buyer's wage room before the deal. */
  wageRoom: number;
  cash: number;
  rosterFull: boolean;
}

/**
 * Lowest fee an AI club takes for a player who is not formally listed.
 * Key players cost a clear premium; rebuilding clubs sell cheaper; a club at
 * the roster minimum does not sell first-team players at all.
 */
export function aiAskingFee(league: League, p: Player): number | null {
  if (!p.teamId || p.status === 'freeAgent') return 0;
  const owner = team(league, p.teamId);
  if (owner.controller !== 'ai') return null;
  const roster = rosterOf(league, owner.id).sort((a, b) => b.ovr - a.ovr);
  if (p.status === 'roster' && roster.length <= RULES.rosterMin) return null;
  const rank = roster.findIndex((q) => q.id === p.id);
  let premium = owner.strategy === 'rebuild' ? 1.05 : rank >= 0 && rank <= 1 ? 1.6 : rank >= 0 && rank <= 4 ? 1.3 : 1.1;
  if (p.status === 'academy') premium = 1.2;
  return Math.round((Math.max(p.marketValue, 10_000) * premium) / 1000) * 1000;
}

export function transferQuote(league: League, buyerId: string, playerId: string): TransferQuote {
  const p = league.players[playerId];
  if (!p) throw new Error('player not found');
  const buyer = team(league, buyerId);
  return {
    playerId,
    askingFee: aiAskingFee(league, p),
    salaryDemand: salaryDemand(p),
    preferredYears: preferredYears(p),
    marketValue: p.marketValue,
    wageRoom: wageRoom(league, buyer),
    cash: buyer.finances.cash,
    rosterFull: rosterOf(league, buyerId).length >= rosterCap(buyer),
  };
}

export interface OfferTerms {
  fee: number;
  salary: number;
  years: number;
}

export type OfferOutcome =
  | { ok: true }
  | { ok: false; reason: 'notForSale' | 'feeTooLow' | 'playerRefused' | 'cash' | 'wages' | 'rosterFull' | 'gone' };

/** Buying another club's academy player: he joins the buyer's academy (no contract until promoted). */
export function isAcademyDeal(p: Player): boolean {
  return p.status === 'academy' && p.teamId !== null;
}

/** Checks a buyer can make before sending an offer (no randomness). */
export function precheckOffer(league: League, buyerId: string, playerId: string, terms: OfferTerms): OfferOutcome {
  const p = league.players[playerId];
  if (!p || p.status === 'retired' || p.teamId === buyerId) return { ok: false, reason: 'gone' };
  const buyer = team(league, buyerId);
  // An academy player moves to the buyer's academy: no first-team place and no wage yet.
  const academy = isAcademyDeal(p);
  if (!academy && rosterOf(league, buyerId).length >= rosterCap(buyer)) return { ok: false, reason: 'rosterFull' };
  if (buyer.finances.cash < terms.fee) return { ok: false, reason: 'cash' };
  if (!academy && wageRoom(league, buyer) < terms.salary) return { ok: false, reason: 'wages' };
  return { ok: true };
}

/**
 * Resolve an offer from a person-run club for a player of an AI club or a
 * free agent. The club must accept the fee, then the player the terms.
 */
export function resolveHumanOffer(
  league: League,
  buyerId: string,
  playerId: string,
  terms: OfferTerms,
  rng: Rng,
  /** The selling club (a person) already said yes; only the player has to agree. */
  opts: { sellerAgreed?: boolean } = {},
): OfferOutcome {
  const pre = precheckOffer(league, buyerId, playerId, terms);
  if (!pre.ok) return pre;
  const p = league.players[playerId] as Player;
  if (!opts.sellerAgreed) {
    const asking = aiAskingFee(league, p);
    if (asking === null) return { ok: false, reason: 'notForSale' };
    if (terms.fee < asking) return { ok: false, reason: 'feeTooLow' };
  }
  const buyer = team(league, buyerId);
  const academy = isAcademyDeal(p);
  const years = Math.max(1, Math.min(5, Math.round(terms.years)));
  // Years far from what the player wants make the offer a little less attractive.
  const yearsPenalty = 1 - Math.abs(years - preferredYears(p)) * 0.04;
  if (!academy && !acceptsOffer(league, p, buyer, terms.salary * yearsPenalty, rng)) return { ok: false, reason: 'playerRefused' };

  const fromTeamId = p.teamId;
  const valueAtSale = computeMarketValue(p, league);
  if (fromTeamId && terms.fee > 0) {
    addExpense(buyer, 'transfersIn', terms.fee);
    addRevenue(team(league, fromTeamId), 'transfersOut', terms.fee);
  }
  league.listings = league.listings.filter((l) => l.playerId !== p.id);
  if (fromTeamId) {
    const seller = team(league, fromTeamId);
    seller.rotation = seller.rotation.filter((id) => id !== p.id);
  }
  signToTeam(p, buyerId, terms.salary, years);
  p.marketValue = valueAtSale;
  if (academy) {
    p.status = 'academy';
    p.contract = null;
  } else buyer.rotation = [...buyer.rotation.filter((id) => id !== p.id), p.id];
  const rec: TransferRecord = {
    season: league.season,
    round: league.round,
    playerId: p.id,
    fromTeamId,
    toTeamId: buyerId,
    fee: terms.fee,
    valueAtSale,
    ovr: p.ovr,
    age: p.age,
    position: p.position,
    kind: fromTeamId ? 'transfer' : 'freeAgent',
  };
  league.transfers.push(rec);
  noteAcquired(p, rec);
  return { ok: true };
}

export interface IncomingOffer {
  playerId: string;
  buyerId: string;
  fee: number;
}

/**
 * AI clubs that would gain from one of the person's players make offers.
 * Players the person listed for sale draw far more interest. At most
 * `maxOffers` new offers per call.
 */
export function aiOffersForPlayers(league: League, sellerId: string, listed: ReadonlySet<string>, rng: Rng, maxOffers = 2): IncomingOffer[] {
  const offers: IncomingOffer[] = [];
  const players = Object.values(league.players).filter((p) => p.teamId === sellerId && (p.status === 'roster' || p.status === 'academy'));
  const buyers = league.teams.filter((t) => t.controller === 'ai' && t.id !== sellerId);
  for (const p of rng.shuffle(players)) {
    if (offers.length >= maxOffers) break;
    const isListed = listed.has(p.id);
    if (!rng.chance(isListed ? 0.6 : 0.04)) continue;
    let best: { t: Team; gain: number } | null = null;
    for (const t of rng.shuffle([...buyers]).slice(0, 40)) {
      const f = t.finances;
      if (f.cash < p.marketValue * 1.1 || wageRoom(league, t) < salaryDemand(p)) continue;
      if (rosterOf(league, t.id).length >= RULES.rosterMax) continue;
      const gain = dealGain(league, t, [p], []);
      if (gain > 0.25 && (!best || gain > best.gain)) best = { t, gain };
    }
    if (!best) continue;
    const eagerness = (isListed ? 0.85 : 1.05) + best.t.personality.risk * 0.25 + rng.normal(0, 0.05);
    const fee = Math.round((p.marketValue * eagerness) / 1000) * 1000;
    if (fee <= 0 || fee > best.t.finances.cash) continue;
    offers.push({ playerId: p.id, buyerId: best.t.id, fee });
  }
  return offers;
}

/**
 * The most a computer club would pay after haggling: a little above its first
 * bid (how much depends on the club, fixed per offer so asking again does not
 * help), never more than its cash.
 */
export function aiMaxFee(buyer: Team | undefined, offer: Pick<IncomingOffer, 'fee'>, key: string): number {
  const stretch = 1.08 + hash01('maxFee', key) * 0.14 + (buyer?.personality.risk ?? 0.5) * 0.08;
  const cap = buyer ? buyer.finances.cash : offer.fee;
  return Math.max(offer.fee, Math.min(cap, Math.round((offer.fee * stretch) / 1000) * 1000));
}

export type CounterAnswer = { kind: 'accept'; fee: number } | { kind: 'raise'; fee: number; final: boolean } | { kind: 'walkAway' };

/** Rounds of haggling before a computer club makes its final offer. */
export const COUNTER_ROUNDS = 2;

/**
 * A computer club answers the seller's price: yes if it fits its limit,
 * otherwise it meets in the middle (up to its limit), and walks away when the
 * price is far too high or its final offer was turned down.
 */
export function aiAnswerCounter(current: number, maxFee: number, ask: number, rounds: number, final: boolean): CounterAnswer {
  if (ask <= maxFee) return { kind: 'accept', fee: Math.max(current, Math.round(ask)) };
  if (final || ask > maxFee * 1.4) return { kind: 'walkAway' };
  const fee = Math.min(maxFee, Math.max(current, Math.round((current + ask) / 2 / 1000) * 1000));
  return { kind: 'raise', fee, final: fee >= maxFee || rounds + 1 >= COUNTER_ROUNDS };
}

/** The person accepts an AI offer. False if the player refuses to move or the buyer can no longer pay. */
export function acceptIncomingOffer(league: League, offer: IncomingOffer, rng: Rng): boolean {
  const p = league.players[offer.playerId];
  if (!p || !p.teamId) return false;
  const buyer = team(league, offer.buyerId);
  if (rosterOf(league, buyer.id).length >= RULES.rosterMax) return false;
  const seller = team(league, p.teamId);
  const listing: TransferListing = { id: 'direct', playerId: p.id, sellerId: p.teamId, askingPrice: offer.fee, closesAt: 0, bids: [] };
  const ok = completeTransfer(league, listing, buyer.id, offer.fee, rng);
  if (ok) {
    seller.rotation = seller.rotation.filter((id) => id !== p.id);
    league.listings = league.listings.filter((l) => l.playerId !== p.id);
  }
  return ok;
}

export interface ExtensionQuote {
  salaryDemand: number;
  preferredYears: number;
  /** Rough chance (0..1) the player signs at his demand. */
  chanceAtDemand: number;
}

export function extensionQuote(league: League, teamId: string, playerId: string): ExtensionQuote {
  const p = league.players[playerId];
  if (!p || p.teamId !== teamId) throw new Error('not your player');
  const demand = salaryDemand(p);
  const score = offerScore(league, p, team(league, teamId), demand);
  return { salaryDemand: demand, preferredYears: preferredYears(p), chanceAtDemand: Math.max(0, Math.min(0.97, (score - 0.82) * 3.2)) };
}

/**
 * Offer an own player a new contract (replaces the current one). A pay rise
 * must fit the wage budget. Returns false when the player says no.
 */
export function extendContract(league: League, teamId: string, playerId: string, salary: number, years: number, rng: Rng): OfferOutcome {
  const p = league.players[playerId];
  if (!p || p.teamId !== teamId || p.status !== 'roster') return { ok: false, reason: 'gone' };
  const t = team(league, teamId);
  const rise = salary - (p.contract?.salary ?? 0);
  if (rise > 0 && wageRoom(league, t) < rise) return { ok: false, reason: 'wages' };
  const y = Math.max(1, Math.min(5, Math.round(years)));
  const yearsPenalty = 1 - Math.abs(y - preferredYears(p)) * 0.04;
  if (!acceptsOffer(league, p, t, salary * yearsPenalty, rng)) return { ok: false, reason: 'playerRefused' };
  p.contract = { salary: Math.round(salary), yearsLeft: y };
  return { ok: true };
}
