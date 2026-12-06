/**
 * Press conferences around big games (people's clubs).
 *
 * After a game day a journalist may ask the manager 1-3 questions about the
 * next game, a losing streak, a star's form, transfer rumours, the referees
 * or a young player. Every question has 3-4 answers in different tones
 * (supportive, demanding, calm, provocative). Answers move players' morale
 * (depending on their character), the fans' mood and the next opponent's
 * motivation, and they appear in the league news.
 * Not answering is fine: the club's spokesperson says something neutral.
 */
import { addExpense, clamp, moraleOf, rosterOf, sortedStandings, type League, type Player, type Rng, type Team } from '@basketbam/engine';
import type { ActionResult, NewsItem, PressDto } from './dto.js';
import type { ClubSession, GameWorld, ManagerState } from './world.js';

export type PressTopic = 'bigGame' | 'streak' | 'star' | 'rumor' | 'referees' | 'youth';
export type PressTone = 'support' | 'pressure' | 'calm' | 'provoke';

export const PRESS_TONES: Record<PressTopic, PressTone[]> = {
  bigGame: ['calm', 'support', 'pressure', 'provoke'],
  streak: ['support', 'pressure', 'calm'],
  star: ['support', 'pressure', 'calm'],
  rumor: ['support', 'calm', 'pressure'],
  referees: ['calm', 'support', 'provoke'],
  youth: ['support', 'calm', 'pressure'],
};

export interface PressQuestion {
  id: number;
  topic: PressTopic;
  playerId?: string;
  oppId?: string;
  answer?: PressTone;
  /** What the answer did (shown after answering). */
  effect?: { team: number; fans: number; player: number; fired: boolean; fine: number };
}

export interface PressConference {
  day: number;
  questions: PressQuestion[];
  /** Opponent of the coming game. */
  oppId?: string;
  done?: boolean;
  /** Game day the last question was answered (the card shows the outcome that day). */
  doneDay?: number;
}

export const PRESS = {
  /** Chance of a conference on a day without a big game (when there is a topic). */
  chance: 0.3,
  /** Edge for every player of the opponent fired up by a provocation (next game against us). */
  provokeEdge: 0.012,
  refFine: 5_000,
  /** Days between conferences at least. */
  gap: 3,
};

function addMorale(p: Player | undefined, d: number): void {
  if (p) p.morale = Math.round(clamp(moraleOf(p) + d, 0, 100) * 10) / 10;
}

function fans(team: Team, d: number): void {
  team.finances.mood = clamp(team.finances.mood + d, 0, 100);
}

function lockerMood(team: Team, d: number): void {
  if (team.locker) team.locker.mood = clamp(team.locker.mood + d, 0, 100);
}

/** Thick-skinned players take criticism as a challenge. */
function thickSkin(p: Player): boolean {
  return (p.traits.composure + p.traits.ambition) / 2 >= 0.55;
}

function myGames(lg: League, me: string) {
  return lg.schedule.filter((g) => g.result && (g.homeId === me || g.awayId === me));
}

