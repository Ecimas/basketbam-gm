import type { League, Team } from './types.js';

export interface TeamBranding {
  name: string;
  abbrev: string;
  colors: [string, string];
  city?: string;
}

/**
 * A new human manager takes over an AI club: renames it and inherits roster,
 * contracts, finances, academy, history and table position.
 */
export function takeOverTeam(league: League, teamId: string, userId: string, branding: TeamBranding): Team {
  const team = league.teams.find((t) => t.id === teamId);
  if (!team) throw new Error('team not found');
  if (team.controller !== 'ai') throw new Error('team is already managed by a person');
  if (league.teams.some((t) => t.ownerUserId === userId)) throw new Error('one club per person per league');
  team.controller = 'human';
  team.ownerUserId = userId;
  team.name = branding.name.trim().slice(0, 30);
  team.abbrev = branding.abbrev.trim().toUpperCase().slice(0, 4);
  team.colors = branding.colors;
  if (branding.city) team.city = branding.city.trim().slice(0, 30);
  return team;
}

/** Inactive manager: the club goes back to the AI and the slot opens for someone new. */
export function releaseToAi(league: League, teamId: string): Team {
  const team = league.teams.find((t) => t.id === teamId);
  if (!team) throw new Error('team not found');
  team.controller = 'ai';
  team.ownerUserId = null;
  return team;
}
