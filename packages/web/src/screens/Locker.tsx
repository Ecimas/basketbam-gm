import { useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Loading, Pill, TopBar } from '../ui/components';
import type { LockerDto } from '../game/dto';
import { FlagName } from '../ui/Flag';

export function moodFace(m: number): string {
  return m >= 70 ? '😄' : m >= 55 ? '🙂' : m >= 40 ? '😐' : m >= 25 ? '😟' : '😠';
}

function moodColor(m: number): string {
  return m >= 60 ? 'var(--green)' : m >= 40 ? 'var(--amber)' : 'var(--red)';
}

const GOOD_REASONS = new Set(['together', 'academy', 'age', 'eventsUp']);

const EVENT_ICON: Record<string, string> = { late: '⏰', fight: '🥊', role: '⭐', complaint: '📢', dinner: '🍽️' };

/** The open event with its answers (also used on the Today screen). */
export function LockerEventCard({ ev, compact }: { ev: NonNullable<LockerDto['event']>; compact?: boolean }) {
  const { t, money } = useI18n();
  const { api, act, toast } = useApp();
  const params = { a: ev.a.name, b: ev.b?.name ?? '', cost: money(ev.cost ?? 0) };
  const answer = (choice: string) =>
    act(async () => {
      const r = await api.lockerChoice(ev.id, choice);
      if (!r.ok) toast(t(`reason.${r.reason}` as Key));
      else toast(r.message === 'talkFailed' ? t('lk.talkFailed') : t('lk.answered'));
    });
  return (
    <div className="lk-event">
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <span style={{ fontSize: 28 }}>{EVENT_ICON[ev.kind]}</span>
        <div className="grow">
          <div style={{ fontWeight: 700 }}>{t(`lk.ev.${ev.kind}` as Key, params)}</div>
          {!compact && <div className="small muted" style={{ marginTop: 2 }}>{t(`lk.evText.${ev.kind}` as Key, params)}</div>}
          <div className="small" style={{ color: 'var(--accent)', fontWeight: 600, marginTop: 2 }}>
            {ev.daysLeft > 1 ? t('lk.daysLeft', { n: ev.daysLeft }) : t('lk.lastDay')}
          </div>
        </div>
      </div>
      <div className="lk-choices">
        {ev.choices.map((c) => (
          <button key={c} className={`btn${c === ev.choices[0] ? ' primary' : ''}`} onClick={() => answer(c)}>
            <span>{t(`lk.ch.${ev.kind}.${c}` as Key, params)}</span>
            {!compact && <small>{t(`lk.chHint.${ev.kind}.${c}` as Key, params)}</small>}
          </button>
        ))}
      </div>
    </div>
  );
}

