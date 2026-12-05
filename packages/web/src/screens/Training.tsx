import { useI18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Loading, Sheet, TopBar } from '../ui/components';
import type { ActionResult, StaffDto } from '../game/dto';

const LOADS = ['light', 'normal', 'hard'] as const;
const FOCUSES = ['balanced', 'physical', 'shooting', 'playmaking', 'defense', 'rebounding'] as const;
const ROLES = ['headCoach', 'assistantOffense', 'assistantDefense', 'shootingCoach', 'bigMenCoach', 'fitnessCoach', 'medic', 'academyHead', 'youthCoach', 'scout'];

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

function SkillBar({ v }: { v: number }) {
  const color = v >= 70 ? 'var(--green)' : v >= 50 ? 'var(--blue)' : 'var(--faint)';
  return (
    <div className="bar" style={{ width: 60, flex: 'none' }}>
      <div style={{ width: `${v}%`, background: color }} />
    </div>
  );
}

export function TrainingScreen() {
  const { t, money } = useI18n();
  const { api, close, open } = useApp();
  const run = useRun();
  const tr = useData((a) => a.training());
  if (!tr) return <><TopBar title={t('tr.title')} onBack={close} /><Loading /></>;
  const byRole = new Map(tr.staff.map((s) => [s.role, s]));

  return (
    <>
      <TopBar title={t('tr.title')} sub={t('tr.chemistry', { n: tr.chemistry })} onBack={close} />
      <main className="content">
        <Card title={t('tr.load')}>
          <div className="seg">
            {LOADS.map((l) => (
              <button key={l} aria-pressed={tr.load === l} onClick={() => run(() => api.setTraining(l, tr.focus))}>
                {t(`tr.load.${l}` as Key)}
              </button>
            ))}
          </div>
          <div className="small muted" style={{ marginTop: 6 }}>{t(`tr.loadHint.${tr.load}` as Key)}</div>
        </Card>

        <Card title={t('tr.focus')}>
          <div className="chips" style={{ flexWrap: 'wrap' }}>
            {FOCUSES.map((f) => (
              <button key={f} className="chip" aria-pressed={tr.focus === f} onClick={() => run(() => api.setTraining(tr.load, f))}>
                {t(`tr.focus.${f}` as Key)}
              </button>
            ))}
          </div>
          <div className="small muted" style={{ marginTop: 6 }}>{t('tr.focusHint')}</div>
        </Card>

        <Card title={t('tr.facility')}>
          <div className="kv"><span>{t('club.level')}</span><strong>{tr.facilityLevel} / 10</strong></div>
          {tr.facilityUpgradeCost !== null ? (
            <button className="btn" style={{ width: '100%', marginTop: 6 }} onClick={() => run(() => api.upgradeFacility(), t('club.upgraded'))}>
              {t('tr.facilityUp', { cost: money(tr.facilityUpgradeCost) })}
            </button>
          ) : (
            <div className="small muted">{t('club.max')}</div>
          )}
          <div className="small muted" style={{ marginTop: 4 }}>{t('tr.facilityHint')}</div>
        </Card>

        <Card title={t('tr.staff')} tight>
          {ROLES.map((role) => {
            const s = byRole.get(role);
            return (
              <button key={role} className="row" onClick={() => open({ kind: 'staff', role })}>
                <div className="grow">
                  <div className="small muted">{t(`role.${role}` as Key)}</div>
                  <div className="name">{s ? s.name : <span className="muted">{t('tr.empty')}</span>}</div>
                  {s && <div className="small muted">{t('tr.staffLine', { skill: s.skill, salary: money(s.salary), years: s.contractYears })}</div>}
                </div>
                {s && <SkillBar v={s.skill} />}
                <span className="chev">›</span>
              </button>
            );
          })}
          <div className="small muted" style={{ marginTop: 8 }}>{t('tr.staffHint', { total: money(tr.staffBudgetNote) })}</div>
        </Card>
      </main>
    </>
  );
}

function StaffLine({ s, action }: { s: StaffDto; action?: React.ReactNode }) {
  const { t, money } = useI18n();
  return (
    <div className="row" style={{ cursor: 'default' }}>
      <div className="ovr">
        <b>{s.skill}</b>
        <span>{t('tr.skill')}</span>
      </div>
      <div className="grow">
        <div className="name">{s.name}</div>
        <div className="small muted">{t('tr.candLine', { age: s.age, rep: s.reputation, salary: money(s.salary) })}</div>
      </div>
      {action}
    </div>
  );
}

export function StaffSheet({ role }: { role: string }) {
  const { t, money } = useI18n();
  const { api, close } = useApp();
  const run = useRun();
  const m = useData((a) => a.staffMarket(role), [role]);
  const title = t(`role.${role}` as Key);
  return (
    <Sheet onClose={close} label={title}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div className="num" style={{ fontSize: 22, fontWeight: 700 }}>{title}</div>
          <div className="small muted">{t(`roleHint.${role}` as Key)}</div>
        </div>
        <button className="linkbtn" onClick={close}>{t('close')}</button>
      </div>
      {!m ? (
        <Loading />
      ) : (
        <>
          {m.current && (
            <div>
              <div className="small" style={{ fontWeight: 600 }}>{t('tr.current')}</div>
              <StaffLine
                s={m.current}
                action={
                  <button className="btn danger" onClick={() => run(() => api.fireStaff(m.current!.id), t('tr.fired')).then((r) => r?.ok && close())}>
                    {t('tr.fire')}
                  </button>
                }
              />
              <div className="small muted">{t('tr.fireCost', { cost: money(Math.round(m.current.salary * 0.5)) })}</div>
            </div>
          )}
          <div>
            <div className="small" style={{ fontWeight: 600 }}>{t('tr.candidates')}</div>
            {m.candidates.length === 0 && <p className="small muted">{t('tr.noCandidates')}</p>}
            {m.candidates.map((c) => (
              <StaffLine
                key={c.id}
                s={c}
                action={
                  <button className="btn primary" onClick={() => run(() => api.hireStaff(c.id), t('tr.hired', { name: c.name })).then((r) => r?.ok && close())}>
                    {t('tr.hire')}
                  </button>
                }
              />
            ))}
            <div className="small muted" style={{ marginTop: 6 }}>{t('tr.hireHint')}</div>
          </div>
        </>
      )}
    </Sheet>
  );
}
