import { useState } from 'react';
import { Face } from '../ui/Face';
import { useI18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Loading, Pill, Sheet, TopBar, ValueDelta } from '../ui/components';
import { AdviceBox, Delta } from './Training';
import { SLOTS } from '../ui/RosterLine';
import { PlayerReportView } from '../ui/PlayerReport';
import { Flag } from '../ui/Flag';
import { COUNTRIES, nationalityOf } from '@basketbam/engine';

function barColor(v: number): string {
  if (v >= 65) return 'var(--green)';
  if (v >= 50) return 'var(--blue)';
  return 'var(--faint)';
}

export function PlayerScreen({ id }: { id: string }) {
  const { t, money, num, lang } = useI18n();
  const { api, act, close, open, toast } = useApp();
  const p = useData((a) => a.player(id), [id]);
  const [confirmRelease, setConfirmRelease] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [allTags, setAllTags] = useState(false);
  if (!p) return <Loading />;

  const deltas = new Map((p.condition?.seasonAttrs ?? []).map((x) => [x.key, x.delta]));
  const pot = p.potLo === p.potHi ? `${p.potLo}` : `${p.potLo}–${p.potHi}`;

  const release = () =>
    act(async () => {
      const r = await api.releasePlayer(p.id);
      if (r.ok) {
        toast(t('pl.released', { player: p.name }));
        close();
      } else toast(t(`reason.${r.reason}` as Key));
    });

  const releaseCard = p.isMine && p.status === 'roster' && !p.borrowed && confirmRelease && (
    <Card tight className="full">
          {(
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div>{t('pl.releaseConfirm', { player: p.name, cost: money(p.releaseCost) })}</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn" style={{ flex: 1 }} onClick={() => setConfirmRelease(false)}>
                  {t('cancel')}
                </button>
                <button className="btn primary" style={{ flex: 1, background: '#b91c1c', borderColor: '#b91c1c' }} onClick={release}>
                  {t('pl.releaseYes')}
                </button>
              </div>
            </div>
          )}
        </Card>
  );

  const runRes = (fn: () => Promise<{ ok: boolean; reason?: string }>, ok?: string) =>
    act(async () => {
      const r = await fn();
      if (!r.ok) toast(t(`reason.${r.reason}` as Key));
      else if (ok) toast(ok);
    });

  // One clear main button; everything else lives in the "Actions" sheet.
  type Act = { icon: string; label: string; run: () => void; danger?: boolean };
  let primary: Act | null = null;
  const more: Act[] = [];
  if (p.isMine) {
    if (p.status === 'academy') primary = { icon: '⬆️', label: t('ro.promote'), run: () => runRes(() => api.promoteFromAcademy(p.id)) };
    else if (!p.sentDown) primary = { icon: '🏀', label: p.rotationSpot !== null && p.rotationSpot < 5 ? t('pl.changeSpot') : t('pl.toStarters'), run: () => open({ kind: 'starter', playerId: p.id }) };
    if (p.status === 'roster' && !p.isCaptain) more.push({ icon: '©️', label: t('cap.make'), run: () => runRes(() => api.setCaptain(p.id), t('cap.set', { player: p.name })) });
    if (p.status !== 'academy' && !p.borrowed) more.push({ icon: '✍️', label: t('pl.extend'), run: () => open({ kind: 'extend', playerId: p.id }) });
    if (p.condition) more.push({ icon: '🏋️', label: t('tr.setTraining'), run: () => open({ kind: 'playerTraining', playerId: p.id }) });
    if (p.sendDown)
      more.push({
        icon: p.sentDown ? '↩️' : '🔽',
        label: p.sentDown ? t('yt.recallLong') : t('yt.send'),
        run: () => runRes(() => api.setSecondTeam(p.id, !p.sentDown), p.sentDown ? t('yt.recalled', { player: p.name }) : t('yt.sent', { player: p.name })),
      });
    if (!p.borrowed) more.push({ icon: '🏷️', label: p.listed ? t('pl.unlist') : t('pl.list'), run: () => runRes(() => api.toggleListed(p.id), p.listed ? t('list.off') : t('list.on')) });
    if (p.status === 'roster' && !p.borrowed) more.push({ icon: '🔁', label: p.loanListed !== null ? `${t('ln.offer')} ✓` : t('ln.offer'), run: () => open({ kind: 'loanOffer', playerId: p.id }) });
    if (p.status === 'roster' && !p.borrowed) more.push({ icon: '✖️', label: t('pl.release'), danger: true, run: () => setConfirmRelease(true) });
  } else if (!p.loanedOut && p.status !== 'retired') {
    if (p.pendingOfferId === null && p.loan === null) primary = { icon: '💰', label: t('pl.offer'), run: () => open({ kind: 'offer', playerId: p.id }) };
    more.push({ icon: '🔍', label: t('sc.open'), run: () => open({ kind: 'scoutReport', playerId: p.id }) });
  }
  const blockedNote = !p.isMine && !p.loanedOut && p.status !== 'retired' && primary === null ? (p.loan ? t('pl.onLoanNoOffer') : t('pl.offerPending')) : null;

  const actions = (primary || more.length > 0 || blockedNote) && (
    <div className="pl-actions full">
      {primary ? (
        <button className="btn primary big" onClick={primary.run}>
          {primary.icon} {primary.label}
        </button>
      ) : blockedNote ? (
        <div className="panel small" style={{ flex: 1, display: 'flex', alignItems: 'center' }}>{blockedNote}</div>
      ) : (
        <div style={{ flex: 1 }} />
      )}
      {more.length === 1 && !p.isMine ? (
        <button className="btn big" onClick={more[0]!.run}>
          {more[0]!.icon} {primary ? '' : more[0]!.label}
        </button>
      ) : (
        more.length > 0 && (
          <button className="btn big" onClick={() => setSheet(true)} aria-label={t('pl.actions')}>
            ⋯ {primary ? '' : t('pl.actions')}
          </button>
        )
      )}
    </div>
  );

  const actionSheet = sheet && (
    <Sheet onClose={() => setSheet(false)} label={t('pl.actions')}>
      <div className="card-head">
        <h2>{t('pl.actions')}</h2>
        <button className="linkbtn" onClick={() => setSheet(false)}>
          {t('close')}
        </button>
      </div>
      <div className="act-list">
        {more.map((x) => (
          <button
            key={x.label}
            className={`act-item${x.danger ? ' danger' : ''}`}
            onClick={() => {
              setSheet(false);
              x.run();
            }}
          >
            <span aria-hidden="true">{x.icon}</span>
            {x.label}
          </button>
        ))}
      </div>
    </Sheet>
  );

  const spot = p.rotationSpot;
  const slot = spot !== null && spot < 5 ? SLOTS[spot]! : null;
  const roleText =
    p.status === 'academy' ? t('ro.academy') : p.sentDown ? t('ro.secondTeam') : spot === null ? null : spot < 5 ? t('pl.spotStarter', { slot: slot! }) : spot < 12 ? t('ro.bench') : t('ro.deep');
  const tags = [
    p.injuryGames > 0 && <Pill key="inj" tone="bad">🤕 {t('ro.injured', { n: p.injuryGames })}</Pill>,
    p.listed && <Pill key="listed" tone="warn">{t('ro.listed')}</Pill>,
    ...p.honours.awards.slice(0, 3).map((a) => (
      <Pill key={`${a.season}${a.kind}`} tone="good">
        🏆 {t(`hn.award.${a.kind}` as Key)} · {t('hn.season', { n: a.season })}
      </Pill>
    )),
    p.honours.rounds > 0 && <Pill key="rounds" tone="good">⭐ {t('hn.picks', { n: p.honours.rounds })}</Pill>,
    ...p.tags.map((tag) => (
      <Pill key={tag.key} tone={tag.tone}>
        {t(`tag.${tag.key}` as Key)}
      </Pill>
    )),
  ].filter(Boolean);
  const bestPos = SLOTS.reduce((a, b) => (p.positionOvr[b] > p.positionOvr[a] ? b : a), p.position);
  const s = p.stats;
  const statCells: [string, string][] = [
    [t('st.gp'), String(s.gp)],
    [t('st.min'), num(s.min, 1)],
    [t('st.pts'), num(s.pts, 1)],
    [t('st.reb'), num(s.reb, 1)],
    [t('st.ast'), num(s.ast, 1)],
    [t('pl.stl'), num(s.stl, 1)],
    [t('pl.blk'), num(s.blk, 1)],
    [t('pl.tov'), num(s.tov, 1)],
    [t('st.eff'), num(s.eff, 1)],
    [t('pl.fgPct'), `${num(s.fgPct, 0)}%`],
    [t('pl.tpPct'), `${num(s.tpPct, 0)}%`],
    [t('pl.ftPct'), `${num(s.ftPct, 0)}%`],
  ];
  const effMax = Math.max(10, ...p.recentEff.map((v) => Math.abs(v)));

  return (
    <>
      <TopBar title={p.name} sub={p.team ? p.team.name : t('pl.freeAgent')} onBack={close} />
      <main className="content">
        {/* Who he is. */}
        <section className="card full pl-hero" style={{ ['--club' as string]: p.team?.colors[0] ?? 'var(--accent)' }}>
          <div className="pl-hero-top">
            <div className="pl-av" aria-hidden="true">
              <Face id={p.id} name={p.name} age={p.age} colors={p.team?.colors} size={72} />
              {p.isCaptain && <span className="cap">C</span>}
            </div>
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="pl-pos">{t(`ro.posName.${p.position}` as Key)}</div>
              <div className="pl-country">
                <Flag id={p.id} name={p.name} size={20} />
                {COUNTRIES[nationalityOf(p.id, p.name)][lang]}
              </div>
              <div className="small muted">
                {p.position} · {t('pl.age', { n: p.age })} · {p.heightCm} cm
              </div>
              {roleText && <div className="pl-role">{roleText}</div>}
            </div>
            <div className="pl-num">
              <div className="ovr-b">
                <b className="num">{p.ovr}</b>
                <span>OVR</span>
              </div>
              <div className="pot-b">
                <b className="num">{pot}</b>
                <span>POT</span>
              </div>
            </div>
          </div>
          {tags.length > 0 && (
            <div className="pl-tags">
              {(allTags || tags.length <= 3 ? tags : tags.slice(0, 2)).map((x) => x)}
              {tags.length > 3 && !allTags && (
                <button className="tag grey" onClick={() => setAllTags(true)}>
                  +{tags.length - 2}
                </button>
              )}
            </div>
          )}
          {p.loan && (
            <div className="panel small" style={{ marginTop: 12 }}>
              {p.borrowed
                ? t('pl.borrowedNote', { team: p.loan.fromName, season: p.loan.untilSeason })
                : t('pl.loanNote', { team: p.loan.toName, from: p.loan.fromName, season: p.loan.untilSeason })}
            </div>
          )}
          {(p.loanedOut || p.borrowed) && (
            <button className="btn primary full" style={{ marginTop: 10 }} onClick={() => open({ kind: 'loan', playerId: p.id })}>
              {t('ln.page')}
            </button>
          )}
          {p.loanListed !== null && (
            <div className="panel small" style={{ marginTop: 12 }}>
              {t('ln.listedNote', { min: p.loanListed ? t('ln.minN', { n: p.loanListed }) : t('ln.noPromise') })}
            </div>
          )}
          {p.listed && (
            <div className="panel small" style={{ marginTop: 12 }}>
              {t('pl.listedNote')}
            </div>
          )}
        </section>

        {actions}

        {/* How he is right now: four small gauges. */}
        {(p.condition || p.morale !== null) && (
        <section className="card full pl-gauges">
          {p.condition && (
            <Gauge pct={p.condition.fitness} color={p.condition.fitness >= 85 ? 'var(--green)' : p.condition.fitness >= 70 ? 'var(--blue)' : p.condition.fitness >= 55 ? 'var(--amber)' : '#dc2626'} label={t('ro.fitness')}>
              {p.condition.fitness}
            </Gauge>
          )}
          <Gauge pct={p.form === 'up' ? 85 : p.form === 'down' ? 25 : p.form === 'flat' ? 55 : 0} color={p.form === 'up' ? 'var(--green)' : p.form === 'down' ? '#dc2626' : 'var(--blue)'} label={t('pl.form')}>
            {p.form === 'up' ? '▲' : p.form === 'down' ? '▼' : p.form === 'flat' ? '▬' : '–'}
          </Gauge>
          {p.morale !== null && (
            <Gauge pct={p.morale} color={p.morale >= 65 ? 'var(--green)' : p.morale <= 35 ? 'var(--amber)' : 'var(--blue)'} label={t('mor.title')}>
              {p.morale >= 65 ? '😀' : p.morale <= 35 ? '😟' : '🙂'}
            </Gauge>
          )}
          {p.condition && (
            <Gauge
              pct={Math.min(100, p.condition.injuryRisk * 1000)}
              color={p.condition.injuryRisk >= 0.04 ? '#dc2626' : p.condition.injuryRisk >= 0.02 ? 'var(--amber)' : 'var(--green)'}
              label={t('pl.riskShort')}
            >
              {p.condition.injuryRisk >= 0.04 ? '⚠' : p.condition.injuryRisk >= 0.02 ? '!' : '✓'}
            </Gauge>
          )}
        </section>
        )}

        {/* What he is good at: a hexagon of the six skill groups. */}
        <Card title={t('pl.attributes')}>
          <SkillHex skills={p.skills} />
          <details className="grp" style={{ marginTop: 6 }}>
            <summary>
              {t('pl.allAttrs')}
              <span style={{ color: 'var(--faint)', fontSize: 14 }}>▾</span>
            </summary>
            {p.groups.map((g) => (
              <div key={g.key} style={{ marginTop: 8 }}>
                <div className="small" style={{ fontWeight: 700, display: 'flex', justifyContent: 'space-between' }}>
                  <span>{t(`grp.${g.key}` as Key)}</span>
                  <span className="num" style={{ fontSize: 15 }}>{g.avg}</span>
                </div>
                {g.attrs.map((a) => (
                  <div key={a} className="attr">
                    <span className="l">{t(`attr.${a}` as Key)}</span>
                    <div className="bar">
                      <div style={{ width: `${p.attrs[a]}%`, background: barColor(p.attrs[a]) }} />
                    </div>
                    <span className="v">
                      {p.attrs[a]}
                      {deltas.get(a) ? <sup style={{ fontSize: 10, marginLeft: 2, color: deltas.get(a)! > 0 ? 'var(--green)' : '#dc2626' }}>{deltas.get(a)! > 0 ? `+${deltas.get(a)}` : deltas.get(a)}</sup> : null}
                    </span>
                  </div>
                ))}
              </div>
            ))}
          </details>
        </Card>

        {/* This season. */}
        <Card title={t('pl.season')}>
          {s.gp === 0 ? (
            <p className="small muted" style={{ margin: 0 }}>{t('pl.noGames')}</p>
          ) : (
            <>
              <div className="pl-stats">
                {statCells.map(([k, v]) => (
                  <div key={k}>
                    <b className="num">{v}</b>
                    <span>{k}</span>
                  </div>
                ))}
              </div>
              {p.recentEff.length > 0 && (
                <>
                  <div className="small muted" style={{ marginTop: 12 }}>{t('pl.lastGames', { n: p.recentEff.length })}</div>
                  <div className="effbars" role="img" aria-label={p.recentEff.join(', ')}>
                    {p.recentEff.map((v, i) => (
                      <div key={i}>
                        <span className="num">{v}</span>
                        <div className={v >= 0 ? 'pos' : 'neg'} style={{ height: `${Math.max(4, (Math.abs(v) / effMax) * 44)}px` }} />
                      </div>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </Card>

        {(p.youth || (p.isMine && (p.status === 'academy' || p.sentDown))) && (
          <Card title={t('yt.cardTitle')} action={p.isMine ? <button className="btn" onClick={() => open({ kind: 'page', page: 'youth' })}>{t('yt.open')}</button> : undefined}>
            {p.youth ? (
              <div className="pl-stats">
                {([
                  [t('st.gp'), String(p.youth.gp)],
                  [t('st.min'), num(p.youth.min, 1)],
                  [t('st.pts'), num(p.youth.pts, 1)],
                  [t('st.reb'), num(p.youth.reb, 1)],
                  [t('st.ast'), num(p.youth.ast, 1)],
                  [t('st.eff'), num(p.youth.eff, 1)],
                ] as [string, string][]).map(([k, v]) => (
                  <div key={k}>
                    <b className="num">{v}</b>
                    <span>{k}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="small muted" style={{ margin: 0 }}>{t('yt.noGames')}</p>
            )}
          </Card>
        )}

        <Card title={t('rp.title')}>
          <PlayerReportView p={p} />
        </Card>

        {p.status !== 'retired' && (
          <Card title={t('scr.title')}>
            <div className="small muted">{p.scouting.scout ? t('scr.by', { name: p.scouting.scout, skill: p.scouting.skill }) : t('scr.none')}</div>
            <div className="kv">
              <span>{t('sc.pot')}</span>
              <strong>POT {pot} · {p.scouting.potRange > 0 ? t('sc.potPm', { n: p.scouting.potRange }) : t('sc.potExact')}</strong>
            </div>
            {p.scouting.traits.length === 0 && <div className="small muted">{t('sc.needSkill', { n: p.scouting.needSkill })}</div>}
            <div className="small muted" style={{ marginTop: 6 }}>{t('sc.hint')}</div>
          </Card>
        )}

        {/* Where he can play. */}
        <Card title={t('pl.positions')}>
          <div className="posfit">
            {SLOTS.map((pos) => (
              <div key={pos} className={`${pos === p.position ? 'own' : ''}${pos === bestPos ? ' best' : ''}`}>
                <b className="num">{p.positionOvr[pos]}</b>
                <span className="num">{pos}</span>
              </div>
            ))}
          </div>
          <div className="small muted" style={{ marginTop: 8 }}>{t('pl.positionsHint', { pos: p.position })}</div>
        </Card>

        {p.condition && (
          <Card title={t('pl.training')} action={<button className="linkbtn" onClick={() => open({ kind: 'playerTraining', playerId: p.id })}>{t('tr.setTraining')}</button>}>
            <div className="kv" style={{ borderTop: 0 }}>
              <span>{t('tr.regime')}</span>
              <strong>{t(`tr.load.${p.condition.load}` as Key)} · {t(`tr.focus.${p.condition.focus}` as Key)}</strong>
            </div>
            <div className="kv">
              <span>{t('tr.thisSeasonLong')}</span>
              <strong><Delta d={p.condition.seasonOvrDelta} size={15} /> OVR</strong>
            </div>
            {p.advice && <div style={{ marginTop: 8 }}><AdviceBox playerId={p.id} a={p.advice} /></div>}
          </Card>
        )}

        <Card title={t('pl.contract')} tight>
          <div className="kv">
            <span>{t('pl.contractLabel')}</span>
            <strong>{p.salary > 0 ? t('pl.contractVal', { salary: money(p.salary), years: p.yearsLeft }) : t('pl.noContract')}</strong>
          </div>
          <div className="kv">
            <span>{t('pl.value')}</span>
            <strong>
              {money(p.marketValue)} <ValueDelta d={p.valueDelta} />
            </strong>
          </div>
        </Card>

        {p.history.length > 0 && (
          <Card title={t('pl.history')} tight>
            <div className="box-scroll">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t('pl.seasonCol')}</th>
                    <th>{t('pl.clubCol')}</th>
                    <th className="n">{t('st.gp')}</th>
                    <th className="n">{t('st.pts')}</th>
                    <th className="n">{t('st.reb')}</th>
                    <th className="n">{t('st.ast')}</th>
                    <th className="n">OVR</th>
                  </tr>
                </thead>
                <tbody>
                  {[...p.history].reverse().map((h) => (
                    <tr key={h.season}>
                      <td className="num" style={{ fontSize: 16 }}>{h.season}</td>
                      <td style={{ maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.teamName}</td>
                      <td className="n">{h.gp}</td>
                      <td className="n">{num(h.ppg, 1)}</td>
                      <td className="n">{num(h.rpg, 1)}</td>
                      <td className="n">{num(h.apg, 1)}</td>
                      <td className="n">{h.ovr}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}

        {releaseCard}
      </main>
      {actionSheet}
    </>
  );
}

/** A small ring gauge with a symbol or number inside and a label under it. */
function Gauge({ pct, color, label, children }: { pct: number; color: string; label: string; children: React.ReactNode }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <div className="gauge">
      <svg viewBox="0 0 52 52" width="52" height="52" aria-hidden="true">
        <circle cx="26" cy="26" r={r} fill="none" stroke="var(--line2)" strokeWidth="5" />
        <circle cx="26" cy="26" r={r} fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${(Math.max(0, Math.min(100, pct)) / 100) * c} ${c}`} transform="rotate(-90 26 26)" />
      </svg>
      <b style={{ color }}>{children}</b>
      <span>{label}</span>
    </div>
  );
}

const HEX_KEYS = ['sht', 'ins', 'reb', 'def', 'sta', 'ply'] as const;

/** Six skill groups as a filled hexagon (radar), values at the corners. */
function SkillHex({ skills }: { skills: Record<(typeof HEX_KEYS)[number], number> }) {
  const { t } = useI18n();
  const cx = 150;
  const cy = 118;
  const R = 82;
  const pt = (i: number, v: number) => {
    const ang = -Math.PI / 2 + (i * Math.PI) / 3;
    return [cx + Math.cos(ang) * R * (v / 100), cy + Math.sin(ang) * R * (v / 100)] as const;
  };
  const ring = (v: number) => HEX_KEYS.map((_, i) => pt(i, v).join(',')).join(' ');
  const shape = HEX_KEYS.map((k, i) => pt(i, Math.max(4, skills[k])).join(',')).join(' ');
  return (
    <svg className="hex" viewBox="0 0 300 240" role="img" aria-label={HEX_KEYS.map((k) => `${t(`pl.sk.${k}` as Key)} ${skills[k]}`).join(', ')}>
      {[25, 50, 75, 100].map((v) => (
        <polygon key={v} points={ring(v)} fill="none" stroke="var(--line)" strokeWidth="1" />
      ))}
      {HEX_KEYS.map((_, i) => {
        const [x, y] = pt(i, 100);
        return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="var(--line)" strokeWidth="1" />;
      })}
      <polygon points={shape} fill="rgba(29,78,216,.22)" stroke="var(--blue)" strokeWidth="2.5" strokeLinejoin="round" />
      {HEX_KEYS.map((k, i) => {
        const [x, y] = pt(i, 128);
        const v = skills[k];
        return (
          <g key={k}>
            <text x={x} y={y - 2} textAnchor="middle" className="hex-v" fill={v >= 65 ? 'var(--green)' : v < 45 ? '#9ca3af' : 'var(--ink)'}>
              {v}
            </text>
            <text x={x} y={y + 12} textAnchor="middle" className="hex-l">
              {t(`pl.sk.${k}` as Key)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
