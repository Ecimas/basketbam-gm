import { useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Loading, Pill, TopBar, ValueDelta } from '../ui/components';
import { AdviceBox, Delta, FitnessBar } from './Training';
import { SLOTS } from '../ui/RosterLine';
import { PlayerReportView } from '../ui/PlayerReport';

function barColor(v: number): string {
  if (v >= 65) return 'var(--green)';
  if (v >= 50) return 'var(--blue)';
  return 'var(--faint)';
}

export function PlayerScreen({ id }: { id: string }) {
  const { t, money, num } = useI18n();
  const { api, act, close, open, toast } = useApp();
  const p = useData((a) => a.player(id), [id]);
  const [confirmRelease, setConfirmRelease] = useState(false);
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

  const releaseCard = p.isMine && p.status === 'roster' && !p.borrowed && (
    <Card tight className="full">
          {!confirmRelease ? (
            <button className="btn danger" style={{ width: '100%' }} onClick={() => setConfirmRelease(true)}>
              {t('pl.release')}
            </button>
          ) : (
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

  const actions = p.isMine ? (
    <>
      <div className="btngrid full" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
        {p.status === 'academy' ? (
          <button className="btn primary" style={{ gridColumn: 'span 2' }} onClick={() => act(async () => {
            const r = await api.promoteFromAcademy(p.id);
            if (!r.ok) toast(t(`reason.${r.reason}` as Key));
          })}>
            {t('ro.promote')}
          </button>
        ) : p.sentDown ? null : (
          <button className="btn primary" style={{ gridColumn: 'span 2' }} onClick={() => open({ kind: 'starter', playerId: p.id })}>
            {p.rotationSpot !== null && p.rotationSpot < 5 ? t('pl.changeSpot') : t('pl.toStarters')}
          </button>
        )}
        {p.sendDown && (
          <button
            className="btn"
            style={{ gridColumn: 'span 2' }}
            onClick={() =>
              act(async () => {
                const r = await api.setSecondTeam(p.id, !p.sentDown);
                if (!r.ok) toast(t(`reason.${r.reason}` as Key));
                else toast(p.sentDown ? t('yt.recalled', { player: p.name }) : t('yt.sent', { player: p.name }));
              })
            }
          >
            {p.sentDown ? t('yt.recallLong') : t('yt.send')}
          </button>
        )}
        {p.status === 'roster' && !p.isCaptain && (
          <button
            className="btn"
            style={{ gridColumn: 'span 2' }}
            onClick={() =>
              act(async () => {
                const r = await api.setCaptain(p.id);
                if (!r.ok) toast(t(`reason.${r.reason}` as Key));
                else toast(t('cap.set', { player: p.name }));
              })
            }
          >
            {t('cap.make')}
          </button>
        )}
        {p.status !== 'academy' && !p.borrowed && (
          <button className="btn" onClick={() => open({ kind: 'extend', playerId: p.id })}>
            {t('pl.extend')}
          </button>
        )}
        {p.status === 'roster' && !p.borrowed && (
          <button className="btn" style={{ gridColumn: 'span 2' }} onClick={() => open({ kind: 'loanOffer', playerId: p.id })}>
            {p.loanListed !== null ? `${t('ln.offer')} ✓` : t('ln.offer')}
          </button>
        )}
        {!p.borrowed && (
          <button
            className="btn"
            onClick={() =>
              act(async () => {
                const r = await api.toggleListed(p.id);
                if (!r.ok) toast(t(`reason.${r.reason}` as Key));
                else toast(p.listed ? t('list.off') : t('list.on'));
              })
            }
          >
            {p.listed ? t('pl.unlist') : t('pl.list')}
          </button>
        )}
      </div>
    </>
  ) : p.loanedOut || p.status === 'retired' ? null : (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <button className="btn primary big full" disabled={p.pendingOfferId !== null || p.loan !== null} onClick={() => open({ kind: 'offer', playerId: p.id })}>
        {p.loan ? t('pl.onLoanNoOffer') : p.pendingOfferId ? t('pl.offerPending') : t('pl.offer')}
      </button>
      <button className="btn full" onClick={() => open({ kind: 'scoutReport', playerId: p.id })}>
        🔍 {t('sc.open')}
      </button>
    </div>
  );

  const spot = p.rotationSpot;
  const slot = spot !== null && spot < 5 ? SLOTS[spot]! : null;
  const roleText =
    p.status === 'academy' ? t('ro.academy') : p.sentDown ? t('ro.secondTeam') : spot === null ? null : spot < 5 ? t('pl.spotStarter', { slot: slot! }) : spot < 12 ? t('ro.bench') : t('ro.deep');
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
        <section className="card full">
          <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
            <div className="avatar" style={{ width: 64, height: 64, fontSize: 24, background: p.team?.colors[0] ?? '#ffedd5', color: p.team ? '#fff' : 'var(--accent)' }} aria-hidden="true">
              {p.initials}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700 }}>
                {p.position} · {t(`ro.posName.${p.position}` as Key)}
              </div>
              <div className="small muted">
                {t('pl.age', { n: p.age })} · {t('pl.height', { n: p.heightCm })} · {t('pl.wingspan', { n: p.wingspanCm })}
              </div>
            </div>
            <div className="pl-big">
              <div>
                <b className="num" style={{ color: 'var(--blue)' }}>{p.ovr}</b>
                <span>OVR</span>
              </div>
              <div>
                <b className="num">{pot}</b>
                <span>POT</span>
              </div>
            </div>
          </div>
          {(roleText || p.injuryGames > 0 || p.listed || p.tags.length > 0 || p.isCaptain || p.honours.rounds > 0 || p.honours.awards.length > 0) && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
              {p.isCaptain && <Pill tone="warn">{t('cap.title')}</Pill>}
              {roleText && <Pill tone="info">{roleText}</Pill>}
              {p.honours.rounds > 0 && <Pill tone="good">{t('hn.picks', { n: p.honours.rounds })}</Pill>}
              {p.honours.awards.slice(0, 3).map((a) => (
                <Pill key={`${a.season}${a.kind}`} tone="good">
                  {t(`hn.award.${a.kind}` as Key)} · {t('hn.season', { n: a.season })}
                </Pill>
              ))}
              {p.injuryGames > 0 && <Pill tone="bad">{t('ro.injured', { n: p.injuryGames })}</Pill>}
              {p.listed && <Pill tone="warn">{t('ro.listed')}</Pill>}
              {p.tags.map((tag) => (
                <Pill key={tag.key} tone={tag.tone}>
                  {t(`tag.${tag.key}` as Key)}
                </Pill>
              ))}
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

        {/* How he is right now. */}
        <div className="pl-tiles full">
          {p.condition && (
            <div className="tile">
              <div className="k">{t('ro.fitness')}</div>
              <div className="v">{p.condition.fitness} %</div>
              <FitnessBar v={p.condition.fitness} />
            </div>
          )}
          <div className="tile">
            <div className="k">{t('pl.form')}</div>
            <div className={`v form-${p.form ?? 'none'}`}>{p.form === 'up' ? '▲' : p.form === 'down' ? '▼' : p.form === 'flat' ? '▬' : '–'}</div>
            <div className="small muted">{p.form ? t(`ro.form.${p.form}` as Key) : t('pl.formNone')}</div>
          </div>
          {p.morale !== null && (
            <div className="tile">
              <div className="k">{t('mor.title')}</div>
              <div className="v" style={{ color: p.morale >= 65 ? 'var(--green)' : p.morale <= 35 ? '#d97706' : undefined }}>{p.morale}</div>
              <div className="small muted">{t(p.morale >= 65 ? 'mor.high' : p.morale <= 35 ? 'mor.low' : 'mor.mid')}</div>
            </div>
          )}
          {p.condition && (
            <div className="tile">
              <div className="k">{t('pl.riskShort')}</div>
              <div className="v" style={{ color: p.condition.injuryRisk >= 0.04 ? '#dc2626' : undefined }}>{num(p.condition.injuryRisk * 100, 1)} %</div>
              <div className="small muted">{t('pl.nextGame')}</div>
            </div>
          )}
        </div>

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

        {/* What he is good at. */}
        <Card title={t('pl.attributes')}>
          {(['sht', 'ins', 'ply', 'def', 'reb', 'sta'] as const).map((k) => (
            <div key={k} className="attr">
              <span className="l">{t(`pl.sk.${k}` as Key)}</span>
              <div className="bar">
                <div style={{ width: `${p.skills[k]}%`, background: barColor(p.skills[k]) }} />
              </div>
              <span className="v">{p.skills[k]}</span>
            </div>
          ))}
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
    </>
  );
}
