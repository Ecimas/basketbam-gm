import { useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Loading, Pill, TopBar } from '../ui/components';
import { PlayerReportView } from '../ui/PlayerReport';
import type { ContractNote, ContractPlayerDto, ContractVerdict } from '../game/dto';
import { FlagName } from '../ui/Flag';

const VERDICT_TONE: Record<ContractVerdict, 'good' | 'warn' | 'bad'> = { extend: 'good', sell: 'warn', letGo: 'bad' };
const VERDICT_ICON: Record<ContractVerdict, string> = { extend: '✍️', sell: '💰', letGo: '👋' };
const ROLE_TONE: Record<ContractPlayerDto['role'], 'good' | 'info' | 'neutral'> = { star: 'good', starter: 'good', rotation: 'info', bench: 'neutral', out: 'neutral' };

/** Lithuanian has three plural forms: 1 / 2-9 / 10-20 and round tens. */
export function pluralKey(n: number, one: Key, few: Key, many: Key): Key {
  const d = n % 10;
  const t = n % 100;
  if (d === 1 && t !== 11) return one;
  if (d >= 2 && (t < 10 || t >= 20)) return few;
  return many;
}

/** Team > Contracts: every contract that ends after the season, with the coach's and the scout's report and advice. */
export function ContractsPage() {
  const { t } = useI18n();
  const { close } = useApp();
  const r = useData((a) => a.contracts());
  const [openId, setOpenId] = useState<string | null>(null);
  if (!r) return <><TopBar title={t('ct.title')} onBack={close} /><Loading /></>;
  const n = r.ending.length;
  const counts = { extend: 0, sell: 0, letGo: 0 } as Record<ContractVerdict, number>;
  for (const x of r.ending) counts[x.advice]++;
  // Open the first player who still waits for a decision.
  const shownId = openId ?? r.ending.find((x) => !x.player.listed && !x.lettingGo)?.player.id ?? null;
  return (
    <>
      <TopBar title={t('ct.title')} onBack={close} />
      <main className="content">
        <Card>
          {n === 0 ? (
            <div className="muted">{t('ct.none')}</div>
          ) : (
            <>
              <div style={{ fontWeight: 700, fontSize: 18 }}>{t(pluralKey(n, 'ct.headOne', 'ct.headFew', 'ct.headMany'), { n })}</div>
              <div className="small muted" style={{ marginTop: 4 }}>{t('ct.headSub')}</div>
              <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
                {(['extend', 'sell', 'letGo'] as const).filter((v) => counts[v] > 0).map((v) => (
                  <Pill key={v} tone={VERDICT_TONE[v]}>
                    {VERDICT_ICON[v]} {t(`ct.v.${v}`)} · {counts[v]}
                  </Pill>
                ))}
              </div>
            </>
          )}
        </Card>
        {r.ending.map((x) => (
          <ContractCard key={x.player.id} x={x} open={shownId === x.player.id} onToggle={() => setOpenId(shownId === x.player.id ? '' : x.player.id)} coachName={r.coachName} scoutName={r.scoutName} />
        ))}
        {r.nextYear.length > 0 && (
          <Card title={t('ct.nextYear')} tight>
            {r.nextYear.map((p) => (
              <NextYearRow key={p.id} id={p.id} name={p.name} sub={`${p.position} · ${t('pl.age', { n: p.age })}`} ovr={p.ovr} />
            ))}
          </Card>
        )}
      </main>
    </>
  );
}

function NextYearRow({ id, name, sub, ovr }: { id: string; name: string; sub: string; ovr: number }) {
  const { open } = useApp();
  return (
    <button className="row" onClick={() => open({ kind: 'player', id })}>
      <div className="grow">
        <div className="name"><FlagName id={id} name={name} /></div>
        <div className="small muted">{sub}</div>
      </div>
      <span className="num" style={{ fontWeight: 700, fontSize: 20 }}>{ovr}</span>
      <span className="chev">›</span>
    </button>
  );
}

