import { useEffect, useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { useApp } from '../ui/app-context';
import { BudgetBar, Sheet, Stepper, moneyStep } from '../ui/components';
import type { OfferQuoteDto } from '../game/dto';
import { FlagName } from '../ui/Flag';

export function OfferSheet({ playerId, fee: suggested, salary: wantSalary, years: wantYears, loan: wantLoan }: { playerId: string; fee?: number; salary?: number; years?: number; loan?: boolean }) {
  const { t, money } = useI18n();
  const { api, act, close, toast } = useApp();
  const [q, setQ] = useState<OfferQuoteDto | null>(null);
  const [fee, setFee] = useState(0);
  const [salary, setSalary] = useState(0);
  const [years, setYears] = useState(2);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<'transfer' | 'loan'>(wantLoan ? 'loan' : 'transfer');

  useEffect(() => {
    api.offerQuote(playerId).then((d) => {
      if (!d) return;
      setQ(d);
      // A scout's report can suggest the fee; the club's asking price still is the floor for AI clubs.
      setFee(suggested !== undefined && (d.askingFee === null || suggested >= d.askingFee) ? suggested : d.askingFee ?? (d.humanOwned ? d.marketValue : 0));
      setSalary(wantSalary ?? d.salaryDemand);
      setYears(wantYears ?? d.preferredYears);
      if (wantLoan && (d.loanFee !== null || d.humanOwned)) {
        setKind('loan');
        setFee(suggested ?? d.loanFee ?? Math.max(10_000, Math.round((d.marketValue * 0.12) / 1000) * 1000));
      }
    });
  }, [api, playerId, suggested, wantSalary, wantYears, wantLoan]);

  if (!q) return <Sheet onClose={close} label={t('of.title')}><div className="muted">{t('loading')}</div></Sheet>;
  const p = q.player;
  const isFree = q.askingFee === 0 && !q.humanOwned;
  const academy = q.academy;
  const canLoan = !isFree && !academy && (q.loanFee !== null || q.humanOwned);
  const loan = kind === 'loan' && canLoan;
  const wage = loan ? p.salary : academy ? 0 : salary;
  const payrollAfter = q.payroll + wage;
  const over = payrollAfter - q.wageBudget;
  const cashAfter = q.cash - fee;
  const blocked = (q.askingFee === null && !q.humanOwned && !loan) || (q.rosterFull && !academy);
  const pickKind = (k: 'transfer' | 'loan') => {
    setKind(k);
    setError(null);
    if (k === 'loan') setFee(q.loanFee ?? Math.max(10_000, Math.round((q.marketValue * 0.12) / 1000) * 1000));
    else setFee(q.askingFee ?? q.marketValue);
  };

  const submit = () =>
    act(async () => {
      const r = await api.submitOffer(playerId, isFree ? 0 : fee, wage, loan ? 1 : years, loan ? 'loan' : 'transfer', loan ? q.loanMinutes ?? 0 : 0);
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
            <FlagName id={playerId} name={p.name} />
          </div>
          <div className="small muted">
            {p.position} · {t('pl.age', { n: p.age })} · OVR {p.ovr} · POT {p.potLo === p.potHi ? p.potLo : `${p.potLo}–${p.potHi}`}
          </div>
        </div>
        <button className="linkbtn" onClick={close}>
          {t('close')}
        </button>
      </div>

      {canLoan && (
        <div className="seg">
          <button aria-pressed={!loan} onClick={() => pickKind('transfer')}>
            {t('of.kindTransfer')}
          </button>
          <button aria-pressed={loan} onClick={() => pickKind('loan')}>
            {t('of.kindLoan')}
          </button>
        </div>
      )}

      <div className="panel">
        <div className="kv" style={{ borderTop: 0, padding: '4px 0' }}>
          <span>{t('of.autoValue')}</span>
          <strong className="num" style={{ fontSize: 20 }}>{money(q.marketValue)}</strong>
        </div>
        {!isFree && loan && q.loanFee !== null && (
          <div className="kv" style={{ padding: '6px 0' }}>
            <span>{t('of.loanAsk')}</span>
            <strong className="num" style={{ fontSize: 20 }}>{money(q.loanFee)}</strong>
          </div>
        )}
        {!isFree && !loan && !q.humanOwned && (
          <div className="kv" style={{ padding: '6px 0' }}>
            <span>{t('of.asking')}</span>
            <strong className="num" style={{ fontSize: 20 }}>{q.askingFee === null ? '—' : money(q.askingFee)}</strong>
          </div>
        )}
      </div>

      {q.humanOwned && <div className="panel small">{t('of.humanOwned')}</div>}
      {loan && q.loanMinutes ? <div className="panel small">{t('of.loanPromise', { n: q.loanMinutes })}</div> : null}
      {q.askingFee === null && !q.humanOwned && !loan && <div className="bad small">{t('of.notForSale')}</div>}
      {q.rosterFull && !academy && <div className="bad small">{t('of.rosterFull')}</div>}

      {!isFree && (
        <div>
          <div style={{ fontSize: 13, fontWeight: 600 }}>{loan ? t('of.loanFee') : t('of.fee')}</div>
          <Stepper value={fee} onChange={setFee} step={moneyStep(fee)} unit="€" label={loan ? t('of.loanFee') : t('of.fee')} />
          <div className="small muted" style={{ marginTop: 4 }}>
            {loan ? t('of.loanHint', { salary: money(p.salary) }) : t('of.feeHint')}
          </div>
        </div>
      )}

      {academy && <div className="panel small">{t('of.academyDeal')}</div>}

      {!loan && !academy && (
      <>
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
      </>
      )}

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
        {loan ? t('of.submitLoan') : t('of.submit')}
      </button>
      <div className="small muted" style={{ textAlign: 'center' }}>
        {q.humanOwned ? t('of.footerHuman') : t('of.footer')}
      </div>
    </Sheet>
  );
}
