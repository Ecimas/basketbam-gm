import { useEffect, useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { PlayerReportView } from '../ui/PlayerReport';
import { Sheet, Stepper, moneyStep } from '../ui/components';
import type { ExtensionDto } from '../game/dto';
import { FlagName } from '../ui/Flag';

export function ExtendSheet({ playerId, salary: wantSalary, years: wantYears }: { playerId: string; salary?: number; years?: number }) {
  const { t, money, num } = useI18n();
  const { api, act, close, toast, open } = useApp();
  const pc = useData((a) => a.player(playerId), [playerId]);
  const [q, setQ] = useState<ExtensionDto | null>(null);
  const [salary, setSalary] = useState(0);
  const [years, setYears] = useState(2);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.extension(playerId).then((d) => {
      if (!d) return;
      setQ(d);
      setSalary(wantSalary ?? d.salaryDemand);
      setYears(wantYears ?? d.preferredYears);
    });
  }, [api, playerId, wantSalary, wantYears]);

  if (!q) return <Sheet onClose={close} label={t('ex.title')}><div className="muted">{t('loading')}</div></Sheet>;
  const rise = salary - q.currentSalary;
  const over = rise > 0 && rise > q.wageRoom;

  return (
    <Sheet onClose={close} label={t('ex.title')}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div className="small muted">{t('ex.title')}</div>
          <div className="num" style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.1 }}>
            <FlagName id={playerId} name={q.name} />
          </div>
          <div className="small muted">{t('ex.current', { salary: money(q.currentSalary), years: q.yearsLeft })}</div>
        </div>
        <button className="linkbtn" onClick={close}>
          {t('close')}
        </button>
      </div>
      {pc && (
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="ex-sum">
            <div className="ovr">
              <b>{pc.ovr}</b>
              <span>POT {pc.potLo === pc.potHi ? pc.potLo : `${pc.potLo}–${pc.potHi}`}</span>
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700 }}>
                {pc.position} · {t(`ro.posName.${pc.position}` as Key)} · {t('pl.age', { n: pc.age })}
                {pc.form && <span className={`form-${pc.form}`} style={{ marginLeft: 6 }}>{pc.form === 'up' ? '▲' : pc.form === 'down' ? '▼' : '▬'}</span>}
              </div>
              {pc.stats.gp > 0 ? (
                <div className="stats" style={{ marginTop: 4 }}>
                  <div><b>{num(pc.stats.min, 1)}</b><span>{t('st.min')}</span></div>
                  <div><b>{num(pc.stats.pts, 1)}</b><span>{t('st.pts')}</span></div>
                  <div><b>{num(pc.stats.reb, 1)}</b><span>{t('st.reb')}</span></div>
                  <div><b>{num(pc.stats.eff, 1)}</b><span>{t('st.eff')}</span></div>
                </div>
              ) : (
                <div className="small muted">{t('pl.noGames')}</div>
              )}
            </div>
          </div>
          <PlayerReportView p={pc} />
          <button className="linkbtn" style={{ alignSelf: 'flex-start', padding: 0 }} onClick={() => { close(); setTimeout(() => open({ kind: 'player', id: playerId }), 50); }}>
            {t('ex.fullPage')} ›
          </button>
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