/** What the journalists want to know today (most newsworthy first). */
export function pressTopics(lg: League, team: Team, m: ManagerState, oppId: string | null, rng: Rng): PressQuestion[] {
  const me = team.id;
  const out: Omit<PressQuestion, 'id'>[] = [];
  const roster = rosterOf(lg, me);
  const games = myGames(lg, me);
  const won = (g: (typeof games)[number]) => (g.homeId === me ? g.result!.homeScore > g.result!.awayScore : g.result!.awayScore > g.result!.homeScore);
  // Big game: playoffs, or an opponent close in the table in the top half, or the leader.
  if (oppId) {
    const table = sortedStandings(lg).map((r) => r.teamId);
    const a = table.indexOf(me);
    const b = table.indexOf(oppId);
    const playoff = lg.phase === 'playoffs';
    const close = a >= 0 && b >= 0 && Math.abs(a - b) <= 2 && Math.min(a, b) < table.length / 2;
    if (playoff || close || b === 0) out.push({ topic: 'bigGame', oppId });
  }
  let streak = 0;
  for (let i = games.length - 1; i >= 0 && !won(games[i]!); i--) streak++;
  if (streak >= 3) out.push({ topic: 'streak' });
  const last = games.at(-1);
  if (last && !won(last)) {
    const margin = Math.abs(last.result!.homeScore - last.result!.awayScore);
    if (margin <= 3) out.push({ topic: 'referees' });
  }
  // The best player in poor form.
  const star = [...roster].sort((x, y) => y.ovr - x.ovr)[0];
  const eff = star?.recentEff ?? [];
  if (star && eff.length >= 4) {
    const recent = eff.slice(-2).reduce((s, x) => s + x, 0) / 2;
    const usual = eff.slice(0, -2).reduce((s, x) => s + x, 0) / Math.max(1, eff.length - 2);
    if (recent < usual - 4) out.push({ topic: 'star', playerId: star.id });
  }
  const rumor = m.incoming.find((o) => !o.kind && lg.players[o.playerId]?.teamId === me);
  if (rumor) out.push({ topic: 'rumor', playerId: rumor.playerId });
  const kid = roster.filter((p) => p.age <= 21 && (p.recentEff?.at(-1) ?? 0) >= 18).sort((x, y) => (y.recentEff?.at(-1) ?? 0) - (x.recentEff?.at(-1) ?? 0))[0];
  if (kid) out.push({ topic: 'youth', playerId: kid.id });
  if (out.length === 0) return [];
  // The big game is always asked about; the rest in random order, at most 3 questions.
  const [first, ...rest] = out[0]!.topic === 'bigGame' ? out : [undefined, ...out];
  const shuffled = [...rest];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
  }
  const pick = [...(first ? [first] : []), ...shuffled].filter(Boolean).slice(0, 3) as Omit<PressQuestion, 'id'>[];
  return pick.map((q, i) => ({ ...q, id: i + 1 }));
}

export interface PressEffect {
  morale: { playerId: string; d: number }[];
  team: number;
  fans: number;
  fired: boolean;
  fine: number;
}

/** Apply one answer. */
export function answerEffect(lg: League, team: Team, q: PressQuestion, tone: PressTone): PressEffect {
  const roster = rosterOf(lg, team.id);
  const p = q.playerId ? lg.players[q.playerId] : undefined;
  const e: PressEffect = { morale: [], team: 0, fans: 0, fired: false, fine: 0 };
  const one = (pl: Player | undefined, d: number) => {
    if (!pl) return;
    addMorale(pl, d);
    e.morale.push({ playerId: pl.id, d });
  };
  const all = (f: (pl: Player) => number) => {
    let sum = 0;
    for (const pl of roster) {
      const d = f(pl);
      addMorale(pl, d);
      sum += d;
    }
    e.team = roster.length ? Math.round((sum / roster.length) * 10) / 10 : 0;
  };
  switch (q.topic) {
    case 'bigGame':
      if (tone === 'support') all(() => 2);
      else if (tone === 'calm') all(() => 1);
      else if (tone === 'pressure') {
        all((pl) => (thickSkin(pl) ? 2 : -2));
        e.fans = 2;
      } else {
        all(() => 2);
        e.fans = 4;
        e.fired = true;
      }
      break;
    case 'streak':
      if (tone === 'support') {
        all(() => 3);
        e.fans = -1;
      } else if (tone === 'pressure') {
        all((pl) => (thickSkin(pl) ? 2 : -3));
        e.fans = 3;
      } else {
        all(() => 1);
        e.fans = 1;
      }
      break;
    case 'star':
    case 'youth':
      if (tone === 'support') {
        one(p, q.topic === 'youth' ? 7 : 6);
        lockerMood(team, 1);
      } else if (tone === 'pressure') one(p, p && thickSkin(p) ? 4 : -7);
      else one(p, 1);
      if (q.topic === 'youth' && tone === 'support') e.fans = 1;
      break;
    case 'rumor':
      if (tone === 'support') {
        one(p, p ? Math.round(5 + p.traits.loyalty * 5) : 5);
        e.fans = 2;
      } else if (tone === 'calm') {
        one(p, p && p.traits.ambition > 0.6 ? 3 : -4);
        e.fans = -2;
      } else one(p, -5);
      break;
    case 'referees':
      if (tone === 'calm') e.fans = -1;
      else if (tone === 'support') all(() => 2);
      else {
        e.fans = 3;
        e.fine = PRESS.refFine;
      }
      break;
  }
  if (e.fans) fans(team, e.fans);
  if (e.team) lockerMood(team, e.team > 0 ? 1 : -1);
  if (e.fine) {
    addExpense(team, 'fines', e.fine);
  }
  return e;
}

