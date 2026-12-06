import type { GameReportDto, PlayEvent } from '../game/dto';

/**
 * Turns a finished game's play-by-play into 2D "scenes" to animate on a full court.
 * The engine logs who did what and from which zone, not where everybody stood,
 * so positions are drawn from a fixed formation plus a small, repeatable jitter
 * (the same game always replays the same way). Court units are metres, FIBA size.
 */

export const COURT_W = 28;
export const COURT_H = 15;
const MID_Y = COURT_H / 2;
/** Hoop centre distance from the baseline. */
const HOOP_X = 1.575;

export interface Pt {
  x: number;
  y: number;
}

/** A shot left on the court for the shot chart. */
export interface ShotMark extends Pt {
  side: 0 | 1;
  made: boolean;
  three: boolean;
  period: number;
}

export type BallKey = Pt & {
  /** 0..1 within the scene. */
  at: number;
  /** Height above the floor, 0..1, for the flight arc. */
  h?: number;
};

export type SceneKind = 'shot' | 'ft' | 'rebound' | 'steal' | 'turnover' | 'foul' | 'note' | 'periodEnd' | 'gameEnd' | 'start';

export interface Scene {
  kind: SceneKind;
  /** Index of the first play-by-play line this scene shows. */
  event: number;
  period: number;
  clock: number;
  score: [number, number];
  /** Team with the ball (colours the caption). */
  side: 0 | 1;
  /** Where each player on the floor ends up in this scene. */
  pos: Record<string, Pt>;
  onCourt: [string[], string[]];
  /** Ball path; empty keeps the ball where it was. */
  ball: BallKey[];
  /** Player named in the caption and highlighted. */
  focus?: string;
  /** Text lines (one or two events). */
  lines: PlayEvent[];
  /** Shot added to the chart when the scene ends. */
  mark?: ShotMark;
  made?: boolean;
  points?: number;
  /** Playback length at 1x speed, ms. */
  ms: number;
  /** A new possession starts here (for skip buttons). */
  possessionStart: boolean;
}

/** Small repeatable random numbers from a string. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function rand(seed: string): () => number {
  let a = hash(seed) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Side 0 (home) attacks the right basket in the first half, then they swap. */
export function attacksRight(side: 0 | 1, period: number): boolean {
  const firstHalf = period <= 2;
  return side === 0 ? firstHalf : !firstHalf;
}

export function hoop(side: 0 | 1, period: number): Pt {
  return { x: attacksRight(side, period) ? COURT_W - HOOP_X : HOOP_X, y: MID_Y };
}

/** A point given as (distance from own attacking baseline, y) turned into court coordinates. */
function toCourt(side: 0 | 1, period: number, dx: number, y: number): Pt {
  return { x: attacksRight(side, period) ? COURT_W - dx : dx, y };
}

/** Half-court offence spots by lineup slot (PG, SG, SF, PF, C), as distance from the baseline. */
const OFFENCE: Pt[] = [
  { x: 8.6, y: 7.5 },
  { x: 6.4, y: 2.6 },
  { x: 6.4, y: 12.4 },
  { x: 3.6, y: 10.8 },
  { x: 2.2, y: 4.6 },
];

function clampPt(p: Pt): Pt {
  return { x: Math.min(COURT_W - 0.4, Math.max(0.4, p.x)), y: Math.min(COURT_H - 0.4, Math.max(0.4, p.y)) };
}

/** Where a shot from a zone was taken (repeatable per event). */
export function shotSpot(zone: string | undefined, side: 0 | 1, period: number, r: () => number): Pt {
  const h = hoop(side, period);
  const dir = attacksRight(side, period) ? -1 : 1;
  const ang = (r() * 2 - 1) * (Math.PI / 2) * 0.92;
  let d: number;
  if (zone === 'three') {
    // Corner three about a third of the time.
    if (r() < 0.3) {
      const y = r() < 0.5 ? 0.6 + r() * 0.3 : COURT_H - 0.6 - r() * 0.3;
      return { x: h.x + dir * (0.3 + r() * 1.8), y };
    }
    d = 6.95 + r() * 0.9;
  } else if (zone === 'mid') d = 3.3 + r() * 2.9;
  else d = 0.6 + r() * 2.2;
  return clampPt({ x: h.x + dir * Math.cos(ang) * d, y: h.y + Math.sin(ang) * d });
}

function lerpPt(a: Pt, b: Pt, k: number): Pt {
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
}

const SHOTS = new Set(['made2', 'made3', 'miss2', 'miss3']);