function RelationMap({ l, sel, onSel }: { l: LockerDto; sel: string | null; onSel: (id: string | null) => void }) {
  const { t } = useI18n();
  const n = l.players.length;
  const W = 340;
  const c = W / 2;
  const R = 128;
  const pos = new Map(
    l.players.map((p, i) => {
      const a = (i / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2;
      return [p.id, { x: c + R * Math.cos(a), y: c + R * Math.sin(a) }] as const;
    }),
  );
  return (
    <svg className="lk-map" viewBox={`0 0 ${W} ${W}`} role="img" aria-label={t('lk.mapLabel', { f: l.bonds.filter((b) => b.value > 0).length, r: l.bonds.filter((b) => b.value < 0).length })}>
      <circle cx={c} cy={c} r={R} fill="none" stroke="var(--line2)" strokeWidth={1} />
      {l.bonds.map((b) => {
        const A = pos.get(b.a);
        const B = pos.get(b.b);
        if (!A || !B) return null;
        const friend = b.value > 0;
        const dim = sel !== null && b.a !== sel && b.b !== sel;
        return (
          <line
            key={`${b.a}${b.b}`}
            x1={A.x}
            y1={A.y}
            x2={B.x}
            y2={B.y}
            stroke={friend ? '#16a34a' : '#dc2626'}
            strokeWidth={1.5 + Math.min(4, Math.abs(b.value) / 15)}
            strokeDasharray={friend ? undefined : '6 4'}
            strokeLinecap="round"
            opacity={dim ? 0.08 : 0.75}
          />
        );
      })}
      {l.players.map((p) => {
        const P = pos.get(p.id)!;
        const on = sel === p.id;
        return (
          <g key={p.id} className="lk-node" onClick={() => onSel(on ? null : p.id)} role="button" aria-label={p.name} tabIndex={0}>
            <circle cx={P.x} cy={P.y} r={on ? 25 : 22} fill="#fff" stroke={moodColor(p.morale)} strokeWidth={on ? 5 : 4} />
            <text x={P.x} y={P.y + 5} textAnchor="middle" className="lk-ini">
              {p.initials}
            </text>
            {p.captain && (
              <g>
                <circle cx={P.x + 17} cy={P.y - 17} r={9} fill="var(--accent)" />
                <text x={P.x + 17} y={P.y - 13} textAnchor="middle" className="lk-badge">
                  C
                </text>
              </g>
            )}
            {!p.captain && p.leader && (
              <text x={P.x + 17} y={P.y - 11} textAnchor="middle" fontSize={14}>
                ⭐
              </text>
            )}
            {p.complaining && (
              <text x={P.x - 18} y={P.y - 11} textAnchor="middle" fontSize={14}>
                📢
              </text>
            )}
            <text x={P.x} y={P.y + 38} textAnchor="middle" className="lk-name">
              {p.name.split(' ').slice(-1)[0]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const w = 120;
  const h = 32;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - (v / 100) * h}`).join(' ');
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <line x1={0} x2={w} y1={h / 2} y2={h / 2} stroke="var(--line)" strokeDasharray="3 3" />
      <polyline points={pts} fill="none" stroke="var(--blue)" strokeWidth={2} />
    </svg>
  );
}

export function LockerPage() {
  const { t } = useI18n();
  const { close, open } = useApp();
  const l = useData((a) => a.locker());
  const [sel, setSel] = useState<string | null>(null);
  if (!l) return <><TopBar title={t('lk.title')} onBack={close} /><Loading /></>;
  const selected = l.players.find((p) => p.id === sel);
  const name = (id: string) => l.players.find((p) => p.id === id)?.name ?? '?';
  const selBonds = sel ? l.bonds.filter((b) => b.a === sel || b.b === sel).sort((a, b) => b.value - a.value) : [];
  const trend = l.target - l.mood;

  return (
    <>
      <TopBar title={t('lk.title')} onBack={close} />
      <main className="content">
        <section className="card full">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 44 }}>{moodFace(l.mood)}</span>
            <div className="grow">
              <div className="small muted">{t('lk.mood')}</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <b className="num" style={{ fontSize: 34, color: moodColor(l.mood) }}>{l.mood}</b>
                <span className="small muted">/ 100</span>
                <span className="small" style={{ fontWeight: 600, color: trend > 2 ? 'var(--green)' : trend < -2 ? 'var(--red)' : 'var(--muted)' }}>
                  {trend > 2 ? t('lk.rising') : trend < -2 ? t('lk.falling') : t('lk.steady')}
                </span>
              </div>
            </div>
            <Spark values={l.moodLog} />
          </div>
          <div className="lk-moodbar" role="img" aria-label={`${l.mood} / 100`}>
            <i style={{ left: `${l.mood}%` }} />
          </div>
          <div className="lk-effects">
            <span>🤝 {t('lk.chem')} <b className="num">{l.chemistry}</b></span>
            <span>🏋️ {t('lk.training')} <b className="num" style={{ color: l.trainingPct >= 0 ? 'var(--green)' : 'var(--red)' }}>{l.trainingPct >= 0 ? '+' : ''}{l.trainingPct} %</b></span>
          </div>
        </section>

        {l.event && (
          <Card title={t('lk.eventTitle')} className="full">
            <LockerEventCard ev={l.event} />
          </Card>
        )}

        <Card title={t('lk.map')} className="full">
          {l.players.length < 2 ? (
            <p className="small muted" style={{ margin: 0 }}>{t('lk.noPlayers')}</p>
          ) : (
            <>
              <RelationMap l={l} sel={sel} onSel={setSel} />
              <div className="lk-legend small muted">
                <span><i style={{ background: '#16a34a' }} /> {t('lk.friends')}</span>
                <span><i className="dash" /> {t('lk.rivals')}</span>
                <span>C {t('lk.captain')}</span>
                <span>⭐ {t('lk.leader')}</span>
              </div>
              {selected ? (
                <div style={{ marginTop: 8 }}>
                  <button className="row" onClick={() => open({ kind: 'player', id: selected.id })}>
                    <div className="grow">
                      <div className="name">
                        <FlagName id={selected.id} name={selected.name} /> {selected.captain && <Pill tone="warn">{t('lk.captain')}</Pill>} {selected.leader && !selected.captain && <Pill tone="info">{t('lk.leader')}</Pill>}
                      </div>
                      <div className="small muted">
                        {selected.position} · {t('lk.morale')} {moodFace(selected.morale)} {selected.morale}
                        {selected.complaining && <> · {t('lk.complains')}</>}
                      </div>
                    </div>
                    <span className="chev">›</span>
                  </button>
                  {selBonds.length === 0 && <p className="small muted" style={{ margin: '4px 0 0' }}>{t('lk.neutral')}</p>}
                  {selBonds.map((b) => {
                    const other = b.a === sel ? b.b : b.a;
                    return (
                      <div key={other} className="row" style={{ cursor: 'default', minHeight: 40 }}>
                        <span style={{ fontSize: 18 }}>{b.value > 0 ? '💚' : '💢'}</span>
                        <div className="grow">
                          <div className="name">{name(other)}</div>
                          <div className="small muted">
                            {b.reasons
                              .filter((r) => (b.value > 0 ? GOOD_REASONS.has(r) : !GOOD_REASONS.has(r)))
                              .map((r) => t(`lk.why.${r}` as Key))
                              .join(' · ') || t('lk.why.click')}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="small muted" style={{ margin: '8px 0 0' }}>{t('lk.tapHint')}</p>
              )}
            </>
          )}
        </Card>

        <Card title={t('lk.howTitle')}>
          <p className="small" style={{ margin: 0 }}>{t('lk.how1')}</p>
          <p className="small" style={{ margin: '6px 0 0' }}>{t('lk.how2')}</p>
          <p className="small" style={{ margin: '6px 0 0' }}>{t('lk.how3')}</p>
        </Card>

        {(l.log.length > 0 || l.complaining.length > 0) && (
          <Card title={t('lk.history')} tight>
            {l.complaining.map((c) => (
              <div key={c.id} className="row" style={{ cursor: 'default' }}>
                <span style={{ fontSize: 20 }}>📢</span>
                <div className="grow small">{t('lk.complainNow', { a: c.name })}</div>
              </div>
            ))}
            {l.log.map((x, i) => (
              <div key={i} className="row" style={{ cursor: 'default' }}>
                <span style={{ fontSize: 20 }}>{EVENT_ICON[x.kind]}</span>
                <div className="grow">
                  <div className="small">{t(`lk.ev.${x.kind}` as Key, { a: x.a, b: x.b ?? '' })}</div>
                  <div className="small muted">
                    {t(`lk.ch.${x.kind}.${x.choice}` as Key, { a: x.a, b: x.b ?? '', cost: '' })}
                    {x.failed && <> · {t('lk.failed')}</>}
                  </div>
                </div>
              </div>
            ))}
          </Card>
        )}
      </main>
    </>
  );
}

/** Small locker-room card for the roster screen. */
export function LockerSummary() {
  const { t } = useI18n();
  const { open } = useApp();
  const l = useData((a) => a.locker());
  if (!l) return null;
  return (
    <button className="card full lk-sum" onClick={() => open({ kind: 'page', page: 'locker' })}>
      <span style={{ fontSize: 32 }}>{moodFace(l.mood)}</span>
      <div className="grow" style={{ textAlign: 'left' }}>
        <div style={{ fontWeight: 700 }}>
          {t('lk.title')} · <span className="num" style={{ color: moodColor(l.mood) }}>{l.mood}</span>
        </div>
        <div className="small muted">
          {l.event ? `${EVENT_ICON[l.event.kind]} ${t(`lk.ev.${l.event.kind}` as Key, { a: l.event.a.name, b: l.event.b?.name ?? '' })}` : t('lk.sumHint', { f: l.bonds.filter((b) => b.value > 0).length, r: l.bonds.filter((b) => b.value < 0).length })}
        </div>
      </div>
      <span className="chev">›</span>
    </button>
  );
}