function Notes({ notes, prefix }: { notes: ContractNote[]; prefix: 'c' | 's' }) {
  const { t } = useI18n();
  return (
    <div className="report">
      <ul>
        {notes.map((n) => (
          <li key={n.key} className={n.tone}>
            {t(`ct.${prefix}.${n.key}` as Key, n.params)}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ContractCard({ x, open: isOpen, onToggle, coachName, scoutName }: { x: ContractPlayerDto; open: boolean; onToggle: () => void; coachName: string | null; scoutName: string | null }) {
  const { t, num, money } = useI18n();
  const { api, act, open, toast } = useApp();
  const p = x.player;
  const decided = p.listed ? 'listed' : x.lettingGo ? 'letGo' : null;
  const chance = x.ext ? (x.ext.chance >= 0.65 ? 'high' : x.ext.chance >= 0.35 ? 'mid' : 'low') : null;

  const sell = () =>
    act(async () => {
      if (x.lettingGo) await api.setLetGo(p.id, false);
      const res = await api.toggleListed(p.id);
      if (!res.ok) toast(t(`reason.${res.reason}` as Key));
      else if (!p.listed) toast(t('ct.listedToast', { player: p.name }));
    });
  const letGo = (on: boolean) =>
    act(async () => {
      if (on && p.listed) await api.toggleListed(p.id);
      const res = await api.setLetGo(p.id, on);
      if (!res.ok) toast(t(`reason.${res.reason}` as Key));
      else if (on) toast(t('ct.letGoToast', { player: p.name }));
    });

  const actionBtn = (v: ContractVerdict) => {
    const cls = `btn${x.advice === v ? ' primary' : ''}`;
    const label = `${VERDICT_ICON[v]} ${t(`ct.v.${v}`)}`;
    if (v === 'extend')
      return (
        <button key={v} className={cls} style={{ flex: 1 }} disabled={!x.ext} onClick={() => open({ kind: 'extend', playerId: p.id, salary: x.ext?.salaryDemand, years: x.ext?.preferredYears })}>
          {label}
        </button>
      );
    if (v === 'sell')
      return (
        <button key={v} className={cls} style={{ flex: 1 }} disabled={x.onLoan || p.listed} onClick={sell}>
          {label}
        </button>
      );
    return (
      <button key={v} className={cls} style={{ flex: 1 }} disabled={x.lettingGo} onClick={() => letGo(true)}>
        {label}
      </button>
    );
  };

  return (
    <section className="card tight ct-card">
      <button className="row" onClick={onToggle} aria-expanded={isOpen}>
        <div className="ovr">
          <b>{p.ovr}</b>
          <span>{p.position}</span>
        </div>
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="name"><FlagName id={p.id} name={p.name} /></div>
          <div className="small muted">
            {t('pl.age', { n: p.age })} · <Pill tone={ROLE_TONE[x.role]}>{t(`ct.role.${x.role}`)}</Pill>
          </div>
        </div>
        {decided ? (
          <Pill tone="neutral">{decided === 'listed' ? `💰 ${t('ct.listed')}` : `👋 ${t('ct.lettingGo')}`}</Pill>
        ) : (
          <Pill tone={VERDICT_TONE[x.advice]}>
            {VERDICT_ICON[x.advice]} {t(`ct.v.${x.advice}`)}
          </Pill>
        )}
        <span className="chev" style={{ transform: isOpen ? 'rotate(90deg)' : undefined }}>›</span>
      </button>

      {isOpen && (
        <div className="ct-body">
          <div className={`ct-advice ${VERDICT_TONE[x.advice]}`}>
            <span aria-hidden="true">{VERDICT_ICON[x.advice]}</span>
            <b>{t('ct.advice', { v: t(`ct.v.${x.advice}`) })}</b>
          </div>

          <h3>{t('ct.played')}</h3>
          {x.stats.gp > 0 ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <span style={{ fontWeight: 600 }}>
                  {t('ct.mpg', { n: num(x.stats.min, 0) })}
                  {x.form && <span className={`form-${x.form}`} style={{ marginLeft: 6 }}>{x.form === 'up' ? '▲' : x.form === 'down' ? '▼' : '▬'}</span>}
                </span>
                <span className="small muted">{t('ct.games', { gp: x.stats.gp, n: x.teamGames })}</span>
              </div>
              <div className="bar" style={{ margin: '6px 0 10px' }}>
                <div style={{ width: `${Math.min(100, (x.stats.min / 40) * 100)}%`, background: 'var(--blue)' }} />
              </div>
              <div className="stats4">
                <div><div className="v">{num(x.stats.pts, 1)}</div><div className="k">{t('st.pts')}</div></div>
                <div><div className="v">{num(x.stats.reb, 1)}</div><div className="k">{t('st.reb')}</div></div>
                <div><div className="v">{num(x.stats.ast, 1)}</div><div className="k">{t('st.ast')}</div></div>
                <div><div className="v">{num(x.stats.eff, 1)}</div><div className="k">{t('st.eff')}</div></div>
              </div>
            </>
          ) : (
            <div className="small muted">{t('ct.noGames')}</div>
          )}

          <div className="ct-head">
            <h3>🧑‍🏫 {t('ct.coach')}</h3>
            <Pill tone={VERDICT_TONE[x.coach.verdict]}>{t(`ct.v.${x.coach.verdict}`)}</Pill>
          </div>
          {coachName && <div className="small muted">{t('ct.coachBy', { name: coachName })}</div>}
          <Notes notes={x.coach.notes} prefix="c" />

          <div className="ct-head">
            <h3>🔎 {t('ct.scout')}</h3>
            <Pill tone={VERDICT_TONE[x.scout.verdict]}>{t(`ct.v.${x.scout.verdict}`)}</Pill>
          </div>
          {scoutName && <div className="small muted">{t('ct.scoutBy', { name: scoutName })}</div>}
          <PlayerReportView p={{ report: x.report, potLo: p.potLo, potHi: p.potHi, age: p.age }} />
          <Notes notes={x.scout.notes.filter((n) => n.key !== 'leavesFree')} prefix="s" />

          <h3>💶 {t('ct.money')}</h3>
          <div className="ct-money">
            <div>
              <div className="small muted">{t('ct.sale')}</div>
              <div style={{ fontSize: 16, fontWeight: 700 }}>
                {t('ct.saleRange', { lo: money(x.sale.lo), hi: money(x.sale.hi) })}
              </div>
              <div className="small muted">{t('ct.buyers', { n: x.sale.buyers })}</div>
            </div>
            {x.ext && chance && (
              <div>
                <div className="small muted">{t('ct.chance')}</div>
                <div style={{ fontWeight: 700, fontSize: 16 }} className={chance === 'high' ? 'good' : chance === 'low' ? 'bad' : ''}>
                  {t(`ct.chance.${chance}`)}
                </div>
                <div className="chance" aria-label={`${Math.round(x.ext.chance * 100)} %`}>
                  <i style={{ width: `${Math.round(x.ext.chance * 100)}%` }} />
                </div>
              </div>
            )}
          </div>
          {x.ext && (
            <div className="small" style={{ marginTop: 6 }}>
              {t('ct.extTerms', { salary: money(x.ext.salaryDemand), years: x.ext.preferredYears })} <span className="muted">({t('ct.extNow', { salary: money(p.salary) })})</span>
            </div>
          )}
          <div className="small muted" style={{ marginTop: 6 }}>{x.onLoan ? t('ct.loanNote') : t('ct.free')}</div>

          {decided ? (
            <div className="ct-decided">
              <span>{decided === 'listed' ? `💰 ${t('ct.listed')}` : `👋 ${t('ct.lettingGo')}`}</span>
              <button className="btn" onClick={() => (decided === 'listed' ? sell() : letGo(false))}>
                {decided === 'listed' ? t('ct.unlist') : t('ct.undo')}
              </button>
            </div>
          ) : null}
          <div className="ct-actions">{(['extend', 'sell', 'letGo'] as const).map(actionBtn)}</div>
          <button className="linkbtn" style={{ padding: '8px 0 0' }} onClick={() => open({ kind: 'player', id: p.id })}>
            {t('ct.page')} ›
          </button>
        </div>
      )}
    </section>
  );
}