/** Build every scene of the game. Returns [] when there is no play-by-play. */
export function buildScenes(r: GameReportDto): Scene[] {
  const evs = r.events;
  if (!evs || evs.length === 0) return [];
  const rng = rand(r.gameId);

  // Who is on the floor: starters first, then follow the substitutions.
  const nameToId = new Map<string, string>();
  const sideOf = new Map<string, 0 | 1>();
  const lineup: [string[], string[]] = [[], []];
  for (const s of [0, 1] as const) {
    for (const b of r.box[s]) {
      nameToId.set(`${s}:${b.name}`, b.playerId);
      sideOf.set(b.playerId, s);
    }
    const starters = r.box[s].filter((b) => b.starter).map((b) => b.playerId);
    const rest = r.box[s].filter((b) => !b.starter).map((b) => b.playerId);
    lineup[s] = [...starters, ...rest].slice(0, 5);
  }
  const idOf = (e: PlayEvent, other: boolean, side: 0 | 1): string | undefined => {
    if (!other) return e.playerId;
    if (e.otherId) return e.otherId;
    return e.other ? nameToId.get(`${side}:${e.other}`) : undefined;
  };
  /** Someone named in an event but not tracked on the floor replaces the least involved player. */
  const lastSeen = new Map<string, number>();
  const ensureOn = (id: string | undefined, i: number) => {
    if (!id) return;
    lastSeen.set(id, i);
    const s = sideOf.get(id);
    if (s === undefined) return;
    const l = lineup[s];
    if (l.includes(id)) return;
    let k = 0;
    for (let j = 1; j < l.length; j++) if ((lastSeen.get(l[j]!) ?? -1) < (lastSeen.get(l[k]!) ?? -1)) k = j;
    if (l.length < 5) l.push(id);
    else l[k] = id;
  };

  // Players keep their spot between scenes, so movement looks continuous.
  let pos: Record<string, Pt> = {};
  const scenes: Scene[] = [];
  /** Which side's half the last formation was set in (a change means a run up the floor). */
  let lastOff: 0 | 1 = 0;
  let lastBall: Pt = { x: COURT_W / 2, y: MID_Y };

  const formation = (off: 0 | 1, period: number, jitterSeed: string): Record<string, Pt> => {
    const jr = rand(jitterSeed);
    const out: Record<string, Pt> = {};
    const h = hoop(off, period);
    lineup[off].forEach((id, k) => {
      const s = OFFENCE[k] ?? OFFENCE[0]!;
      out[id] = clampPt(toCourt(off, period, s.x + (jr() - 0.5) * 1.6, s.y + (jr() - 0.5) * 1.6));
    });
    const def = (1 - off) as 0 | 1;
    lineup[def].forEach((id, k) => {
      const mark = out[lineup[off][k] ?? ''] ?? h;
      out[id] = clampPt(lerpPt(mark, h, 0.28 + jr() * 0.1));
    });
    return out;
  };

  const push = (sc: Omit<Scene, 'onCourt' | 'pos'> & { pos?: Record<string, Pt> }) => {
    const p = sc.pos ?? pos;
    pos = p;
    scenes.push({ ...sc, pos: p, onCourt: [[...lineup[0]], [...lineup[1]]] });
    const last = sc.ball[sc.ball.length - 1];
    if (last) lastBall = { x: last.x, y: last.y };
  };

  // Tip-off.
  {
    const p: Record<string, Pt> = {};
    for (const s of [0, 1] as const) {
      const left = attacksRight(s, 1) ? -1 : 1;
      lineup[s].forEach((id, k) => {
        const spot = [
          { x: 0.9, y: MID_Y },
          { x: 3, y: 3.5 },
          { x: 3, y: 11.5 },
          { x: 5.5, y: 5 },
          { x: 5.5, y: 10 },
        ][k]!;
        p[id] = { x: COURT_W / 2 + left * spot.x, y: spot.y };
      });
    }
    push({ kind: 'start', event: 0, period: 1, clock: 600, score: [0, 0], side: 0, ball: [{ x: COURT_W / 2, y: MID_Y, at: 0, h: 0.2 }], lines: [], ms: 900, possessionStart: true, pos: p });
  }

  for (let i = 0; i < evs.length; i++) {
    const e = evs[i]!;
    const next = evs[i + 1];
    const base = { event: i, period: e.period, clock: e.clock, score: e.score };
    const er = rand(`${r.gameId}:${i}`);
    switch (e.type) {
      case 'sub': {
        const out = idOf(e, true, e.side);
        const l = lineup[e.side];
        const k = out ? l.indexOf(out) : -1;
        if (e.playerId && !l.includes(e.playerId)) {
          if (k >= 0) l[k] = e.playerId;
          else ensureOn(e.playerId, i);
        }
        const p = { ...pos };
        if (e.playerId) p[e.playerId] = out && pos[out] ? pos[out]! : { x: COURT_W / 2, y: COURT_H - 0.4 };
        push({ ...base, kind: 'note', side: e.side, ball: [], lines: [e], focus: e.playerId, ms: 650, possessionStart: false, pos: p });
        break;
      }
      case 'timeout':
      case 'tactics':
        push({ ...base, kind: 'note', side: e.side, ball: [], lines: [e], ms: 900, possessionStart: false });
        break;
      case 'block':
      case 'made2':
      case 'made3':
      case 'miss2':
      case 'miss3': {
        // A block comes just before the miss it caused: show both as one shot.
        let shot = e;
        let lines = [e];
        let blocker: string | undefined;
        if (e.type === 'block' && next && SHOTS.has(next.type)) {
          blocker = e.playerId;
          shot = next;
          lines = [next, e];
          i++;
        } else if (e.type === 'block') {
          push({ ...base, kind: 'note', side: e.side, ball: [], lines: [e], ms: 600, possessionStart: false });
          break;
        }
        const off = shot.side;
        const shooter = shot.playerId;
        ensureOn(shooter, i);
        ensureOn(blocker, i);
        const passer = shot.type.startsWith('made') ? idOf(shot, true, off) : undefined;
        ensureOn(passer, i);
        const newPossession = lastOff !== off;
        lastOff = off;
        const p = formation(off, shot.period, `${r.gameId}:f:${i}`);
        const spot = shotSpot(shot.shot, off, shot.period, er);
        const h = hoop(off, shot.period);
        if (shooter) {
          p[shooter] = spot;
          // His defender (or the blocker) closes out.
          const k = lineup[off].indexOf(shooter);
          const def = blocker ?? lineup[(1 - off) as 0 | 1][k];
          if (def) p[def] = clampPt(lerpPt(spot, h, 0.14));
        }
        const made = shot.type.startsWith('made');
        const from = (passer && p[passer]) || lastBall;
        const ball: BallKey[] = [
          { ...from, at: 0 },
          { ...spot, at: 0.42 },
        ];
        if (blocker) {
          ball.push({ ...lerpPt(spot, h, 0.2), at: 0.55, h: 0.5 });
          ball.push({ ...lerpPt(spot, h, 0.45), at: 0.75, h: 0 });
        } else {
          ball.push({ ...lerpPt(spot, h, 0.5), at: 0.6, h: 1 });
          ball.push({ ...h, at: 0.78, h: 0.55 });
          if (made) ball.push({ ...h, at: 0.92, h: 0 });
          else ball.push({ ...clampPt(lerpPt(h, spot, 0.12 + er() * 0.15)), at: 0.95, h: 0.3 });
        }
        const three = shot.type.endsWith('3');
        push({
          ...base,
          ...{ period: shot.period, clock: shot.clock, score: shot.score },
          kind: 'shot',
          side: off,
          ball,
          lines,
          focus: shooter,
          made,
          points: made ? (three ? 3 : 2) : 0,
          mark: { ...spot, side: off, made, three, period: shot.period },
          ms: newPossession ? 2300 : 1700,
          possessionStart: newPossession,
          pos: p,
        });
        break;
      }
      case 'ft':
      case 'ftMiss': {
        const off = e.side;
        lastOff = off;
        ensureOn(e.playerId, i);
        const h = hoop(off, e.period);
        const line = toCourt(off, e.period, HOOP_X + 4.6, MID_Y);
        const p: Record<string, Pt> = {};
        // Lane line-up: defence closest to the basket.
        const slots = [1.2, 2.3, 3.4];
        let o = 0;
        let d = 0;
        for (const s of [0, 1] as const) {
          for (const id of lineup[s]) {
            if (id === e.playerId) {
              p[id] = line;
              continue;
            }
            if (s === off) {
              const k = o++;
              p[id] = k < 2 ? toCourt(off, e.period, HOOP_X + slots[1 + (k % 2)]!, k % 2 ? MID_Y + 2.3 : MID_Y - 2.3) : toCourt(off, e.period, HOOP_X + 8, k === 2 ? 4 : 11);
            } else {
              const k = d++;
              p[id] = k < 3 ? toCourt(off, e.period, HOOP_X + slots[k === 2 ? 2 : 0]!, k % 2 ? MID_Y + 2.3 : MID_Y - 2.3) : toCourt(off, e.period, HOOP_X + 7.5, k === 3 ? 6 : 9);
            }
          }
        }
        const made = e.type === 'ft';
        push({
          ...base,
          kind: 'ft',
          side: off,
          ball: [
            { ...line, at: 0.3 },
            { ...lerpPt(line, h, 0.5), at: 0.6, h: 0.8 },
            { ...h, at: 0.8, h: 0.5 },
            made ? { ...h, at: 0.95, h: 0 } : { ...lerpPt(h, line, 0.2), at: 1, h: 0.3 },
          ],
          lines: [e],
          focus: e.playerId,
          made,
          points: made ? 1 : 0,
          ms: 1100,
          possessionStart: false,
          pos: p,
        });
        break;
      }
      case 'oreb':
      case 'dreb': {
        ensureOn(e.playerId, i);
        // The rebound lands near the basket that was attacked.
        const shooterSide = e.type === 'oreb' ? e.side : ((1 - e.side) as 0 | 1);
        const h = hoop(shooterSide, e.period);
        const dir = attacksRight(shooterSide, e.period) ? -1 : 1;
        const spot = clampPt({ x: h.x + dir * (0.8 + er() * 2), y: h.y + (er() - 0.5) * 4 });
        const p = { ...pos };
        if (e.playerId) p[e.playerId] = spot;
        push({ ...base, kind: 'rebound', side: e.side, ball: [{ ...lastBall, at: 0 }, { ...spot, at: 0.6, h: 0.3 }, { ...spot, at: 1 }], lines: [e], focus: e.playerId, ms: 800, possessionStart: e.type === 'dreb', pos: p });
        break;
      }
      case 'steal':
      case 'turnover': {
        let lines = [e];
        let stealer: string | undefined;
        let loser: string | undefined = e.type === 'turnover' ? e.playerId : idOf(e, true, (1 - e.side) as 0 | 1);
        if (e.type === 'steal') {
          stealer = e.playerId;
          if (next?.type === 'turnover') {
            lines = [next, e];
            loser = next.playerId ?? loser;
            i++;
          }
        }
        const off = (e.type === 'steal' ? 1 - e.side : e.side) as 0 | 1;
        ensureOn(stealer, i);
        ensureOn(loser, i);
        const newPossession = lastOff !== off;
        lastOff = off;
        const p = formation(off, e.period, `${r.gameId}:f:${i}`);
        const at = (loser && p[loser]) || lastBall;
        const ball: BallKey[] = [{ ...at, at: 0.45 }];
        if (stealer) {
          p[stealer] = clampPt({ x: at.x + (er() - 0.5) * 1.2, y: at.y + (er() - 0.5) * 1.2 });
          ball.push({ ...p[stealer]!, at: 0.7 });
        } else {
          // Out of bounds.
          ball.push({ x: at.x, y: at.y < MID_Y ? 0 : COURT_H, at: 0.85, h: 0.2 });
        }
        push({ ...base, kind: stealer ? 'steal' : 'turnover', side: off, ball, lines, focus: stealer ?? loser, ms: newPossession ? 2000 : 1400, possessionStart: newPossession, pos: p });
        break;
      }
      case 'foul':
        ensureOn(e.playerId, i);
        push({ ...base, kind: 'foul', side: e.side, ball: [], lines: [e], focus: e.playerId, ms: 750, possessionStart: false });
        break;
      case 'periodEnd':
        push({ ...base, kind: 'periodEnd', side: e.side, ball: [], lines: [e], ms: 1400, possessionStart: true });
        break;
      case 'gameEnd':
        // Logged after the last period closed, so it carries the next period's number.
        push({ ...base, period: scenes[scenes.length - 1]?.period ?? e.period, kind: 'gameEnd', side: e.side, ball: [], lines: [e], ms: 1600, possessionStart: true });
        break;
      default:
        push({ ...base, kind: 'note', side: e.side, ball: [], lines: [e], ms: 500, possessionStart: false });
    }
  }
  return scenes;
}

/** The ball at progress k (0..1) of a scene, starting from where it was. */
export function ballAt(prev: Pt, keys: BallKey[], k: number): Pt & { h: number } {
  if (keys.length === 0) return { ...prev, h: 0 };
  let a: BallKey = { ...prev, at: 0, h: 0 };
  for (const b of keys) {
    if (k <= b.at) {
      const span = b.at - a.at;
      const f = span <= 0 ? 1 : (k - a.at) / span;
      // Ease in-out inside each leg.
      const e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
      const p = lerpPt(a, b, e);
      const h0 = a.h ?? 0;
      const h1 = b.h ?? 0;
      return { ...p, h: h0 + (h1 - h0) * e + (h0 === 0 && h1 === 0 ? 0 : Math.sin(Math.PI * f) * 0.15) };
    }
    a = b;
  }
  return { x: a.x, y: a.y, h: a.h ?? 0 };
}

/** Where the ball ends after a scene. */
export function ballEnd(prev: Pt, s: Scene): Pt {
  const last = s.ball[s.ball.length - 1];
  return last ? { x: last.x, y: last.y } : prev;
}
