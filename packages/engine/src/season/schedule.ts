import type { Rng } from '../rng.js';
import type { League, ScheduledGame } from '../types.js';

/**
 * Round-robin (circle method), repeated `config.meetings` times with home and
 * away swapped each cycle. Default 16 teams x 2 meetings -> 30 rounds of 8 games.
 */
export function createSchedule(league: League, rng: Rng): ScheduledGame[] {
  const ids = rng.shuffle(league.teams.map((t) => t.id));
  if (ids.length % 2 === 1) ids.push('BYE');
  const n = ids.length;
  const firstHalf: [string, string][][] = [];
  const arr = [...ids];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i] as string;
      const b = arr[n - 1 - i] as string;
      if (a === 'BYE' || b === 'BYE') continue;
      // Alternate home/away so nobody gets long home or away streaks.
      pairs.push((r + i) % 2 === 0 ? [a, b] : [b, a]);
    }
    firstHalf.push(pairs);
    // rotate all but the first
    const last = arr.pop() as string;
    arr.splice(1, 0, last);
  }
  const rounds: [string, string][][] = [];
  for (let m = 0; m < league.config.meetings; m++) {
    for (const pairs of firstHalf) rounds.push(m % 2 === 0 ? pairs : pairs.map(([h, a]) => [a, h] as [string, string]));
  }
  const games: ScheduledGame[] = [];
  rounds.forEach((pairs, round) => {
    for (const [homeId, awayId] of pairs) {
      games.push({ id: `S${league.season}R${round}${homeId}${awayId}`, round, homeId, awayId, playoff: false, result: null });
    }
  });
  balanceVenues(games);
  return games;
}

/**
 * Spread home and away games: each club alternates as far as possible, and a
 * pair that meets again swaps venues. Only games not played yet are changed,
 * so it is safe to run on a season in progress. Deterministic (no randomness).
 */
export function balanceVenues(games: ScheduledGame[]): void {
  const regular = games.filter((g) => !g.playoff).sort((a, b) => a.round - b.round);
  const diff = new Map<string, number>(); // homes minus aways so far
  const last = new Map<string, 'h' | 'a'>();
  const met = new Map<string, string>(); // pair key -> home club of the earlier meeting
  const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const note = (g: ScheduledGame) => {
    diff.set(g.homeId, (diff.get(g.homeId) ?? 0) + 1);
    diff.set(g.awayId, (diff.get(g.awayId) ?? 0) - 1);
    last.set(g.homeId, 'h');
    last.set(g.awayId, 'a');
  };
  for (const g of regular) {
    const key = pairKey(g.homeId, g.awayId);
    if (!g.result) {
      const earlier = met.get(key);
      let home: string;
      const [a, b] = [g.homeId, g.awayId];
      if (earlier) home = earlier === a ? b : a;
      else {
        const da = diff.get(a) ?? 0;
        const db = diff.get(b) ?? 0;
        const la = last.get(a);
        const lb = last.get(b);
        if (la && lb && la !== lb) home = la === 'a' ? a : b;
        else if (da !== db) home = da < db ? a : b;
        else home = a;
      }
      if (home !== g.homeId) {
        g.awayId = g.homeId;
        g.homeId = home;
      }
    }
    met.set(key, met.has(key) ? met.get(key)! : g.homeId);
    note(g);
  }
}

export function roundCount(league: League): number {
  let max = -1;
  for (const g of league.schedule) if (!g.playoff && g.round > max) max = g.round;
  return max + 1;
}
