/** Club kits: the design a manager chose, or a stable one picked from the club id. */
import { hash01 } from './rng.js';
import { JERSEY_PATTERNS, type JerseyDesign, type JerseyPattern, type Team } from './types.js';

const AUTO: JerseyPattern[] = ['plain', 'plain', 'plain', 'sides', 'sides', 'band', 'stripes', 'sash', 'fade', 'split', 'pins'];

export function jerseyOf(team: Pick<Team, 'id' | 'colors' | 'jersey'>): JerseyDesign {
  if (team.jersey) return team.jersey;
  return { pattern: AUTO[Math.floor(hash01('kit', team.id) * AUTO.length)]!, base: team.colors[0], accent: team.colors[1] };
}

const HEX = /^#[0-9a-fA-F]{6}$/;

/** A kit sent from the UI, checked. Null when malformed. */
export function cleanJersey(x: unknown): JerseyDesign | null {
  if (!x || typeof x !== 'object') return null;
  const j = x as Record<string, unknown>;
  if (!JERSEY_PATTERNS.includes(j.pattern as JerseyPattern)) return null;
  if (typeof j.base !== 'string' || !HEX.test(j.base) || typeof j.accent !== 'string' || !HEX.test(j.accent)) return null;
  if (j.base.toLowerCase() === j.accent.toLowerCase()) return null;
  return { pattern: j.pattern as JerseyPattern, base: j.base.toLowerCase(), accent: j.accent.toLowerCase() };
}