// ---------- game layer ----------

/** After a game day: maybe call a press conference for the next game. An open one expires. */
export function pressAfterDay(g: GameWorld, c: ClubSession, rng: Rng): NewsItem[] {
  const m = c.m;
  const out: NewsItem[] = [];
  const day = g.save.day;
  if (m.press && !m.press.done) m.press = undefined; // nobody came: the spokesperson answered
  if (m.press && day - m.press.day < PRESS.gap) return out;
  const lg = c.myLeague;
  if (lg.phase === 'offseason') return out;
  const oppId = c.overview().nextGame?.opponent.id ?? null;
  const qs = pressTopics(lg, c.myTeam, m, oppId, rng);
  if (qs.length === 0) return out;
  const big = qs.some((q) => q.topic === 'bigGame');
  if (!big && !rng.chance(PRESS.chance)) return out;
  m.press = { day, questions: qs, ...(oppId ? { oppId } : {}) };
  out.push(c.addNews('pressCall', { n: qs.length }));
  return out;
}

export function pressQuery(g: GameWorld, c: ClubSession): PressDto | null {
  const pc = c.m.press;
  if (!pc) return null;
  const lg = c.myLeague;
  const nameOf = (id?: string) => {
    const p = id ? lg.players[id] : undefined;
    return p ? `${p.firstName} ${p.lastName}` : '';
  };
  const opp = pc.oppId ? g.findTeam(pc.oppId) : undefined;
  return {
    done: !!pc.done,
    opponent: opp ? (opp.city ? `${opp.city} ${opp.name}` : opp.name) : '',
    questions: pc.questions.map((q) => ({
      id: q.id,
      topic: q.topic,
      player: nameOf(q.playerId),
      playerId: q.playerId ?? null,
      tones: PRESS_TONES[q.topic],
      answer: q.answer ?? null,
      effect: q.effect ?? null,
    })),
  };
}

export function pressAnswerAction(g: GameWorld, c: ClubSession, questionId: number, tone: string): ActionResult {
  const pc = c.m.press;
  const q = pc?.questions.find((x) => x.id === questionId);
  if (!pc || pc.done || !q) return { ok: false, reason: 'gone' };
  if (q.answer) return { ok: false, reason: 'answered' };
  if (!PRESS_TONES[q.topic].includes(tone as PressTone)) return { ok: false, reason: 'badChoice' };
  q.answer = tone as PressTone;
  const lg = c.myLeague;
  const team = c.myTeam;
  const e = answerEffect(lg, team, q, q.answer);
  q.effect = { team: e.team, fans: e.fans, player: e.morale.length === 1 ? e.morale[0]!.d : 0, fired: e.fired, fine: e.fine };
  if (e.fired && q.oppId) {
    const opp = g.findTeam(q.oppId);
    if (opp) opp.pressFire = { vsId: team.id, edge: PRESS.provokeEdge };
  }
  if (pc.questions.every((x) => x.answer)) {
    pc.done = true;
    pc.doneDay = g.save.day;
  }
  // The league reads it: news for every person in the division (the opponent first).
  const quote = { team: c.myTeam.city ? `${team.city} ${team.name}` : team.name, topic: q.topic, tone: q.answer, player: q.playerId ? `${lg.players[q.playerId]?.lastName ?? ''}` : '' };
  for (const other of Object.values(g.save.managers)) {
    if (other.teamId === team.id) continue;
    if (!lg.teams.some((t) => t.id === other.teamId)) continue;
    const s = g.session(other.teamId);
    s.addNews(other.teamId === q.oppId && e.fired ? 'pressProvoked' : 'pressQuote', quote);
  }
  return { ok: true };
}

export function pressSkipAction(c: ClubSession): ActionResult {
  const pc = c.m.press;
  if (!pc || pc.done) return { ok: false, reason: 'gone' };
  pc.done = true;
  return { ok: true };
}
