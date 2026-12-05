import { useEffect, useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { useApp } from '../ui/app-context';
import { BudgetBar, Sheet, Stepper, moneyStep } from '../ui/components';
import type { OfferQuoteDto } from '../game/dto';

export function OfferSheet({ playerId }: { playerId: string }) {
  const { t, money } = useI18n();
  const { api, act, close, toast } = useApp();
  const [q, setQ] = useState<OfferQuoteDto | null>(null);
  const [fee, setFee] = useState(0);
  const [salary, setSalary] = useState(0);
  const [years, setYears] = useState(2);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.offerQuote(playerId).then((d) => {
      if (!d) return;
      setQ(d);
      setFee(d.askingFee ?? 0);
      setSalary(d.salaryDemand);
      setYears(d.preferredYears);
    });
  }, [api, playerId]);

  if (!q) return <Sheet onClose={close} label={t('of.title')}><div className="muted">{t('loading')}</div></Sheet>;
  const p = q.player;
  const isFree = q.askingFee === 0;
  const payrollAfter = q.payroll + salary;
  const over = payrollAfter - q.wageBudget;
  const cashAfter = q.cash - fee;
  const blocked = q.askingFee === null || q.rosterFull;

  const submit = () =>
    act(async () => {
      const r = await api.submitOffer(playerId, isFree ? 0 : fee, salary, years);
      if (r.ok) {
        toast(t('of.submitted'));
        close();
      } else setError(t(`reason.${r.reason}` as Key));
    });

  return (
    <Sheet onClose={close} label={`${t('of.title')}: ${p.name}`}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div className="small muted">{t('of.title')}</div>
          <div className="num" style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.1 }}>
            {p.name}
          </div>
          <div className="small muted">
            {p.position} · {t('pl.age', { n: p.age })} · OVR {p.ovr} · POT {p.potLo === p.potHi ? p.potLo : `${p.potLo}–${p.potHi}`}
          </div>
        </div>
        <button className="linkbtn" onClick={close}>
          {t('close')}
        </button>
      </div>

      <div className="panel">
        <div className="kv" style={{ borderTop: 0, padding: '4px 0' }}>
          <span>{t('of.autoValue')}</span>
          <strong className="num" style={{ fontSize: 20 }}>{money(q.marketValue)}</strong>
        </div>
        {!isFree && (
          <div className="kv" style={{ padding: '6px 0' }}>
            <span>{t('of.asking')}</span>
            <strong className="num" style={{ fontSize: 20 }}>{q.askingFee === null ? '—' : money(q.askingFee)}</strong>
          </div>
        )}
      </div>

      {q.askingFee === null && <div className="bad small">{t('of.notForSale')}</div>}
      {q.rosterFull && <div className="bad small">{t('of.rosterFull')}</div>}

      {!isFree && (
        <div>
          <div style={{ fontSize: 13, fontWeight: 600 }}>{t('of.fee')}</div>
          <Stepper value={fee} onChange={setFee} step={moneyStep(fee)} unit="€" label={t('of.fee')} />
          <div className="small muted" style={{ marginTop: 4 }}>
            {t('of.feeHint')}
          </div>
        </div>
      )}

      <div>
        <div style={{ fontSize: 13, fontWeight: 600 }}>{t('of.salary')}</div>
        <Stepper value={salary} onChange={setSalary} step={moneyStep(salary) / 5} min={30_000} unit={t('of.perSeason')} label={t('of.salary')} />
        <div className="small muted" style={{ marginTop: 4 }}>
          {t('of.demandHint', { salary: money(q.salaryDemand), years: q.preferredYears })}
        </div>
      </div>

      <div>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{t('of.years')}</div>
        <div className="seg">
          {[1, 2, 3, 4].map((y) => (
            <button key={y} aria-pressed={years === y} onClick={() => setYears(y)}>
              {y}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
          <span>{t('of.budget')}</span>
          <strong>
            {money(payrollAfter)} / {money(q.wageBudget)}
          </strong>
        </div>
        <BudgetBar used={payrollAfter} budget={q.wageBudget} />
        <div className={`small ${over > 0 ? 'bad' : 'muted'}`} style={{ marginTop: 4 }}>
          {over > 0 ? t('of.budgetOver', { over: money(over) }) : t('of.budgetFits', { room: money(-over) })}
        </div>
        {!isFree && <div className={`small ${cashAfter < 0 ? 'bad' : 'muted'}`}>{t('of.cash', { cash: money(cashAfter) })}</div>}
      </div>

      {error && <div className="bad small">{error}</div>}
      <button className="btn primary big" disabled={blocked || over > 0 || cashAfter < 0} onClick={submit}>
        {t('of.submit')}
      </button>
      <div className="small muted" style={{ textAlign: 'center' }}>
        {t('of.footer')}
      </div>
    </Sheet>
  );
}
