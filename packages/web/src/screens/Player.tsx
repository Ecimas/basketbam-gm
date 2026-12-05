import { useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Loading, Pill, TopBar } from '../ui/components';
import { AdviceBox, Delta, FitnessBar } from './Training';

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
  const sub = p.team ? `${p.position} · ${p.team.name}` : `${p.position} · ${t('pl.freeAgent')}`;
  const pot = p.potLo === p.potHi ? `${p.potLo}` : `${p.potLo}–${p.potHi}`;

  const release = () =>
    act(async () => {
      const r = await api.releasePlayer(p.id);
      if (r.ok) {
        toast(t('pl.released', { player: p.name }));
        close();
      } else toast(t(`reason.${r.reason}` as Key));
    });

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
        ) : (
          <button className="btn primary" style={{ gridColumn: 'span 2' }} onClick={() => open({ kind: 'starter', playerId: p.id })}>
            {t('pl.toStarters')}
          </button>
        )}
        {p.status !== 'academy' && !p.borrowed && (
          <button className="btn" onClick={() => open({ kind: 'extend', playerId: p.id })}>
            {t('pl.extend')}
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
      {p.status === 'roster' && !p.borrowed && (
        <Card tight>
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
      )}
    </>
  ) : p.loanedOut || p.status === 'retired' ? null : (
    <button className="btn primary big full" disabled={p.pendingOfferId !== null || p.loan !== null} onClick={() => open({ kind: 'offer', playerId: p.id })}>
      {p.loan ? t('pl.onLoanNoOffer') : p.pendingOfferId ? t('pl.offerPending') : t('pl.offer')}
    </button>
  );

  return (
    <>
      <TopBar title={p.name} sub={sub} onBack={close} />
      <main className="content">
        <section className="card">
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <div className="avatar" style={{ width: 60, height: 60, fontSize: 24 }} aria-hidden="true">
              {p.initials}
            </div>
            <div style={{ flex: 1 }}>
              <div className="small muted">
                {p.position} · {t('pl.age', { n: p.age })} · {t('pl.height', { n: p.heightCm })} · {t('pl.wingspan', { n: p.wingspanCm })}
              </div>
              <div style={{ display: 'flex', gap: 18, marginTop: 4 }}>
                <div>
                  <div className="small muted">OVR</div>
                  <div className="num" style={{ fontSize: 34, fontWeight: 700, lineHeight: 1, color: 'var(--blue)' }}>
                    {p.ovr}
                  </div>
                </div>
                <div>
                  <div className="small muted">{t('pl.potScout')}</div>
                  <div className="num" style={{ fontSize: 34, fontWeight: 700, lineHeight: 1 }}>
                    {pot}
                  </div>
                </div>
              </div>
            </div>
          </div>
          {p.tags.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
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
          {p.listed && (
            <div className="panel small" style={{ marginTop: 12 }}>
              {t('pl.listedNote')}
            </div>
          )}
        </section>

        {actions}

        {p.condition && (
          <Card title={t('tr.condition')} action={<button className="linkbtn" onClick={() => open({ kind: 'playerTraining', playerId: p.id })}>{t('tr.setTraining')}</button>}>
            <div className="kv" style={{ borderTop: 0 }}>
              <span>{t('tr.fitness')}</span>
              <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><strong>{p.condition.fitness} %</strong><FitnessBar v={p.condition.fitness} /></span>
            </div>
            <div className="kv">
              <span>{t('tr.risk')}</span>
              <strong style={{ color: p.condition.injuryRisk >= 0.04 ? '#dc2626' : undefined }}>{(p.condition.injuryRisk * 100).toFixed(1)} %</strong>
            </div>
            <div className="kv">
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

        {p.status !== 'retired' && (
          <Card title={t('sc.title')}>
            <div className="small muted">{p.scouting.scout ? t('sc.by', { name: p.scouting.scout, skill: p.scouting.skill }) : t('sc.none')}</div>
            <div className="kv">
              <span>{t('sc.pot')}</span>
              <strong>POT {pot} · {p.scouting.potRange > 0 ? t('sc.potPm', { n: p.scouting.potRange }) : t('sc.potExact')}</strong>
            </div>
            <div style={{ fontSize: 13, fontWeight: 600, marginTop: 8 }}>{t('sc.traits')}</div>
            {p.scouting.traits.length === 0 ? (
              <div className="small muted">{t('sc.needSkill', { n: p.scouting.needSkill })}</div>
            ) : (
              p.scouting.traits.map((x) => {
                const good = x.key === 'injuryProne' ? x.level === 'low' : x.level === 'high';
                const bad = x.key === 'injuryProne' ? x.level === 'high' : x.level === 'low';
                return (
                  <div key={x.key} className="kv">
                    <span>{t(`trait.${x.key}` as Key)}</span>
                    <Pill tone={good ? 'good' : bad ? 'bad' : 'info'}>{t(`lvl.${x.level}` as Key)}</Pill>
                  </div>
                );
              })
            )}
            <div className="small muted" style={{ marginTop: 6 }}>{t('sc.hint')}</div>
          </Card>
        )}

        <Card title={t('pl.season')} tight>
          {p.stats.gp === 0 ? (
            <p className="small muted" style={{ marginTop: 0 }}>{t('pl.noGames')}</p>
          ) : (
            <>
              <div className="stats4">
                {(
                  [
                    ['pts', p.stats.pts],
                    ['reb', p.stats.reb],
                    ['ast', p.stats.ast],
                    ['eff', p.stats.eff],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k}>
                    <div className="v">{num(v, 1)}</div>
                    <div className="k">{t(`st.${k}`)}</div>
                  </div>
                ))}
              </div>
              <div className="stats4" style={{ borderTop: '1px solid var(--line2)', paddingTop: 10 }}>
                <div>
                  <div className="v" style={{ fontSize: 18 }}>{p.stats.gp}</div>
                  <div className="k">{t('st.gp')}</div>
                </div>
                <div>
                  <div className="v" style={{ fontSize: 18 }}>{num(p.stats.min, 1)}</div>
                  <div className="k">{t('st.min')}</div>
                </div>
                <div>
                  <div className="v" style={{ fontSize: 18 }}>{num(p.stats.fgPct, 1)}%</div>
                  <div className="k">{t('st.fg')}</div>
                </div>
                <div>
                  <div className="v" style={{ fontSize: 18 }}>{num(p.stats.tpPct, 1)}%</div>
                  <div className="k">{t('st.tp')}</div>
                </div>
              </div>
            </>
          )}
        </Card>

        <Card title={t('pl.attributes')} action={<span className="small muted">{t('pl.groupAvg')}</span>} tight>
          {p.groups.map((g, gi) => (
            <details key={g.key} className="grp" open={gi === 0}>
              <summary>
                {t(`grp.${g.key}` as Key)}
                <span className="num" style={{ fontSize: 18, color: g.avg >= 60 ? 'var(--green)' : 'var(--muted)' }}>
                  {g.avg} <span style={{ color: 'var(--faint)', fontSize: 14 }}>▾</span>
                </span>
              </summary>
              <div>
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
            </details>
          ))}
        </Card>

        <Card title={t('pl.contract')} tight>
          <div className="kv">
            <span>{t('pl.contractLabel')}</span>
            <strong>{p.salary > 0 ? t('pl.contractVal', { salary: money(p.salary), years: p.yearsLeft }) : t('pl.noContract')}</strong>
          </div>
          <div className="kv">
            <span>{t('pl.value')}</span>
            <strong>{money(p.marketValue)}</strong>
          </div>
        </Card>

        {p.history.length > 0 && (
          <Card title={t('pl.history')}>
            <table className="tbl">
              <tbody>
                {p.history.map((h) => (
                  <tr key={h.season}>
                    <td className="num" style={{ fontSize: 16 }}>{h.season}</td>
                    <td>{h.teamName}</td>
                    <td className="n">OVR {h.ovr}</td>
                    <td className="n">{num(h.ppg, 1)} {t('st.pts')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </main>
    </>
  );
}
