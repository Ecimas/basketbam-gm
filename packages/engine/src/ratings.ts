import type { AttributeKey, Attributes, Position } from './types.js';
import { ATTRIBUTE_KEYS, POSITIONS } from './types.js';
import { clamp } from './rng.js';

type Weights = Attributes & { height: number };

/** How much each attribute (and height) matters to the overall rating per position. Each row sums to 1. */
export const OVR_WEIGHTS: Record<Position, Weights> = {
  PG: { strength: .02, speed: .08, jumping: .02, stamina: .03, inside: .04, dunk: .01, mid: .08, three: .12, ft: .03, handling: .16, passing: .16, offIq: .06, perimDef: .09, intDef: .01, steal: .05, block: 0, defIq: .02, rebound: .02, height: 0 },
  SG: { strength: .02, speed: .08, jumping: .04, stamina: .03, inside: .06, dunk: .02, mid: .11, three: .16, ft: .04, handling: .10, passing: .07, offIq: .05, perimDef: .10, intDef: .01, steal: .04, block: .01, defIq: .03, rebound: .03, height: 0 },
  SF: { strength: .04, speed: .06, jumping: .05, stamina: .03, inside: .08, dunk: .03, mid: .10, three: .12, ft: .03, handling: .06, passing: .05, offIq: .05, perimDef: .10, intDef: .04, steal: .03, block: .02, defIq: .04, rebound: .07, height: 0 },
  PF: { strength: .07, speed: .03, jumping: .05, stamina: .03, inside: .13, dunk: .04, mid: .07, three: .05, ft: .02, handling: .02, passing: .03, offIq: .04, perimDef: .04, intDef: .11, steal: .02, block: .05, defIq: .04, rebound: .14, height: .02 },
  C: { strength: .08, speed: .01, jumping: .05, stamina: .02, inside: .15, dunk: .05, mid: .03, three: .01, ft: .02, handling: .01, passing: .03, offIq: .03, perimDef: .02, intDef: .14, steal: .01, block: .09, defIq: .04, rebound: .16, height: .05 },
};

/** Typical attribute deviation from a player's base talent, per position. */
export const POSITION_PROFILE: Record<Position, Attributes> = {
  PG: { strength: -8, speed: 10, jumping: -2, stamina: 4, inside: -8, dunk: -14, mid: 0, three: 4, ft: 6, handling: 12, passing: 12, offIq: 4, perimDef: 6, intDef: -18, steal: 6, block: -22, defIq: 0, rebound: -16 },
  SG: { strength: -6, speed: 8, jumping: 2, stamina: 4, inside: -4, dunk: -6, mid: 4, three: 8, ft: 6, handling: 4, passing: 0, offIq: 0, perimDef: 6, intDef: -14, steal: 4, block: -18, defIq: 0, rebound: -12 },
  SF: { strength: 0, speed: 4, jumping: 4, stamina: 4, inside: 0, dunk: 2, mid: 2, three: 2, ft: 2, handling: -2, passing: -2, offIq: 0, perimDef: 4, intDef: -4, steal: 2, block: -8, defIq: 0, rebound: -5 },
  PF: { strength: 6, speed: -4, jumping: 4, stamina: 2, inside: 6, dunk: 4, mid: 0, three: -6, ft: -4, handling: -10, passing: -6, offIq: 0, perimDef: -4, intDef: 6, steal: -4, block: 4, defIq: 0, rebound: 8 },
  C: { strength: 10, speed: -10, jumping: 2, stamina: 0, inside: 10, dunk: 6, mid: -6, three: -18, ft: -10, handling: -16, passing: -8, offIq: 0, perimDef: -12, intDef: 12, steal: -8, block: 12, defIq: 0, rebound: 14 },
};

export const HEIGHT_BY_POSITION: Record<Position, { mean: number; sd: number }> = {
  PG: { mean: 188, sd: 5 },
  SG: { mean: 195, sd: 4 },
  SF: { mean: 201, sd: 4 },
  PF: { mean: 206, sd: 4 },
  C: { mean: 211, sd: 4 },
};

/** Height rating (1-99) from height and wingspan in centimetres. */
export function heightRating(heightCm: number, wingspanCm: number): number {
  return clamp(50 + (heightCm + (wingspanCm - heightCm) * 0.5 - 200) * 2.2, 1, 99);
}

