import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Face } from '../ui/Face';
import type { Tactics } from '@basketbam/engine';
import { useI18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Crest, Loading, Pill, Sheet, TopBar } from '../ui/components';
import type { DefendFocusDto, GamePlanDto, MatchupAdviceDto, OpponentReportDto, PlanPlayerDto, ScoutAreaDto } from '../game/dto';
import { FlagName } from '../ui/Flag';

/**
 * Opponent scouting and the game plan, built for a phone:
 * four short tabs instead of one long page, the starting fives on a 2D half
 * court, and every choice made in a bottom sheet that explains the options in
 * words (no bare rating numbers). The assistant's picks are marked with ★ and
 * can be taken over in one tap.
 */
export function OpponentPage() {
  const { t } = useI18n();
  const { close } = useApp();
  const d = useData((a) => a.opponentReport().then((report) => ({ report })));
  const r = d?.report;
  return (
    <>
      <TopBar
        title={t('op.title')}
        sub={r ? `${r.opponent.name} · ${r.playoff ? t('op.playoff') : t('op.round', { n: r.round + 1 })} · ${r.home ? t('ov.home') : t('ov.away')}` : undefined}
        onBack={close}
      />
      <main className="content">{!d ? <Loading /> : r ? <Planner r={r} /> : <p className="muted">{t('op.none')}</p>}</main>
    </>
  );
}

type Tab = 'scout' | 'defense' | 'offense' | 'tactics';
const TABS: Tab[] = ['scout', 'defense', 'offense', 'tactics'];

type Role = NonNullable<GamePlanDto['roles']>[string];
const VOLUMES: Role['volume'][] = ['low', 'normal', 'high'];
const ZONES: Role['zone'][] = ['auto', 'three', 'mid', 'inside'];
const SLOTS = ['PG', 'SG', 'SF', 'PF', 'C'] as const;
/** Spots on the half court (basket at the bottom), same as the roster court. */
const SPOT: Record<(typeof SLOTS)[number], { x: number; y: number }> = {
  PG: { x: 50, y: 13 },
  SG: { x: 84, y: 31 },
  SF: { x: 16, y: 31 },
  PF: { x: 74, y: 62 },
  C: { x: 28, y: 70 },
};

type Sheet =
  | { kind: 'guard'; oppId: string }
  | { kind: 'role'; myId: string }
  | { kind: 'attack' }
  | null;

function Planner({ r }: { r: OpponentReportDto }) {
  const { t } = useI18n();
  const { api, act, toast } = useApp();
  const [tab, setTab] = useState<Tab>('defense');
  const [plan, setPlan] = useState<GamePlanDto>(r.plan ?? r.suggested);
  const [sheet, setSheet] = useState<Sheet>(null);
  useEffect(() => setPlan(r.plan ?? r.suggested), [r]);
  const saved = useMemo(() => JSON.stringify(r.plan ?? null), [r]);
  const dirty = !r.plan || JSON.stringify(plan) !== saved;

  const save = (p: GamePlanDto | null) =>
    act(async () => {
      const res = await api.setGamePlan(p);
      toast(res.ok ? (p ? t('op.saved') : t('op.cleared')) : t(`reason.${res.reason}` as Key));
    });

  return (
    <>
      <Header r={r} />
      <div className="seg op-tabs" role="tablist">
        {TABS.map((k) => (
          <button key={k} role="tab" aria-pressed={tab === k} aria-selected={tab === k} onClick={() => setTab(k)}>
            {t(`op2.tab.${k}` as Key)}
          </button>
        ))}
      </div>

      {tab === 'scout' && <ScoutTab r={r} />}
      {tab === 'defense' && <DefenseTab r={r} plan={plan} setPlan={setPlan} openGuard={(oppId) => setSheet({ kind: 'guard', oppId })} />}
      {tab === 'offense' && <OffenseTab r={r} plan={plan} openRole={(myId) => setSheet({ kind: 'role', myId })} openAttack={() => setSheet({ kind: 'attack' })} />}
      {tab === 'tactics' && <TacticsTab r={r} plan={plan} setPlan={setPlan} onClear={r.plan ? () => save(null) : undefined} />}

      <div className="op-save">
        <span className="small op-state">
          {r.plan ? (dirty ? <span className="warnc">● {t('op2.unsaved')}</span> : <span className="good">✓ {t('op2.savedState')}</span>) : <span className="muted">{t('op2.autoState')}</span>}
        </span>
        <button className="btn" onClick={() => setPlan({ ...r.suggested })}>
          ★ {t('op2.takeAll')}
        </button>
        <button className="btn primary" onClick={() => save(plan)}>
          {t('op2.save')}
        </button>
      </div>

      {sheet?.kind === 'guard' && <GuardSheet r={r} plan={plan} setPlan={setPlan} oppId={sheet.oppId} onClose={() => setSheet(null)} />}
      {sheet?.kind === 'role' && <RoleSheet r={r} plan={plan} setPlan={setPlan} myId={sheet.myId} onClose={() => setSheet(null)} />}
      {sheet?.kind === 'attack' && <AttackSheet r={r} plan={plan} setPlan={setPlan} onClose={() => setSheet(null)} />}
    </>
  );
}

