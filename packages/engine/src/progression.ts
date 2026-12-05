import { Rng, clamp } from './rng.js';
import type { Player } from './types.js';
import { ATTRIBUTE_KEYS } from './types.js';
import { clampAttr, computeOvr } from './ratings.js';
import { NEUTRAL_MODS, focusKeys, type ProgressionMods } from './staff.js';

const PHYSICAL = new Set(['speed', 'jumping', 'stamina', 'dunk']);

/** Share of a year's development spread over the regular season (in small steps) and applied in the off-season. */
export const IN_SEASON_SHARE = 0.4;
export const OFFSEASON_SHARE = 0.6;

/**
 * One off-season of development. Young players move towards their hidden
 * potential (faster with minutes and work ethic), players peak around 27-30,
 * then decline, athleticism first.
 */
export function developPlayer(p: Player, rng: Rng, minutesPlayed: number, academyBoost = 0, fraction = 1, ageUp = true, mods: ProgressionMods = NEUTRAL_MODS): void {
  const age = p.age;
  const gap = Math.max(0, p.pot - p.ovr);
  // Minutes, work ethic and academy quality speed up growth but do not raise the ceiling.
  const growthMult = clamp(0.8 + Math.min(0.3, minutesPlayed / 2500) + (p.traits.workEthic - 0.5) * 0.4 + academyBoost + mods.growth, 0.6, 1.4);
  let delta: number;
  if (age <= 21) delta = gap * 0.2 * growthMult + rng.normal(0, 1.5);
  else if (age <= 24) delta = gap * 0.25 * growthMult + rng.normal(0, 1.4);
  else if (age <= 27) delta = gap * 0.4 * growthMult + rng.normal(-0.2, 1.2);
  else if (age <= 30) delta = rng.normal(-0.6, 1.2);
  else if (age <= 32) delta = rng.normal(-2, 1.3);
  else delta = rng.normal(-3.4, 1.7);
  // Part of a year's change (weekly steps during the season, the rest in the off-season).
  delta *= fraction;
  // Cannot grow far past the hidden ceiling.
  if (p.ovr + delta > p.pot + 1) delta = Math.max(Math.min(delta, 0), p.pot + 1 - p.ovr);

  const target = p.ovr + delta;
  // Training focus: extra work on one group, a little less on the rest (same total).
  const focus = mods.focusStrength !== 0 ? new Set<string>(focusKeys(mods.focus)) : null;
  const focusShift = focus && focus.size > 0 ? mods.focusStrength * fraction : 0;
  for (const k of ATTRIBUTE_KEYS) {
    let d = delta + rng.normal(0, 1.4 * Math.sqrt(fraction));
    if (PHYSICAL.has(k)) {
      if (age >= 29) d -= (0.8 + (age - 29) * 0.35) * fraction * mods.physicalDecline;
      if (age <= 22) d += 0.4 * fraction;
    } else if ((k === 'offIq' || k === 'defIq') && age >= 26) {
      d += 0.8 * fraction; // experience
    } else if ((k === 'three' || k === 'mid' || k === 'ft') && age >= 29) {
      d += 0.5 * fraction; // shooting holds up longer than athleticism
    }
    if (focusShift !== 0 && focus) d += focus.has(k) ? focusShift : -focusShift * (focus.size / (ATTRIBUTE_KEYS.length - focus.size));
    p.attrs[k] = clampAttr(p.attrs[k] + d / 1.05);
  }
  p.ovr = computeOvr(p.attrs, p.position, p.heightCm, p.wingspanCm);
  // Nudge towards the planned change so attribute noise does not dominate.
  if (Math.abs(p.ovr - target) > 2 * Math.sqrt(fraction)) {
    const fix = (target - p.ovr) * 0.6;
    for (const k of ATTRIBUTE_KEYS) p.attrs[k] = clampAttr(p.attrs[k] + fix);
    p.ovr = computeOvr(p.attrs, p.position, p.heightCm, p.wingspanCm);
  }
  // Potential itself drifts a little for young players (late bloomers and busts), both ways.
  if (age <= 23 && ageUp) p.pot = Math.round(clamp(p.pot + rng.normal(-0.2, 1.5), 1, 99));
  if (p.pot < p.ovr) p.pot = p.ovr;
  if (age >= 27) p.pot = p.ovr;
  if (ageUp) p.age += 1;
}

export function injuryChance(minutes: number, age: number, injuryProne = 0.4): number {
  return (minutes / 30) * 0.0045 * (age >= 32 ? 1.4 : 1) * (0.5 + injuryProne * 1.25);
}

export function injuryLength(rng: Rng): number {
  const r = rng.next();
  if (r < 0.6) return rng.int(1, 3);
  if (r < 0.9) return rng.int(4, 10);
  return rng.int(11, 30);
}
