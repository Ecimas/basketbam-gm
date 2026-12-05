import { useEffect, useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { useApp } from '../ui/app-context';
import { Sheet, Stepper, moneyStep } from '../ui/components';
import type { ExtensionDto } from '../game/dto';

export function ExtendSheet({ playerId }: { playerId: string }) {
  const { t, money } = useI18n();
  const { api, act, close, toast } = useApp();
  const [q, setQ] = useState<ExtensionDto | null>(null);
  const [salary, setSalary] = useState(0);
  const [years, setYears] = useState(2);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.extension(playerId).then((d) => {
      if (!d) return;
      setQ(d);
      setSalary(d.salaryDemand);
      setYears(d.preferredYears);
    });
  }, [api, playerId]);

  if (!q) return <Sheet onClose={close} label={t('ex.title')}><div className="muted">{t('loading')}</div></Sheet>;
  const rise = salary - q.currentSalary;
  const over = rise > 0 && rise > q.wageRoom;

  return (
    <Sheet onClose={close} label={t('ex.title')}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div className="small muted">{t('ex.title')}</div>
          <div className="num" style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.1 }}>
            {q.name}
          </div>
          <div className="small muted">{t('ex.current', { salary: money(q.currentSalary), years: q.yearsLeft })}</div>
        </div>
        <button className="linkbtn" onClick={close}>
          {t('close')}
        </button>
      </div>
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
      {over && <div className="bad small">{t('reason.wages')}</div>}
      {error && <div className="bad small">{error}</div>}
      <button
        className="btn primary big"
        disabled={over}
        onClick={() =>
          act(async () => {
            const r = await api.extend(playerId, salary, years);
            if (r.ok) {
              toast(t('ex.ok'));
              close();
            } else setError(t(`reason.${r.reason}` as Key));
          })
        }
      >
        {t('ex.submit')}
      </button>
    </Sheet>
  );
}
