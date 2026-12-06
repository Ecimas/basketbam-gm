import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { useApp } from '../ui/app-context';
import { Card } from '../ui/components';
import type { GameReportDto, PlayEvent, TeamRef } from '../game/dto';
import { COURT_H, COURT_W, ballAt, ballEnd, buildScenes, type Pt, type Scene, type ShotMark } from '../ui/replay';

const SPEEDS = [0.5, 1, 2, 4] as const;
/** three.js is big: only phones that open the 3D view download it. */
const Court3D = lazy(() => import('../ui/Court3D'));
const VIEW_KEY = 'replayView';
/** Width of the zoomed view in metres: one half plus a little past the centre line. */
const ZOOM_W = 16.2;

function mmss(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.max(0, Math.round(sec - m * 60));
  return `${m}:${String(s).padStart(2, '0')}`;
}

function hexRgb(c: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
/** Light colours need dark ink next to them. */
function light(c: string): boolean {
  const x = hexRgb(c);
  return !!x && 0.299 * x[0] + 0.587 * x[1] + 0.114 * x[2] > 190;
}
/** A colour that shows on the wooden floor and on white. */
function ink(k: { fill: string; edge: string }): string {
  if (!light(k.fill)) return k.fill;
  return light(k.edge) ? '#14181f' : k.edge;
}
function near(a: string, b: string): boolean {
  const x = hexRgb(a);
  const y = hexRgb(b);
  if (!x || !y) return a === b;
  return Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]) < 140;
}
/** Shirt colours for both sides, kept apart when the clubs' colours clash. */
function kits(home: TeamRef, away: TeamRef): [{ fill: string; edge: string }, { fill: string; edge: string }] {
  const h = { fill: home.colors[0], edge: home.colors[1] };
  let a = { fill: away.colors[0], edge: away.colors[1] };
  if (near(h.fill, a.fill)) a = near(h.fill, away.colors[1]) ? { fill: '#ffffff', edge: '#14181f' } : { fill: away.colors[1], edge: away.colors[0] };
  return [h, a];
}

function ease(k: number): number {
  return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
}

function lastName(name: string | undefined): string {
  if (!name) return '';
  const parts = name.split(' ');
  return parts.length > 1 ? parts.slice(1).join(' ') : name;
}

/** One half of the court's markings, drawn for the left basket. */
function HalfLines() {
  return (
    <g>
      <rect x="0" y="5.05" width="5.8" height="4.9" className="rp-paint" />
      <circle cx="5.8" cy="7.5" r="1.8" className="rp-ln" />
      <path d="M 0 0.9 L 2.99 0.9 A 6.75 6.75 0 0 1 2.99 14.1 L 0 14.1" className="rp-ln" />
      <path d="M 1.575 6.25 A 1.25 1.25 0 0 1 1.575 8.75" className="rp-ln" />
      <line x1="1.2" y1="6.6" x2="1.2" y2="8.4" className="rp-board" />
      <circle cx="1.575" cy="7.5" r="0.23" className="rp-hoop" />
    </g>
  );
}

function Mark({ m, color }: { m: ShotMark; color: string }) {
  return m.made ? (
    <circle cx={m.x} cy={m.y} r="0.26" className="rp-mark made" style={{ stroke: color }} />
  ) : (
    <g className="rp-mark miss" style={{ stroke: color }}>
      <line x1={m.x - 0.27} y1={m.y - 0.27} x2={m.x + 0.27} y2={m.y + 0.27} />
      <line x1={m.x - 0.27} y1={m.y + 0.27} x2={m.x + 0.27} y2={m.y - 0.27} />
    </g>
  );
}

function lineText(e: PlayEvent, t: (k: Key, p?: Record<string, string | number>) => string): string {
  const p = { player: e.player ?? '', other: e.other ?? '' };
  if (e.type === 'periodEnd') return e.period <= 4 ? t('rp.periodEnd', { n: e.period }) : t('rp.otEnd');
  const key = `ev.${e.type}` as Key;
  let text = t(key, p);
  if (text === key) text = e.type;
  if ((e.type === 'made2' || e.type === 'made3') && e.other) text += ` ${t('ev.assist', p)}`;
  return text;
}

/**
 * A finished game played back on a 2D court: players as dots in club colours,
 * the ball, every shot left on the floor (● in, × out), score and clock.
 */
/**
 * `live`: the game is being played now. Playback follows the newest plays on
 * its own (a little faster when it falls behind), and the time controls hide.
 */
