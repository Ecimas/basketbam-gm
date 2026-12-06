import { useEffect, useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Loading, Pill, Sheet, Stepper, moneyStep } from '../ui/components';
import type { ActionResult, StaffLoanOutDto } from '../game/dto';

function useRun() {
  const { t } = useI18n();
  const { act, toast } = useApp();
  return (fn: () => Promise<ActionResult>, ok?: string) =>
    act(async () => {
      const r = await fn();
      if (!r.ok) toast(t(`reason.${r.reason}` as Key));
      else if (ok) toast(ok);
      return r;
    });
}

/** Sell one of my staff: asking fee, and bids from other clubs to accept or turn down. */
export function StaffDealSheet({ staffId }: { staffId: string }) {
  const { t, money } = useI18n();
  const { api, close } = useApp();
  const run = useRun();
  const d = useData((a) => a.staffDeal(staffId), [staffId]);
  const [fee, setFee] = useState(0);
  useEffect(() => {
    if (d) setFee(d.listedFee ?? d.value);
  }, [d?.id, d?.listedFee, d?.value]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Sheet onClose={close} label={t('sm.title')}>
      {!d ? (
        <Loading />
      ) : (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div className="small muted">{d.trainee ? t('sa.traineeOf', { role: t(`role.${d.role}` as Key) }) : t(`role.${d.role}` as Key)}</div>
              <div className="num" style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.1 }}>{d.name}</div>
              <div className="small muted">{t('sm.line', { age: d.age, skill: d.skill })}</div>
            </div>
            <button className="linkbtn" onClick={close}>{t('close')}</button>
          </div>
          {d.bids.length > 0 && (
            <div className="panel">
              <div style={{ fontWeight: 600 }}>{t('sm.bids')}</div>
              {d.bids.map((b) => (
                <div key={b.id} style={{ marginTop: 8 }}>
                  <div>{t(b.loan ? 'sl.bidLine' : 'sm.bidLine', { team: b.team, fee: money(b.fee) })}</div>
                  <div className="small muted">{t('sm.bidLeft', { n: b.expiresInDays })}</div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                    <button className="btn primary" style={{ flex: 1 }} onClick={() => run(() => api.respondStaffBid(b.id, true), t(b.loan ? 'sl.lent' : 'sm.sold', { name: d.name })).then((r) => r?.ok && close())}>
                      {t(b.loan ? 'sl.accept' : 'sm.accept')}
                    </button>
                    <button className="btn" style={{ flex: 1 }} onClick={() => run(() => api.respondStaffBid(b.id, false))}>
                      {t('sm.decline')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {d.onLoanFrom ? (
            <p className="small">{t('sl.borrowedFrom', { team: d.onLoanFrom })}</p>
          ) : (
          <>
          <div className="panel">
            <div className="kv">
              <span>{t('sm.value')}</span>
              <b>{money(d.value)}</b>
            </div>
            <div className="small muted">{t('sm.valueHint')}</div>
            {d.listedFee !== null && (
              <div style={{ marginTop: 6 }}>
                <Pill tone="info">{t('sm.listedNow', { fee: money(d.listedFee) })}</Pill>
              </div>
            )}
          </div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600 }}>{t('sm.ask')}</div>
            <Stepper value={fee} onChange={setFee} step={moneyStep(fee) / 5} min={5_000} unit="€" label={t('sm.ask')} />
            <div className="small muted" style={{ marginTop: 4 }}>
              {fee <= d.value ? t('sm.chanceHigh') : fee <= d.value * 1.3 ? t('sm.chanceMid') : fee <= d.value * 1.6 ? t('sm.chanceLow') : t('sm.chanceNone')}
            </div>
          </div>
          <button className="btn primary big" onClick={() => run(() => api.setStaffListed(d.id, fee), t('sm.listed'))}>
            {d.listedFee !== null ? t('sm.update') : t('sm.list')}
          </button>
          {d.listedFee !== null && (
            <button className="btn" onClick={() => run(() => api.setStaffListed(d.id, 0), t('sm.unlisted'))}>
              {t('sm.unlist')}
            </button>
          )}
          <div className="panel">
            <div style={{ fontWeight: 600 }}>{t('sl.title')}</div>
            <div className="small muted" style={{ marginTop: 4 }}>{t(d.trainee ? 'sl.hintTrainee' : 'sl.hint', { fee: money(d.loanFee) })}</div>
            <button
              className={`btn ${d.loanListed ? '' : 'primary'}`}
              style={{ width: '100%', marginTop: 8 }}
              onClick={() => run(() => api.setStaffLoanListed(d.id, !d.loanListed), t(d.loanListed ? 'sl.unlisted' : 'sl.listed'))}
            >
              {t(d.loanListed ? 'sl.unlist' : 'sl.list')}
            </button>
          </div>
          </>
          )}
        </>
      )}
    </Sheet>
  );
}

/** Team > Staff: entry to the staff market (staff other people sell). */
export function StaffExchangeCard() {
  const { t } = useI18n();
  const { open } = useApp();
  const rows = useData((a) => a.staffExchange());
  const out = useData((a) => a.staffLoansOut());
  return (
    <>
    {out && out.length > 0 && <StaffLoansOutCard out={out} />}
    <Card title={t('sm.exTitle')} tight>
      <div className="small muted" style={{ marginBottom: 8 }}>{t('sm.exHint')}</div>
      <button className="btn" style={{ width: '100%' }} onClick={() => open({ kind: 'staffExchange' })}>
        {t('sm.exOpen', { n: rows?.length ?? 0 })}
      </button>
    </Card>
    </>
  );
}

export function StaffExchangeSheet() {
  const { t, money } = useI18n();
  const { api, close } = useApp();
  const run = useRun();
  const rows = useData((a) => a.staffExchange());
  return (
    <Sheet onClose={close} label={t('sm.exTitle')}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div className="num" style={{ fontSize: 22, fontWeight: 700 }}>{t('sm.exTitle')}</div>
        <button className="linkbtn" onClick={close}>{t('close')}</button>
      </div>
      {!rows ? (
        <Loading />
      ) : rows.length === 0 ? (
        <p className="small muted">{t('sm.exNone')}</p>
      ) : (
        rows.map((r) => (
          <div key={r.id} className="row" style={{ cursor: 'default', alignItems: 'flex-start' }}>
            <div className="ovr">
              <b>{r.skill}</b>
              <span>{t('tr.skill')}</span>
            </div>
            <div className="grow">
              <div className="small muted">{r.trainee ? t('sa.traineeOf', { role: t(`role.${r.role}` as Key) }) : t(`role.${r.role}` as Key)}</div>
              <div className="name">{r.name}</div>
              <div className="small muted">{t('sm.exLine', { age: r.age, team: r.team, salary: money(r.salary), years: r.contractYears })}</div>
              <div className="small">
                {r.fee === null ? t('sl.exLoanOnly') : r.trainee ? t('sm.exToAcademy') : r.holderSkill === null ? t('sm.exEmpty') : t('sm.exVs', { holder: r.holderSkill })}
                {r.replaceCost > 0 && <> {t('sa.promoteCost', { cost: money(r.replaceCost) })}</>}
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {r.fee !== null && (
                <button className="btn primary" onClick={() => run(() => api.buyStaff(r.id), t('sm.bought', { name: r.name })).then((x) => x?.ok && close())}>
                  {t('sm.buy', { fee: money(r.fee!) })}
                </button>
              )}
              {r.loanFee !== null && (
                <button className="btn" onClick={() => run(() => api.borrowStaff(r.id), t('sl.borrowed', { name: r.name })).then((x) => x?.ok && close())}>
                  {t('sl.borrow', { fee: money(r.loanFee!) })}
                </button>
              )}
            </div>
          </div>
        ))
      )}
    </Sheet>
  );
}

/** My staff working at other clubs on loan: what they learned, and recall. */
function StaffLoansOutCard({ out }: { out: StaffLoanOutDto[] }) {
  const { t, money } = useI18n();
  const { api } = useApp();
  const run = useRun();
  return (
    <Card title={t('sl.outTitle')} tight>
      {out.map((l) => (
        <div key={l.id} className="row" style={{ cursor: 'default' }}>
          <div className="ovr">
            <b>{l.skill}</b>
            <span>{t('tr.skill')}</span>
          </div>
          <div className="grow">
            <div className="small muted">{t(`role.${l.role}` as Key)}</div>
            <div className="name">{l.name}</div>
            <div className="small muted">{t('sl.outLine', { team: l.team, days: l.days })}</div>
            <div className="small">
              {l.skill > l.skillStart ? <span className="good">{t('sl.learned', { from: l.skillStart, to: l.skill })}</span> : t('sl.notYet')}
            </div>
          </div>
          {l.canRecall ? (
            <button className="btn" onClick={() => run(() => api.recallStaff(l.id), t('sl.recalled'))}>
              {t('sl.recall', { cost: money(l.recallCost) })}
            </button>
          ) : (
            <span className="small muted">{t('sl.recallIn', { n: l.recallInDays })}</span>
          )}
        </div>
      ))}
      <div className="small muted">{t('sl.outHint')}</div>
    </Card>
  );
}