export function positionalOvr(attrs: Attributes, pos: Position, heightCm = HEIGHT_BY_POSITION[pos].mean, wingspanCm = heightCm + 4): number {
  const w = OVR_WEIGHTS[pos];
  let sum = heightRating(heightCm, wingspanCm) * w.height;
  for (const k of ATTRIBUTE_KEYS) sum += attrs[k] * w[k];
  return sum;
}

/**
 * The position profile itself lifts the weighted sum (a PG is generated with
 * high handling, which PG weights reward). Remove that bias so the same base
 * talent gives the same OVR at every position.
 */
const PROFILE_BIAS: Record<Position, number> = Object.fromEntries(
  POSITIONS.map((p) => {
    const avgHeight = heightRating(HEIGHT_BY_POSITION[p].mean, HEIGHT_BY_POSITION[p].mean + 4);
    const attrBias = ATTRIBUTE_KEYS.reduce((s, k) => s + POSITION_PROFILE[p][k] * OVR_WEIGHTS[p][k], 0);
    return [p, attrBias + (avgHeight - 50) * OVR_WEIGHTS[p].height];
  }),
) as Record<Position, number>;

/** Overall rating: weighted attributes for the player's position, stretched so stars stand out. */
export function computeOvr(attrs: Attributes, pos: Position, heightCm?: number, wingspanCm?: number): number {
  const raw = positionalOvr(attrs, pos, heightCm, wingspanCm) - PROFILE_BIAS[pos];
  // Stretch around 50 a little so the top of the league reaches the high 70s/80s.
  return Math.round(clamp(50 + (raw - 50) * 1.1, 1, 99));
}

export function positionDistance(a: Position, b: Position): number {
  return Math.abs(POSITIONS.indexOf(a) - POSITIONS.indexOf(b));
}

/** Best position for a set of attributes (used when a player's game changes). */
export function bestPosition(attrs: Attributes, heightCm: number): Position {
  let best: Position = 'SF';
  let bestScore = -Infinity;
  for (const p of POSITIONS) {
    const h = HEIGHT_BY_POSITION[p];
    const heightPenalty = Math.abs(heightCm - h.mean) / h.sd;
    const score = positionalOvr(attrs, p, heightCm) - heightPenalty * 2.5;
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best;
}

/** Finishing near the basket: touch plus the ability to dunk. */
export function finishing(a: Attributes): number {
  return a.inside * 0.65 + a.dunk * 0.35;
}

export function offensiveRating(a: Attributes): number {
  return 0.3 * finishing(a) + 0.22 * a.mid + 0.26 * a.three + 0.1 * a.handling + 0.12 * a.offIq;
}

/** Badges are information only: they name a player's clear strengths. */
export const BADGES: { id: string; name: string; test: (a: Attributes, heightCm: number) => boolean }[] = [
  { id: 'sniper', name: 'Snaiperis', test: (a) => a.three >= 75 },
  { id: 'wall', name: 'Siena', test: (a) => a.intDef >= 75 && a.block >= 65 },
  { id: 'conductor', name: 'Dirigentas', test: (a) => a.passing >= 75 && a.offIq >= 65 },
  { id: 'athlete', name: 'Atletas', test: (a) => a.speed >= 75 && a.jumping >= 70 },
  { id: 'finisher', name: 'Baigėjas', test: (a) => finishing(a) >= 75 },
  { id: 'glass', name: 'Lentų valdovas', test: (a) => a.rebound >= 75 },
  { id: 'lock', name: 'Spyna', test: (a) => a.perimDef >= 75 && a.defIq >= 60 },
  { id: 'thief', name: 'Vagis', test: (a) => a.steal >= 75 },
];

export function badgesOf(a: Attributes, heightCm: number): string[] {
  return BADGES.filter((b) => b.test(a, heightCm)).map((b) => b.name);
}

export const clampAttr = (v: number): number => Math.round(clamp(v, 1, 99));

export function mapAttributes(f: (k: AttributeKey) => number): Attributes {
  const out = {} as Attributes;
  for (const k of ATTRIBUTE_KEYS) out[k] = f(k);
  return out;
}
