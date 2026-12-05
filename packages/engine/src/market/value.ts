import { clamp } from '../rng.js';
import type { League, Player, TransferRecord } from '../types.js';
import { scoutedPotential } from '../scouting.js';
import { ECONOMY } from '../constants.js';
import { efficiency } from '../stats.js';

/** Salary a player of this level expects (euros per season). */
export function fairSalary(ovr: number, age: number): number {
  const base = 40_000 * Math.pow(1.105, ovr - 40);
  const ageAdj = age >= 33 ? 0.8 : age >= 31 ? 0.9 : 1;
  return Math.round(Math.max(ECONOMY.minSalary, base * ageAdj) / 1000) * 1000;
}

/** Rating used for valuation: current level plus part of the (publicly scouted) upside. */
export function valuationRating(p: Player): number {
  const potEst = scoutedPotential(null, p);
  const upside = Math.max(0, potEst - p.ovr);
  const w = p.age <= 20 ? 0.6 : p.age <= 23 ? 0.4 : p.age <= 25 ? 0.2 : 0;
  return p.ovr + upside * w;
}

/** Base value from level, upside and age. */
export function baseValue(p: Player): number {
  const r = valuationRating(p);
  let v = 90_000 * Math.pow(1.12, r - 50);
  if (p.age >= 30) v *= Math.pow(0.82, p.age - 29);
  return v;
}

/** Form factor from this season's numbers versus what the rating predicts. */
export function formFactor(p: Player): number {
  const s = p.stats;
  if (s.min < 150) return 1;
  const effPer36 = (efficiency(s) / s.min) * 36;
  const expected = 4 + (p.ovr - 40) * 0.42;
  return clamp(1 + (effPer36 - expected) * 0.02, 0.85, 1.15);
}

export function contractFactor(p: Player): number {
  if (!p.contract) return 0.7; // free agent: no fee expected
  const yearsF = p.contract.yearsLeft <= 1 ? 0.75 : p.contract.yearsLeft === 2 ? 0.9 : 1;
  const overpay = p.contract.salary / Math.max(1, fairSalary(p.ovr, p.age));
  const payF = overpay > 1.2 ? clamp(1 - (overpay - 1.2) * 0.3, 0.6, 1) : 1;
  return yearsF * payF;
}

/**
 * Market factor: how the league has actually paid for similar players
 * (similar OVR, age, position group) in the last two seasons. With few
 * comparable sales the factor shrinks towards 1.
 */
export function marketFactor(p: Player, sales: readonly TransferRecord[], season: number): number {
  const big = p.position === 'PF' || p.position === 'C';
  let sum = 0;
  let n = 0;
  for (const s of sales) {
    if (s.kind !== 'transfer' || s.fee <= 0 || s.valueAtSale <= 0) continue;
    if (season - s.season > 2) continue;
    if (Math.abs(s.ovr - p.ovr) > 4 || Math.abs(s.age - p.age) > 2) continue;
    const sBig = s.position === 'PF' || s.position === 'C';
    if (sBig !== big) continue;
    sum += s.fee / s.valueAtSale;
    n++;
  }
  if (n === 0) return 1;
  const avg = clamp(sum / n, 0.5, 2);
  return 1 + (avg - 1) * (n / (n + 5));
}

export function computeMarketValue(p: Player, league: League): number {
  if (p.status === 'retired') return 0;
  const v = baseValue(p) * formFactor(p) * contractFactor(p) * marketFactor(p, league.transfers, league.season) * (1 + (p.buzz ?? 0));
  return Math.round(v / 1000) * 1000;
}

export function refreshMarketValues(league: League): void {
  // Only recent paid transfers matter for comparable sales: filter once, not per player.
  const recent = league.transfers.filter((s) => s.kind === 'transfer' && s.fee > 0 && s.valueAtSale > 0 && league.season - s.season <= 2);
  const view = recent.length === league.transfers.length ? league : { ...league, transfers: recent };
  for (const p of Object.values(league.players)) {
    if (p.status === 'retired') continue;
    const v = computeMarketValue(p, view);
    if (v !== p.marketValue) p.valuePrev = p.marketValue;
    else delete p.valuePrev;
    p.marketValue = v;
  }
}