// ---------- shared helpers ----------

type Grade = 'top' | 'good' | 'ok' | 'weak' | 'poor';
/** A 1-99 rating in words. */
function grade(v: number): Grade {
  return v >= 70 ? 'top' : v >= 58 ? 'good' : v >= 45 ? 'ok' : v >= 33 ? 'weak' : 'poor';
}
const GRADE_COLOR: Record<Grade, string> = { top: '#15803d', good: '#4d7c0f', ok: '#a16207', weak: '#c2410c', poor: '#b91c1c' };

/** Label, a bar and the rating in words. */
function SkillBar({ label, v }: { label: string; v: number }) {
  const { t } = useI18n();
  const g = grade(v);
  return (
    <div className="op-skill">
      <span className="muted">{label}</span>
      <div className="bar">
        <div style={{ width: `${Math.max(4, Math.min(100, v))}%`, background: GRADE_COLOR[g] }} />
      </div>
      <b style={{ color: GRADE_COLOR[g] }}>{t(`op2.g.${g}` as Key)}</b>
    </div>
  );
}

function lastName(name: string): string {
  const parts = name.split(' ');
  return parts.length > 1 ? parts.slice(1).join(' ') : name;
}

function StatLine({ p }: { p: PlanPlayerDto }) {
  const { t, num } = useI18n();
  if (!p.stats) return <span className="muted">{t('op2.noGames')}</span>;
  const s = p.stats;
  return <span>{t('op2.statLine', { pts: num(s.ppg, 1), reb: num(s.rpg, 1), ast: num(s.apg, 1) })}</span>;
}

function DefStatLine({ p }: { p: PlanPlayerDto }) {
  const { t, num } = useI18n();
  if (!p.stats) return null;
  return <span>{t('op2.defLine', { stl: num(p.stats.spg, 1), blk: num(p.stats.bpg, 1) })}</span>;
}

