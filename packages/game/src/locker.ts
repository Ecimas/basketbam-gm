/**
 * Locker room of a person's club: the relationship map, mood, open event and
 * the answer to it. The engine does the work (season/locker.ts).
 */
import {
  LOCKER,
  LOCKER_CHOICES,
  applyChoice,
  chemistryOf,
  leadersOf,
  lockerBonds,
  lockerDay,
  moodTarget,
  moraleOf,
  newLocker,
  rosterOf,
  type League,
  type LockerChoice,
  type LockerEvent,
  type Team,
} from '@basketbam/engine';
import type { ActionResult, LockerDto, NewsItem } from './dto.js';
import type { ClubSession, GameWorld } from './world.js';

function nameOf(lg: League, id: string | undefined): string {
  const p = id ? lg.players[id] : undefined;
  return p ? `${p.firstName} ${p.lastName}` : '?';
}

function eventDto(lg: League, ev: LockerEvent): NonNullable<LockerDto['event']> {
  return {
    id: ev.id,
    kind: ev.kind,
    a: { id: ev.a, name: nameOf(lg, ev.a) },
    b: ev.b ? { id: ev.b, name: nameOf(lg, ev.b) } : null,
    choices: LOCKER_CHOICES[ev.kind],
    daysLeft: ev.daysLeft,
    ...(ev.kind === 'dinner' ? { cost: LOCKER.dinnerCost } : {}),
  };
}

export function ensureLocker(team: Team): void {
  team.locker ??= newLocker();
}

export function lockerQuery(c: ClubSession): LockerDto {
  const lg = c.myLeague;
  const team = c.myTeam;
  ensureLocker(team);
  const locker = team.locker!;
  const bonds = lockerBonds(lg, team);
  const inMap = new Set(bonds.flatMap((b) => [b.a, b.b]));
  const leaders = new Set(leadersOf(lg, team).map((p) => p.id));
  const players = rosterOf(lg, team.id)
    .filter((p) => inMap.has(p.id))
    .sort((a, b) => team.rotation.indexOf(a.id) - team.rotation.indexOf(b.id))
    .map((p) => {
      const mine = bonds.filter((b) => b.a === p.id || b.b === p.id);
      return {
        id: p.id,
        name: `${p.firstName} ${p.lastName}`,
        initials: `${p.firstName[0] ?? ''}${p.lastName[0] ?? ''}`,
        position: p.position,
        morale: Math.round(moraleOf(p)),
        captain: p.id === team.captainId,
        leader: leaders.has(p.id),
        young: p.age <= 21,
        complaining: locker.complaining.includes(p.id),
        friends: mine.filter((b) => b.parts.value >= LOCKER.friend).length,
        rivals: mine.filter((b) => b.parts.value <= LOCKER.rival).length,
      };
    });
  return {
    mood: Math.round(locker.mood),
    target: Math.round(moodTarget(lg, team)),
    moodLog: locker.moodLog.map((x) => Math.round(x)),
    chemistry: Math.round(chemistryOf(team)),
    trainingPct: Math.round((locker.mood - 50) * LOCKER.growthPerMood * 100),
    players,
    bonds: bonds
      .filter((b) => b.parts.value >= LOCKER.friend || b.parts.value <= LOCKER.rival)
      .map((b) => ({
        a: b.a,
        b: b.b,
        value: b.parts.value,
        reasons: [
          ...(b.parts.together > 0 ? ['together'] : []),
          ...(b.parts.academy ? ['academy'] : []),
          ...(b.parts.age ? ['age'] : []),
          ...(b.parts.spot ? ['spot'] : []),
          ...(b.parts.ego ? ['ego'] : []),
          ...(b.parts.events > 0 ? ['eventsUp'] : b.parts.events < 0 ? ['eventsDown'] : []),
        ],
      })),
    event: locker.event ? eventDto(lg, locker.event) : null,
    log: locker.log.map((l) => ({ kind: l.kind, choice: l.choice, a: nameOf(lg, l.a), b: l.b ? nameOf(lg, l.b) : null, failed: !!l.failed, season: l.season, round: l.round + 1 })),
    complaining: locker.complaining.map((id) => ({ id, name: nameOf(lg, id) })),
  };
}

export function lockerChoiceAction(g: GameWorld, c: ClubSession, eventId: number, choice: string): ActionResult {
  const team = c.myTeam;
  const ev = team.locker?.event;
  if (!ev || ev.id !== eventId) return { ok: false, reason: 'gone' };
  const r = applyChoice(c.myLeague, team, choice as LockerChoice, g.rng());
  if (!r.ok) return { ok: false, reason: r.reason ?? 'gone' };
  return r.failed ? { ok: true, message: 'talkFailed' } : { ok: true };
}

/** After a game day: the locker room of every person's club moves; news for new events and complaints. */
export function lockerAfterDay(g: GameWorld, c: ClubSession, won: boolean | null): NewsItem[] {
  const lg = c.myLeague;
  const team = c.myTeam;
  ensureLocker(team);
  const r = lockerDay(lg, team, g.rng(), won);
  const out: NewsItem[] = [];
  if (r.newEvent) out.push(c.addNews('lockerEvent', { event: r.newEvent.kind, player: nameOf(lg, r.newEvent.a), other: r.newEvent.b ? nameOf(lg, r.newEvent.b) : '' }));
  for (const id of r.complained ?? []) out.push(c.addNews('pressComplaint', { player: nameOf(lg, id), playerId: id }));
  return out;
}