export function Replay({ r, live = false }: { r: GameReportDto; live?: boolean }) {
  const { t } = useI18n();
  const { open } = useApp();
  const scenes = useMemo(() => buildScenes(r), [r]);
  // Live: start with the latest plays, not from the tip-off.
  const [idx, setIdx] = useState(() => (live ? Math.max(0, scenes.length - 3) : 0));
  const [k, setK] = useState(0);
  const [playing, setPlaying] = useState(live);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [zoom, setZoom] = useState(true);
  const [view3d, setView3d] = useState(() => {
    try {
      return localStorage.getItem(VIEW_KEY) !== '2d';
    } catch {
      return true;
    }
  });
  const pickView = (d3: boolean) => {
    setView3d(d3);
    try {
      localStorage.setItem(VIEW_KEY, d3 ? '3d' : '2d');
    } catch {
      /* private mode */
    }
  };
  const [showShots, setShowShots] = useState(true);
  const state = useRef({ idx, k, speed });
  state.current = { idx, k, speed };

  // Ball start of each scene, shot marks up to each scene, and where every period begins.
  const ballStart = useMemo(() => {
    const out: Pt[] = [];
    let b: Pt = { x: COURT_W / 2, y: COURT_H / 2 };
    for (const s of scenes) {
      out.push(b);
      b = ballEnd(b, s);
    }
    return out;
  }, [scenes]);
  const marksBefore = useMemo(() => {
    const out: ShotMark[][] = [];
    let acc: ShotMark[] = [];
    for (const s of scenes) {
      out.push(acc);
      if (s.mark) acc = [...acc, s.mark];
    }
    return out;
  }, [scenes]);
  const periodStart = useMemo(() => {
    const m = new Map<number, number>();
    scenes.forEach((s, i) => {
      if (!m.has(s.period)) m.set(s.period, i);
    });
    return [...m.entries()];
  }, [scenes]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(100, now - last);
      last = now;
      const st = state.current;
      // Live: catch up when far behind (the screen was asleep), speed up a little when behind.
      if (live && scenes.length - 1 - st.idx > 25) st.idx = scenes.length - 3;
      const sc = scenes[st.idx];
      if (!sc) return;
      const backlog = scenes.length - 1 - st.idx;
      const sp = live ? (backlog <= 1 ? 1 : Math.min(5, 1 + backlog * 0.5)) : st.speed;
      let nk = st.k + (dt * sp) / sc.ms;
      let ni = st.idx;
      if (nk >= 1) {
        if (ni >= scenes.length - 1) {
          setIdx(ni);
          setK(1);
          state.current = { ...st, idx: ni, k: 1 };
          // Live: wait for the next plays; a replay stops at the end.
          if (live) raf = requestAnimationFrame(tick);
          else setPlaying(false);
          return;
        }
        ni += 1;
        nk = 0;
      }
      state.current = { ...st, idx: ni, k: nk };
      setIdx(ni);
      setK(nk);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, scenes, live]);

  if (scenes.length === 0) return <Card className="full"><p className="small muted" style={{ margin: 0 }}>{t('rep.noPbp')}</p></Card>;

  const sc: Scene = scenes[idx]!;
  const prev: Scene = scenes[Math.max(0, idx - 1)]!;
  const teams = [r.home, r.away] as const;
  const kit = kits(r.home, r.away);
  const names = new Map<string, string>();
  for (const s of [0, 1] as const) for (const b of r.box[s]) names.set(b.playerId, b.name);

  // Players glide through the scene's stops to their final spots.
  const keys = [{ at: 0, pos: prev.pos }, ...sc.frames, { at: sc.moveEnd, pos: sc.pos }];
  const where = (id: string): Pt | undefined => {
    const to = sc.pos[id];
    if (!to) return undefined;
    let a = keys[0]!;
    for (let j = 1; j < keys.length; j++) {
      const b = keys[j]!;
      if (k <= b.at || j === keys.length - 1) {
        const pa = a.pos[id] ?? b.pos[id] ?? to;
        const pb = b.pos[id] ?? to;
        const f = ease(Math.min(1, Math.max(0, (k - a.at) / Math.max(0.001, b.at - a.at))));
        return { x: pa.x + (pb.x - pa.x) * f, y: pa.y + (pb.y - pa.y) * f };
      }
      a = b;
    }
    return to;
  };
  const players: { id: string; side: 0 | 1; p: Pt }[] = [];
  for (const s of [0, 1] as const) {
    for (const id of sc.onCourt[s]) {
      const p = where(id);
      if (p) players.push({ id, side: s, p });
    }
  }
  // The camera follows the play to the basket being attacked.
  const camK = ease(Math.min(1, k / Math.max(0.2, sc.frames[0]?.at ?? sc.moveEnd)));
  const cam = prev.cam + (sc.cam - prev.cam) * camK;
  const viewW = zoom ? ZOOM_W : COURT_W + 0.6;
  const viewX = zoom ? -0.3 + cam * (COURT_W + 0.6 - ZOOM_W) : -0.3;
  const attackers = sc.kind === 'shot' || sc.kind === 'ft' || sc.kind === 'steal' || sc.kind === 'turnover' ? sc.side : null;
  const ball = ballAt(ballStart[idx]!, sc.ball, k);
  const landed = k >= 0.9;
  // The ball's path so far in this scene: passes show how the attack was built.
  const trail = [ballStart[idx]!, ...sc.ball.filter((b) => b.at <= k && (b.h ?? 0) < 0.5), ball].map((b) => `${b.x.toFixed(2)},${b.y.toFixed(2)}`).join(' ');
  // Only this quarter's shots, so the floor stays readable (teams swap ends at half-time).
  const marks = showShots ? (landed && sc.mark ? [...marksBefore[idx]!, sc.mark] : marksBefore[idx]!).filter((m) => m.period === sc.period) : [];
  const scored = (sc.points ?? 0) > 0 && k >= 0.8;
  const score = k >= 0.8 || sc.kind !== 'shot' && sc.kind !== 'ft' ? sc.score : prev.score;
  const focus = sc.focus;
  const focusPos = players.find((p) => p.id === focus)?.p;
  const periodLabel = sc.period <= 4 ? t('rp.q', { n: sc.period }) : t('rp.otShort', { n: sc.period - 4 });
  const atEnd = idx === scenes.length - 1 && k >= 1;

  const jump = (i: number) => {
    const ni = Math.max(0, Math.min(scenes.length - 1, i));
    state.current = { ...state.current, idx: ni, k: 0 };
    setIdx(ni);
    setK(0);
  };
  const skip = (dir: 1 | -1) => {
    let i = idx + dir;
    while (i > 0 && i < scenes.length - 1 && !scenes[i]!.possessionStart) i += dir;
    jump(i);
  };
  const toggle = () => {
    if (atEnd) {
      jump(0);
      setPlaying(true);
      return;
    }
    setPlaying((p) => !p);
  };

  return (
    <section className="card full rp">
      <div className="rp-bug">
        <div className="rp-tm" style={{ borderColor: ink(kit[0]) === kit[0].fill ? kit[0].fill : '#ffffff' }}>
          <span className="ab">{r.home.abbrev}</span>
          <span className="pts num">{score[0]}</span>
        </div>
        <div className={`rp-clock num${live ? ' live' : ''}`}>
          <span>{live ? "● " : ""}{periodLabel}</span>
          <b>{mmss(sc.clock)}</b>
        </div>
        <div className="rp-tm right" style={{ borderColor: ink(kit[1]) === kit[1].fill ? kit[1].fill : '#ffffff' }}>
          <span className="pts num">{score[1]}</span>
          <span className="ab">{r.away.abbrev}</span>
        </div>
      </div>

      <div className={`rp-court${view3d ? ' d3' : zoom ? ' zoom' : ''}`} role="img" aria-label={t('rp.court')} onClick={toggle}>
        {view3d ? (
          <Suspense fallback={<div className="rp-3d" />}>
            <Court3D
              players={players}
              ball={ball}
              kits={kit}
              focus={focus}
              labels={
                zoom && attackers !== null
                  ? players.filter((pl) => pl.side === attackers).map((pl) => ({ id: pl.id, text: lastName(names.get(pl.id)), strong: pl.id === focus }))
                  : focus
                    ? [{ id: focus, text: lastName(names.get(focus)), strong: true }]
                    : []
              }
              centerX={viewX + viewW / 2}
              zoom={zoom}
              onFail={() => pickView(false)}
            />
            {scored && (
              <div className="rp-pop3" style={{ color: ink(kit[sc.side]) }}>
                +{sc.points}
              </div>
            )}
          </Suspense>
        ) : (
        <svg viewBox={`${viewX.toFixed(3)} -0.3 ${viewW} ${COURT_H + 0.6}`}>
          <rect x="0" y="0" width={COURT_W} height={COURT_H} className="rp-floor" />
          <HalfLines />
          <g transform={`translate(${COURT_W} 0) scale(-1 1)`}>
            <HalfLines />
          </g>
          <line x1={COURT_W / 2} y1="0" x2={COURT_W / 2} y2={COURT_H} className="rp-ln" />
          <circle cx={COURT_W / 2} cy={COURT_H / 2} r="1.8" className="rp-ln" />
          <rect x="0" y="0" width={COURT_W} height={COURT_H} className="rp-ln" fill="none" />
          {marks.map((m, i) => (
            <Mark key={i} m={m} color={ink(kit[m.side])} />
          ))}
          {sc.kind === 'shot' && <polyline points={trail} className="rp-trail" />}
          {players.map(({ id, side, p }) => (
            <circle
              key={id}
              cx={p.x}
              cy={p.y}
              r={(id === focus ? 0.55 : 0.45) * (zoom ? 1.15 : 1)}
              className={`rp-pl${id === focus ? ' on' : ''}`}
              style={{ fill: kit[side].fill, stroke: id === focus ? '#fff' : kit[side].edge }}
            />
          ))}
          <ellipse cx={ball.x + ball.h * 0.5} cy={ball.y + ball.h * 0.7} rx="0.26" ry="0.14" className="rp-shadow" />
          <circle cx={ball.x} cy={ball.y - ball.h * 1.2} r={0.24 + ball.h * 0.14} className="rp-ball" />
          {zoom && attackers !== null
            ? players
                .filter((pl) => pl.side === attackers)
                .map((pl) => (
                  <text key={pl.id} x={pl.p.x} y={pl.p.y - 0.85} className={`rp-name${pl.id === focus ? '' : ' dim'}`}>
                    {lastName(names.get(pl.id))}
                  </text>
                ))
            : focusPos &&
              focus && (
                <text x={focusPos.x} y={focusPos.y - 0.85} className="rp-name">
                  {lastName(names.get(focus))}
                </text>
              )}
          {scored && (
            <text x={viewX + viewW / 2} y={2.4} className="rp-pop" style={{ fill: ink(kit[sc.side]) }}>
              +{sc.points}
            </text>
          )}
        </svg>
        )}
        {!playing && !atEnd && idx === 0 && k === 0 && (
          <div className="rp-big">
            <span>▶</span>
          </div>
        )}
      </div>

      <div className="rp-cap" aria-live="polite">
        {sc.kind === 'start' ? (
          <div className="rp-line">{t('rp.start')}</div>
        ) : sc.release !== undefined && k < sc.release ? (
          <div className="rp-line">
            <span className="tag" style={{ background: ink(kit[sc.side]), color: '#fff' }}>{teams[sc.side].abbrev}</span>
            <span className="tx">{t('rp.attack', { team: teams[sc.side].name })}</span>
          </div>
        ) : (
          sc.lines.map((e, i) => (
            <button key={i} className="rp-line" disabled={!e.playerId} onClick={() => e.playerId && open({ kind: 'player', id: e.playerId })}>
              <span className="tag" style={{ background: ink(kit[e.side]), color: '#fff' }}>{teams[e.side].abbrev}</span>
              <span className={(e.type === 'made2' || e.type === 'made3' || e.type === 'ft') ? 'tx b' : 'tx'}>{lineText(e, t)}</span>
            </button>
          ))
        )}
      </div>

      {!live && <input
        className="rp-seek"
        type="range"
        min={0}
        max={scenes.length - 1}
        value={idx}
        aria-label={t('rp.seek')}
        onChange={(ev) => jump(Number(ev.target.value))}
      />}

      {!live && <div className="rp-ctrl">
        <button className="iconbtn" onClick={() => skip(-1)} aria-label={t('rp.prev')}>⏮</button>
        <button className="rp-play" onClick={toggle} aria-label={playing ? t('rp.pause') : atEnd ? t('rp.again') : t('rp.play')}>
          {playing ? '❚❚' : atEnd ? '↺' : '▶'}
        </button>
        <button className="iconbtn" onClick={() => skip(1)} aria-label={t('rp.next')}>⏭</button>
        <button className="chip rp-speed" onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!)} aria-label={t('rp.speed')}>
          {speed === 0.5 ? '½' : speed}×
        </button>
      </div>}

      <div className="chips rp-periods">
        {!live && periodStart.map(([p, i]) => (
          <button key={p} className="chip" aria-pressed={sc.period === p} onClick={() => jump(i)}>
            {p <= 4 ? t('rp.q', { n: p }) : t('rp.otShort', { n: p - 4 })}
          </button>
        ))}
        <button className="chip" aria-pressed={view3d} onClick={() => pickView(!view3d)}>
          3D
        </button>
        <button className="chip" aria-pressed={!zoom} onClick={() => setZoom((v) => !v)}>
          {t('rp.full')}
        </button>
        {!view3d && (
          <button className="chip" aria-pressed={showShots} onClick={() => setShowShots((v) => !v)}>
            ◯ {t('rp.shots')}
          </button>
        )}
      </div>
    </section>
  );
}