/** Where a player's shots come from, as one stacked bar with words. */
function ShotMix({ p }: { p: PlanPlayerDto }) {
  const { t } = useI18n();
  const parts: { k: 'three' | 'mid' | 'inside'; c: string }[] = [
    { k: 'three', c: '#1d4ed8' },
    { k: 'mid', c: '#7c3aed' },
    { k: 'inside', c: '#c2410c' },
  ];
  return (
    <div>
      <div className="op-mix">
        {parts.map(({ k, c }) => (
          <div key={k} style={{ width: `${p.shotMix[k] * 100}%`, background: c }} />
        ))}
      </div>
      <div className="small" style={{ display: 'flex', justifyContent: 'space-between', marginTop: 3 }}>
        {parts.map(({ k, c }) => (
          <span key={k}>
            <b style={{ color: c }}>■</b> {t(`op.zone.${k}` as Key)} {Math.round(p.shotMix[k] * 100)}%
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * How good one of our defenders is on a man, compared with our best option for
 * him. A starter is compared with our starters (that is who is on the floor with him).
 */
type Fit = 'best' | 'good' | 'ok' | 'bad';
function fitOf(r: OpponentReportDto, adv: MatchupAdviceDto | undefined, defenderId: string): Fit | null {
  if (!adv) return null;
  const o = adv.options.find((x) => x.defenderId === defenderId);
  const starter = r.theirPlayers.findIndex((p) => p.id === adv.attackerId) < 5;
  const pool = new Set((starter ? r.myPlayers.slice(0, 5) : r.myPlayers).map((p) => p.id));
  const best = adv.options.find((x) => pool.has(x.defenderId)) ?? adv.options[0];
  if (!o || !best) return null;
  const d = o.pps - best.pps;
  return d <= 0.015 ? 'best' : d <= 0.04 ? 'good' : d <= 0.08 ? 'ok' : 'bad';
}
/** A size mismatch worth a warning: only when he takes many of the shots it helps. */
function mismatchMatters(o: PlanPlayerDto, mm: 'tooBig' | 'tooSmall' | null | undefined): boolean {
  if (mm === 'tooSmall') return o.shotMix.inside >= 0.3;
  if (mm === 'tooBig') return o.shotMix.three + o.shotMix.mid >= 0.45;
  return false;
}
const FIT_COLOR: Record<Fit, string> = { best: '#15803d', good: '#4d7c0f', ok: '#a16207', bad: '#b91c1c' };

/** Defender the match will use when the plan names nobody: same slot on the floor. */
function defaultGuard(r: OpponentReportDto, oppId: string): string | null {
  const i = r.theirPlayers.findIndex((p) => p.id === oppId);
  return r.myPlayers[i]?.id ?? null;
}

// ---------- header ----------

function Header({ r }: { r: OpponentReportDto }) {
  const { t, num } = useI18n();
  return (
    <Card>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <Crest team={r.opponent} size={44} />
        <div className="grow" style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700 }}>{r.opponent.name}</div>
          <div className="small muted">
            {t('op.record', { w: r.w, l: r.l, rank: r.rank })}
            {r.lastResults.length > 0 && ' · '}
            {r.lastResults.map((x, i) => (
              <b key={i} className={x === 'W' ? 'good' : 'bad'} style={{ marginRight: 2 }}>
                {x === 'W' ? t('op.w') : t('op.l')}
              </b>
            ))}
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="num" style={{ fontSize: 20, fontWeight: 700, whiteSpace: 'nowrap' }}>
            <span style={{ color: 'var(--blue)' }}>{num(r.myStrength, 1)}</span> : <span className="bad">{num(r.oppStrength, 1)}</span>
          </div>
          <div className="small muted">{t('op2.weThey')}</div>
        </div>
      </div>
      <div className="small muted" style={{ marginTop: 8 }}>
        {r.scout.name ? t('op2.scoutBy', { name: r.scout.name }) : t('op.noScout')} · {t(r.scout.error <= 4 ? 'op2.acc.high' : r.scout.error <= 7 ? 'op2.acc.mid' : 'op2.acc.low')}
      </div>
    </Card>
  );
}

// ---------- tab: the opponent ----------

function ScoutTab({ r }: { r: OpponentReportDto }) {
  const { t, num } = useI18n();
  const { open } = useApp();
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const threeDiff = r.threeShare - r.leagueThreeShare;
  return (
    <>
      <Card title={t('op.style')}>
        <p style={{ margin: '0 0 8px', fontWeight: 600 }}>{threeDiff >= 0.03 ? t('op.styleThree') : threeDiff <= -0.07 ? t('op.styleInside') : t('op.styleMixed')}</p>
        <div className="small" style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 12px' }}>
          <span className="muted">{t('tac.pace')}</span>
          <b>{t(`tac.pace.${r.tactics.pace}` as Key)}</b>
          <span className="muted">{t('tac.defense')}</span>
          <b>{t(`tac.defense.${r.tactics.defense}` as Key)}</b>
          <span className="muted">{t('op2.threes')}</span>
          <b>{t('op2.threesVal', { n: pct(r.threeShare), lg: pct(r.leagueThreeShare) })}</b>
          {r.ppg !== null && r.oppPpg !== null && (
            <>
              <span className="muted">{t('op2.points')}</span>
              <b>{t('op.ppg', { pf: num(r.ppg, 1), pa: num(r.oppPpg, 1) })}</b>
            </>
          )}
        </div>
      </Card>

      <Card title={t('op2.compare')}>
        <div className="op-vs-legend small">
          <span style={{ color: 'var(--blue)' }}>■ {t('op2.us')}</span>
          <span className="bad">{t('op2.them')} ■</span>
        </div>
        {r.areas.map((a) => (
          <VsRow key={a.key} a={a} />
        ))}
      </Card>

      <Card title={t('op2.danger')} tight>
        {r.leaders.map((l) => (
          <button key={l.id} className="row" onClick={() => open({ kind: 'player', id: l.id })}>
            <div className="avatar" style={{ background: '#fee2e2', color: 'var(--red)' }}>
              {l.position}
            </div>
            <div className="grow" style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>
                <FlagName id={l.id} name={l.name} /> {l.injured && <Pill tone="bad">{t('tag.injured')}</Pill>}
              </div>
              <div className="small muted">
                {t('op.age', { n: l.age })}
                {l.ppg !== null ? ` · ${t('op.statLine', { pts: num(l.ppg, 1), reb: num(l.rpg ?? 0, 1), ast: num(l.apg ?? 0, 1) })}` : ''}
              </div>
            </div>
            <Pill tone={l.threat >= 65 ? 'bad' : l.threat >= 52 ? 'warn' : 'neutral'}>{t(l.threat >= 65 ? 'op2.threat.high' : l.threat >= 52 ? 'op2.threat.mid' : 'op2.threat.low')}</Pill>
          </button>
        ))}
        {r.injured.length > 0 && (
          <div className="small muted" style={{ padding: '8px 16px' }}>
            {t('op.injured')}: {r.injured.map((x) => t('op.injuredLine', { name: x.name, n: x.games })).join(', ')}
          </div>
        )}
      </Card>
    </>
  );
}

/** Us vs them in one area: two bars from the middle, longer = better. */
function VsRow({ a }: { a: ScoutAreaDto }) {
  const { t } = useI18n();
  const w = (v: number) => Math.max(6, Math.min(100, 50 + v * 3.5));
  const edge = a.mine - a.theirs;
  return (
    <div className="op-vs">
      <div className="small" style={{ display: 'flex', justifyContent: 'space-between' }}>
        <b>{t(`op.area.${a.key}` as Key)}</b>
        <span className={edge >= 4 ? 'good' : edge <= -4 ? 'bad' : 'muted'}>{edge >= 4 ? t('op.ourEdge') : edge <= -4 ? t('op.theirEdge') : t('op.even')}</span>
      </div>
      <div className="op-vs-bars">
        <div className="l">
          <div style={{ width: `${w(a.mine)}%` }} />
        </div>
        <div className="r">
          <div style={{ width: `${w(a.theirs)}%` }} />
        </div>
      </div>
    </div>
  );
}

// ---------- the court ----------

interface Tok {
  p: PlanPlayerDto;
  below: ReactNode;
  badge?: string;
  tone?: Fit | null;
}

function PlanCourt({ toks, side, onTap, colors }: { toks: Tok[]; side: 'mine' | 'theirs'; onTap: (id: string) => void; colors?: [string, string] }) {
  const { t } = useI18n();
  return (
    <div className={`court op-court ${side}`} role="group" aria-label={t(side === 'mine' ? 'op2.courtMine' : 'op2.courtTheirs')}>
      <svg viewBox="0 0 100 94" preserveAspectRatio="none" aria-hidden="true">
        <rect x="1" y="1" width="98" height="92" rx="2" className="ln" />
        <rect x="34" y="55" width="32" height="38" className="paint" />
        <circle cx="50" cy="55" r="12" className="ln" />
        <path d="M 7 93 L 7 70 A 46 46 0 0 1 93 70 L 93 93" className="ln" />
        <path d="M 43 85 A 7 7 0 0 1 57 85" className="ln" />
        <line x1="44" y1="88" x2="56" y2="88" className="board" />
        <circle cx="50" cy="85" r="2.4" className="hoop" />
      </svg>
      {toks.slice(0, 5).map((k, i) => {
        const s = SPOT[SLOTS[i]!];
        return (
          <button key={k.p.id} className="tok" style={{ left: `${s.x}%`, top: `${s.y}%` }} onClick={() => onTap(k.p.id)}>
            <span className="dot has-face">
              <Face id={k.p.id} name={k.p.name} age={k.p.age} colors={colors} size={46} />
              <b className="ovb num">{k.p.position}</b>
              {k.badge && <span className="op-badge">{k.badge}</span>}
            </span>
            <span className="nm">{lastName(k.p.name)}</span>
            <span className="op-below" style={k.tone ? { borderColor: FIT_COLOR[k.tone], color: FIT_COLOR[k.tone] } : undefined}>
              {k.below}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// ---------- tab: defence ----------

function DefenseTab({ r, plan, setPlan, openGuard }: { r: OpponentReportDto; plan: GamePlanDto; setPlan: (p: GamePlanDto) => void; openGuard: (id: string) => void }) {
  const { t } = useI18n();
  const matchups = plan.matchups ?? {};
  const myName = (id: string | null | undefined) => r.myPlayers.find((p) => p.id === id)?.name;
  const zone = (plan.tactics ?? r.myTactics).defense === 'zone';
  const guardOf = (oppId: string) => matchups[oppId] ?? defaultGuard(r, oppId);
  const adv = (oppId: string) => r.matchupAdvice.find((a) => a.attackerId === oppId);
  const theirs = r.theirPlayers.slice(0, 8);
  const toks: Tok[] = theirs.slice(0, 5).map((p) => {
    const g = guardOf(p.id);
    const sug = adv(p.id)?.suggested;
    return {
      p,
      below: <>🛡 {g ? lastName(myName(g) ?? '') : '—'}{g && g === sug ? ' ★' : ''}</>,
      badge: plan.stopPlayerId === p.id ? '🎯' : undefined,
      tone: g ? fitOf(r, adv(p.id), g) : null,
    };
  });
  const differs = Object.entries(r.suggested.matchups ?? {}).some(([o, d]) => guardOf(o) !== d);
  const DEFENDS: DefendFocusDto[] = ['balanced', 'perimeter', 'paint'];
  return (
    <>
      <Card title={t('op2.whoGuards')}>
        <p className="small muted" style={{ margin: '0 0 10px' }}>
          {t('op2.guardHint')}
        </p>
        <PlanCourt toks={toks} side="theirs" onTap={openGuard} colors={r.opponent.colors} />
        <div className="small op-legend">
          <span>★ {t('op2.legendSug')}</span>
          <span>🎯 {t('op2.legendStop')}</span>
          <span>
            <i style={{ background: FIT_COLOR.best }} /> {t('op2.fit.best')}
          </span>
          <span>
            <i style={{ background: FIT_COLOR.bad }} /> {t('op2.fit.bad')}
          </span>
        </div>
        {zone && <div className="op-note">{t('op2.zoneNote')}</div>}
        {differs && (
          <button className="btn" style={{ width: '100%', marginTop: 10 }} onClick={() => setPlan({ ...plan, matchups: { ...(r.suggested.matchups ?? {}) } })}>
            ★ {t('op2.takePairs')}
          </button>
        )}
      </Card>

      {theirs.length > 5 && (
        <Card title={t('op2.bench')} tight>
          {theirs.slice(5).map((p) => {
            const g = guardOf(p.id);
            const fit = g ? fitOf(r, adv(p.id), g) : null;
            return (
              <button key={p.id} className="row" onClick={() => openGuard(p.id)}>
                <div className="avatar" style={{ background: '#fee2e2', color: 'var(--red)', fontSize: 13 }}>
                  {p.position}
                </div>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}><FlagName id={p.id} name={p.name} /></div>
                  <div className="small muted">
                    <StatLine p={p} />
                  </div>
                </div>
                <div style={{ textAlign: 'right' }} className="small">
                  <div style={{ fontWeight: 600, color: fit ? FIT_COLOR[fit] : undefined }}>
                    🛡 {g ? lastName(myName(g) ?? '') : t('op.byPosition')}
                    {g && g === adv(p.id)?.suggested ? ' ★' : ''}
                  </div>
                </div>
              </button>
            );
          })}
        </Card>
      )}

      <Card title={t('op.defendTitle')}>
        <div className="seg">
          {DEFENDS.map((d) => (
            <button key={d} aria-pressed={plan.defend === d} onClick={() => setPlan({ ...plan, defend: d })}>
              {t(`op.defend.${d}` as Key)}
              {r.suggested.defend === d ? ' ★' : ''}
            </button>
          ))}
        </div>
        <p className="small muted" style={{ marginBottom: 0 }}>
          {t(`op.defendHint.${plan.defend}` as Key)}
        </p>
      </Card>
    </>
  );
}

function GuardSheet({ r, plan, setPlan, oppId, onClose }: { r: OpponentReportDto; plan: GamePlanDto; setPlan: (p: GamePlanDto) => void; oppId: string; onClose: () => void }) {
  const { t } = useI18n();
  const { open } = useApp();
  const o = r.theirPlayers.find((p) => p.id === oppId);
  const adv = r.matchupAdvice.find((a) => a.attackerId === oppId);
  if (!o) return null;
  const matchups = plan.matchups ?? {};
  const current = matchups[oppId] ?? null;
  const fallback = defaultGuard(r, oppId);
  const oppStarter = r.theirPlayers.indexOf(o) < 5;
  const set = (myId: string | null) => {
    const next = { ...matchups };
    // One defender guards one man: drop his old assignment.
    for (const [k, v] of Object.entries(next)) if (v === myId) delete next[k];
    if (myId) next[oppId] = myId;
    else delete next[oppId];
    setPlan({ ...plan, matchups: next });
    onClose();
  };
  const isLeader = r.leaders.some((l) => l.id === oppId);
  const order = adv ? adv.options.map((x) => r.myPlayers.find((p) => p.id === x.defenderId)!).filter(Boolean) : r.myPlayers;
  return (
    <Sheet onClose={onClose} label={o.name}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <div>
          <div className="small muted">{t('op2.opponentPlayer')}</div>
          <div className="num" style={{ fontSize: 22, fontWeight: 700 }}>
            {o.position} <FlagName id={o.id} name={o.name} />
          </div>
          <div className="small muted">
            {o.heightCm} cm · <StatLine p={o} />
          </div>
        </div>
        <button className="linkbtn" onClick={onClose}>
          {t('close')}
        </button>
      </div>
      <div>
        <div className="small" style={{ fontWeight: 600, marginBottom: 4 }}>
          {t('op2.whereShoots')}
        </div>
        <ShotMix p={o} />
      </div>
      <div className="op-skills">
        <SkillBar label={t('op.zone.three')} v={o.three} />
        <SkillBar label={t('op.zone.mid')} v={o.mid} />
        <SkillBar label={t('op.zone.inside')} v={o.inside} />
      </div>
      <button className="linkbtn" style={{ alignSelf: 'flex-start' }} onClick={() => (onClose(), open({ kind: 'player', id: o.id }))}>
        {t('op2.playerCard')} ›
      </button>

      {isLeader && (
        <label className="op-toggle">
          <input type="checkbox" checked={plan.stopPlayerId === oppId} onChange={(e) => setPlan({ ...plan, stopPlayerId: e.target.checked ? oppId : null })} />
          <span>
            <b>🎯 {t('op2.stopHim')}</b>
            {r.suggested.stopPlayerId === oppId ? ' ★' : ''}
            <br />
            <span className="small muted">{t('op.stopHint')}</span>
          </span>
        </label>
      )}

      <div>
        <div style={{ fontWeight: 700, marginBottom: 2 }}>{t('op2.whoGuardsHim')}</div>
        <div className="small muted">{t('op2.whoGuardsHimHint')}</div>
      </div>
      <div>
        <button className="row op-pick" aria-pressed={!current} onClick={() => set(null)}>
          <div className="grow">
            <div style={{ fontWeight: 600 }}>{t('op.byPosition')}</div>
            <div className="small muted">{t('op2.byPositionHint', { name: r.myPlayers.find((p) => p.id === fallback)?.name ?? '—' })}</div>
          </div>
        </button>
        {order.map((p) => {
          const opt = adv?.options.find((x) => x.defenderId === p.id);
          const fit = fitOf(r, adv, p.id);
          const sug = adv?.suggested === p.id;
          const benchNote = oppStarter && !p.starter;
          return (
            <button key={p.id} className="row op-pick" aria-pressed={current === p.id} onClick={() => set(p.id)}>
              <div className="avatar" style={{ fontSize: 13 }}>
                {p.position}
              </div>
              <div className="grow" style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <b><FlagName id={p.id} name={p.name} /></b>
                  {fit && (
                    <span className="op-fit" style={{ color: FIT_COLOR[fit], borderColor: FIT_COLOR[fit] }}>
                      {t(`op2.fit.${fit}`)}
                    </span>
                  )}
                  {sug && <span className="op-star">★ {t('op2.suggested')}</span>}
                </div>
                <div className="small muted">
                  <StatLine p={p} /> {p.stats ? '· ' : ''}
                  <DefStatLine p={p} />
                </div>
                <div className="op-skills compact">
                  <SkillBar label={t('op2.defPerim')} v={p.perimDef} />
                  <SkillBar label={t('op2.defInside')} v={p.intDef} />
                </div>
                {opt?.mismatch && mismatchMatters(o, opt.mismatch) && <div className="small bad">⚠ {t(`op2.mm.${opt.mismatch}`)}</div>}
                {benchNote && <div className="small muted">{t('op2.benchNote')}</div>}
              </div>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}

// ---------- tab: offence ----------

/** Short summary of a player's role for the court. */
function roleText(t: (k: Key, v?: Record<string, string | number>) => string, role: Role | undefined): string {
  if (!role || (role.volume === 'normal' && role.zone === 'auto')) return t('op2.roleUsual');
  const parts: string[] = [];
  if (role.volume !== 'normal') parts.push(t(`op.volume.${role.volume}` as Key));
  if (role.zone !== 'auto') parts.push(t(`op.zoneBtn.${role.zone}` as Key));
  return parts.join(' · ');
}

function bestZone(p: PlanPlayerDto): 'three' | 'mid' | 'inside' {
  return (['three', 'mid', 'inside'] as const).reduce((b, z) => (p.pps[z] > p.pps[b] ? z : b), 'three' as 'three' | 'mid' | 'inside');
}

/** The assistant's pick of the defender to attack: the weakest one in their starting five for our usual shots. */
function weakestDefender(r: OpponentReportDto): string | null {
  const five = r.theirPlayers.slice(0, 5);
  if (!five.length) return null;
  return five.reduce((b, p) => (p.perimDef + p.intDef < b.perimDef + b.intDef ? p : b)).id;
}

function OffenseTab({ r, plan, openRole, openAttack }: { r: OpponentReportDto; plan: GamePlanDto; openRole: (id: string) => void; openAttack: () => void }) {
  const { t } = useI18n();
  const roles = plan.roles ?? {};
  const mine = r.myPlayers.slice(0, 8);
  const toks: Tok[] = mine.slice(0, 5).map((p) => ({
    p,
    below: roleText(t, roles[p.id]),
    badge: [plan.focusPlayerId === p.id ? '★' : '', plan.clutchPlayerId === p.id ? '⏱' : ''].join('') || undefined,
  }));
  const attack = r.theirPlayers.find((p) => p.id === plan.attackPlayerId);
  const nm = (id: string | null | undefined) => r.myPlayers.find((p) => p.id === id)?.name;
  return (
    <>
      <Card title={t('op2.ourOffense')}>
        <p className="small muted" style={{ margin: '0 0 10px' }}>
          {t('op2.roleHint')}
        </p>
        <PlanCourt toks={toks} side="mine" onTap={openRole} colors={r.myTeam?.colors} />
        <div className="small op-legend">
          <span>★ {t('op2.legendFocus')}</span>
          <span>⏱ {t('op2.legendClutch')}</span>
        </div>
      </Card>

      <Card tight>
        <div className="kv" style={{ borderTop: 0, padding: '12px 16px' }}>
          <span className="muted">★ {t('op.focus')}</span>
          <b>{nm(plan.focusPlayerId) ?? t('op.coachDecides')}</b>
        </div>
        <div className="kv" style={{ padding: '12px 16px' }}>
          <span className="muted">⏱ {t('op.clutch')}</span>
          <b>{nm(plan.clutchPlayerId) ?? t('op.coachDecides')}</b>
        </div>
        <button className="kv newslink" style={{ padding: '12px 16px' }} onClick={openAttack}>
          <span className="muted">⚔ {t('op.attack')}</span>
          <b>
            {attack ? `${attack.position} ${lastName(attack.name)}` : t('op.nobody')} ›
          </b>
        </button>
      </Card>

      {mine.length > 5 && (
        <Card title={t('op2.benchMine')} tight>
          {mine.slice(5).map((p) => (
            <button key={p.id} className="row" onClick={() => openRole(p.id)}>
              <div className="avatar" style={{ fontSize: 13 }}>
                {p.position}
              </div>
              <div className="grow" style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>
                  <FlagName id={p.id} name={p.name} /> {plan.focusPlayerId === p.id ? '★' : ''}
                  {plan.clutchPlayerId === p.id ? '⏱' : ''}
                </div>
                <div className="small muted">
                  <StatLine p={p} />
                </div>
              </div>
              <span className="small" style={{ fontWeight: 600 }}>
                {roleText(t, roles[p.id])} ›
              </span>
            </button>
          ))}
        </Card>
      )}
    </>
  );
}

function RoleSheet({ r, plan, setPlan, myId, onClose }: { r: OpponentReportDto; plan: GamePlanDto; setPlan: (p: GamePlanDto) => void; myId: string; onClose: () => void }) {
  const { t, num } = useI18n();
  const { open } = useApp();
  const p = r.myPlayers.find((x) => x.id === myId);
  if (!p) return null;
  const roles = plan.roles ?? {};
  const role = roles[p.id] ?? { volume: 'normal', zone: 'auto' };
  const setRole = (next: Role) => setPlan({ ...plan, roles: { ...roles, [p.id]: next } });
  const best = bestZone(p);
  return (
    <Sheet onClose={onClose} label={p.name}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <div>
          <div className="small muted">{t('op2.ourPlayer')}</div>
          <div className="num" style={{ fontSize: 22, fontWeight: 700 }}>
            {p.position} <FlagName id={p.id} name={p.name} />
          </div>
          <div className="small muted">
            <StatLine p={p} />
          </div>
        </div>
        <button className="linkbtn" onClick={onClose}>
          {t('close')}
        </button>
      </div>
      <div className="op-skills">
        <SkillBar label={t('op.zone.three')} v={p.three} />
        <SkillBar label={t('op.zone.mid')} v={p.mid} />
        <SkillBar label={t('op.zone.inside')} v={p.inside} />
      </div>
      <div className="op-note">{t('op2.bestZone', { zone: t(`op.zone.${best}` as Key).toLowerCase(), n: num(p.pps[best], 2) })}</div>
      <button className="linkbtn" style={{ alignSelf: 'flex-start' }} onClick={() => (onClose(), open({ kind: 'player', id: p.id }))}>
        {t('op2.playerCard')} ›
      </button>

      <div>
        <div style={{ fontWeight: 600, marginBottom: 6 }}>{t('op2.howMuch')}</div>
        <div className="seg">
          {VOLUMES.map((v) => (
            <button key={v} aria-pressed={role.volume === v} onClick={() => setRole({ ...role, volume: v })}>
              {t(`op.volume.${v}` as Key)}
            </button>
          ))}
        </div>
      </div>
      <div>
        <div style={{ fontWeight: 600, marginBottom: 6 }}>{t('op2.fromWhere')}</div>
        <div className="seg">
          {ZONES.map((z) => (
            <button key={z} aria-pressed={role.zone === z} onClick={() => setRole({ ...role, zone: z })}>
              {t(`op.zoneBtn.${z}` as Key)}
              {z === best ? ' ★' : ''}
            </button>
          ))}
        </div>
        <div className="small muted" style={{ marginTop: 4 }}>
          {t('op2.zoneWarn')}
        </div>
      </div>
      <label className="op-toggle">
        <input type="checkbox" checked={plan.focusPlayerId === p.id} onChange={(e) => setPlan({ ...plan, focusPlayerId: e.target.checked ? p.id : null })} />
        <span>
          <b>★ {t('op2.focusHim')}</b>
          <br />
          <span className="small muted">{t('op.focusHint')}</span>
        </span>
      </label>
      <label className="op-toggle">
        <input type="checkbox" checked={plan.clutchPlayerId === p.id} onChange={(e) => setPlan({ ...plan, clutchPlayerId: e.target.checked ? p.id : null })} />
        <span>
          <b>⏱ {t('op2.clutchHim')}</b>
          <br />
          <span className="small muted">{t('op.clutchHint')}</span>
        </span>
      </label>
      <button className="btn primary" onClick={onClose}>
        {t('op2.done')}
      </button>
    </Sheet>
  );
}

function AttackSheet({ r, plan, setPlan, onClose }: { r: OpponentReportDto; plan: GamePlanDto; setPlan: (p: GamePlanDto) => void; onClose: () => void }) {
  const { t } = useI18n();
  const sug = weakestDefender(r);
  const pick = (id: string | null) => {
    setPlan({ ...plan, attackPlayerId: id });
    onClose();
  };
  return (
    <Sheet onClose={onClose} label={t('op.attack')}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <div>
          <div className="num" style={{ fontSize: 22, fontWeight: 700 }}>
            ⚔ {t('op.attack')}
          </div>
          <div className="small muted">{t('op2.attackHint')}</div>
        </div>
        <button className="linkbtn" onClick={onClose}>
          {t('close')}
        </button>
      </div>
      <div>
        <button className="row op-pick" aria-pressed={!plan.attackPlayerId} onClick={() => pick(null)}>
          <div className="grow" style={{ fontWeight: 600 }}>
            {t('op.nobody')}
          </div>
        </button>
        {r.theirPlayers.slice(0, 8).map((p) => (
          <button key={p.id} className="row op-pick" aria-pressed={plan.attackPlayerId === p.id} onClick={() => pick(p.id)}>
            <div className="avatar" style={{ background: '#fee2e2', color: 'var(--red)', fontSize: 13 }}>
              {p.position}
            </div>
            <div className="grow" style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>
                <FlagName id={p.id} name={p.name} />
                {sug === p.id && <span className="op-star"> ★ {t('op2.suggested')}</span>}
              </div>
              <div className="op-skills compact">
                <SkillBar label={t('op2.defPerim')} v={p.perimDef} />
                <SkillBar label={t('op2.defInside')} v={p.intDef} />
              </div>
              {!p.starter && <div className="small muted">{t('op2.benchAttack')}</div>}
            </div>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

// ---------- tab: tactics ----------

const TAC_OPTIONS: { key: keyof Tactics; values: string[] }[] = [
  { key: 'pace', values: ['slow', 'normal', 'fast'] },
  { key: 'focus', values: ['balanced', 'three', 'inside'] },
  { key: 'defense', values: ['man', 'zone'] },
];

function TacticsTab({ r, plan, setPlan, onClear }: { r: OpponentReportDto; plan: GamePlanDto; setPlan: (p: GamePlanDto) => void; onClear?: () => void }) {
  const { t } = useI18n();
  const tac = plan.tactics ?? r.myTactics;
  return (
    <Card title={t('op.gameTactics')}>
      <div className="seg" style={{ marginBottom: 12 }}>
        <button aria-pressed={plan.tactics === null} onClick={() => setPlan({ ...plan, tactics: null })}>
          {t('op.tacUsual')}
        </button>
        <button aria-pressed={plan.tactics !== null} onClick={() => setPlan({ ...plan, tactics: { ...r.myTactics } })}>
          {t('op.tacCustom')}
        </button>
      </div>
      {TAC_OPTIONS.map((o) => (
        <div key={o.key} style={{ marginBottom: 10, opacity: plan.tactics ? 1 : 0.55 }}>
          <div className="small muted" style={{ marginBottom: 4 }}>
            {t(`tac.${o.key}` as Key)}
          </div>
          <div className="seg">
            {o.values.map((v) => (
              <button key={v} disabled={!plan.tactics} aria-pressed={tac[o.key] === v} onClick={() => setPlan({ ...plan, tactics: { ...tac, [o.key]: v } as Tactics })}>
                {t(`tac.${o.key}.${v}` as Key)}
              </button>
            ))}
          </div>
        </div>
      ))}
      <p className="small muted" style={{ marginBottom: 0 }}>
        {t('op.planNote')}
      </p>
      {onClear && (
        <button className="btn" style={{ width: '100%', marginTop: 10 }} onClick={onClear}>
          {t('op.clearPlan')}
        </button>
      )}
    </Card>
  );
}
