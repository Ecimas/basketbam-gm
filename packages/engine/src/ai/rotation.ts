import type { League, Player, Position, Tactics, Team } from '../types.js';
import { POSITIONS } from '../types.js';
import { positionDistance } from '../ratings.js';
import { scoutedPotential } from '../scouting.js';
import { RULES } from '../constants.js';

export function rosterOf(league: League, teamId: string): Player[] {
  return Object.values(league.players).filter((p) => p.teamId === teamId && p.status === 'roster');
}

/**
 * Most first-team players a club may hold. Clubs run by people have no maximum
 * (only the 12-man game squad is limited; wages are the real limit). AI clubs keep RULES.rosterMax.
 */
export function rosterCap(team: Pick<Team, 'controller'> | undefined): number {
  return team && team.controller === 'human' ? Infinity : RULES.rosterMax;
}

/** A person sent this first-team player down to play for the second team (AI clubs ignore the flag). */
export function isSentDown(team: Pick<Team, 'id' | 'controller'> | undefined, p: Player): boolean {
  return !!team && team.controller === 'human' && p.status === 'roster' && p.teamId === team.id && p.secondTeam === team.id;
}

export function academyOf(league: League, teamId: string): Player[] {
  return Object.values(league.players).filter((p) => p.teamId === teamId && p.status === 'academy');
}

/** How much a team values giving minutes to a player (rebuilders favour youth). */
function rotationScore(team: Team, p: Player): number {
  let s = p.ovr;
  if (team.strategy === 'rebuild' && p.age <= 23) s += Math.min(4, (scoutedPotential(team, p) - p.ovr) * 0.15);
  return s;
}

/**
 * Build a rotation: the five starters cover PG..C (a player may start one spot
 * away from his natural position at a small penalty), then the bench by score.
 */
export function autoRotation(league: League, team: Team): string[] {
  const all = rosterOf(league, team.id);
  const down = all.filter((p) => isSentDown(team, p));
  const first = all.filter((p) => !isSentDown(team, p));
  const healthy = first.filter((p) => p.injuryGames === 0);
  const injured = first.filter((p) => p.injuryGames > 0);
  team.rotation = [...orderLineup(healthy, (p) => rotationScore(team, p)), ...injured, ...down].map((p) => p.id);
  return team.rotation;
}

/**
 * Order players for a game: five starters covering PG..C (one spot away from
 * the natural position at most, at a small penalty), then the rest by score.
 */
export function orderLineup(healthy: Player[], score: (p: Player) => number): Player[] {
  const byScore = [...healthy].sort((a, b) => score(b) - score(a));
  const slots: (Player | null)[] = [null, null, null, null, null];
  const used = new Set<string>();

  // Greedy: best players first, each to the best open slot for him.
  for (const p of byScore) {
    let bestSlot = -1;
    let bestPenalty = Infinity;
    POSITIONS.forEach((pos: Position, i) => {
      if (slots[i]) return;
      const d = positionDistance(p.position, pos);
      if (d <= 1 && d < bestPenalty) {
        bestPenalty = d;
        bestSlot = i;
      }
    });
    if (bestSlot >= 0) {
      // Only take a starting slot if no clearly better natural fit remains unassigned.
      const pos = POSITIONS[bestSlot] as Position;
      const rival = byScore.find((q) => !used.has(q.id) && q !== p && q.position === pos && score(q) > score(p) - 3 * bestPenalty);
      if (bestPenalty > 0 && rival) continue;
      slots[bestSlot] = p;
      used.add(p.id);
    }
    if (slots.every(Boolean)) break;
  }
  // Fill any hole with best remaining player.
  for (let i = 0; i < 5; i++) {
    if (slots[i]) continue;
    const p = byScore.find((q) => !used.has(q.id));
    if (p) {
      slots[i] = p;
      used.add(p.id);
    }
  }
  const starters = slots.filter((p): p is Player => p !== null);
  const bench = byScore.filter((p) => !used.has(p.id));
  return [...starters, ...bench];
}

function avg(players: Player[], f: (p: Player) => number): number {
  if (players.length === 0) return 50;
  return players.reduce((s, p) => s + f(p), 0) / players.length;
}

/** Choose tactics that suit the players the team has. */
export function autoTactics(league: League, team: Team): Tactics {
  const top = team.rotation
    .slice(0, 8)
    .map((id) => league.players[id])
    .filter((p): p is Player => p !== undefined);
  const speed = avg(top, (p) => p.attrs.speed);
  const stamina = avg(top, (p) => p.attrs.stamina);
  const three = avg(top, (p) => p.attrs.three);
  const inside = avg(top, (p) => p.attrs.inside);
  const perim = avg(top, (p) => p.attrs.perimDef);
  const interior = avg(top, (p) => p.attrs.intDef);
  const athletic = (speed + stamina) / 2;
  const pace = athletic > 58 ? 'fast' : athletic < 47 ? 'slow' : 'normal';
  const focus = three - inside > 4 ? 'three' : inside - three > 10 ? 'inside' : 'balanced';
  const defense = interior - perim > 6 ? 'zone' : 'man';
  return { pace, focus, defense };
}
