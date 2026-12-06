import { useI18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Loading, Pill, Sheet } from '../ui/components';
import type { ActionResult, TraineeDto } from '../game/dto';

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

/** Skill now and the judged ceiling on one bar: solid = today, light = room to grow. */
function GrowBar({ s }: { s: TraineeDto }) {
  return (
    <div className="bar" style={{ width: 70, flex: 'none', position: 'relative' }} aria-hidden="true">
      <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${s.potHi}%`, background: '#bfdbfe' }} />
      <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${s.skill}%`, background: 'var(--blue)' }} />
    </div>
  );
}

function readyTone(r: TraineeDto['ready']): 'good' | 'info' | 'neutral' {
  return r === 'ready' ? 'good' : r === 'soon' ? 'info' : 'neutral';
}

function TraineeRow({ s, onClick, action }: { s: TraineeDto; onClick?: () => void; action?: React.ReactNode }) {
  const { t } = useI18n();
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className="row" onClick={onClick} style={onClick ? undefined : { cursor: 'default' }}>
      <div className="ovr">
        <b>{s.skill}</b>
        <span>{t('tr.skill')}</span>
      </div>
      <div className="grow">
        <div className="small muted">{t(`role.${s.role}` as Key)}</div>
        <div className="name">{s.name}</div>
        <div className="small muted">{t('sa.line', { age: s.age, lo: s.potLo, hi: s.potHi })}</div>
      </div>
      {action ?? <GrowBar s={s} />}
      {onClick && <span className="chev">›</span>}
    </Tag>
  );
}

/** Team > Staff: the staff academy card (trainees and a button to take new ones). */
export function StaffAcademyCard() {
  const { t } = useI18n();
  const { open } = useApp();
  const a = useData((x) => x.staffAcademy());
  if (!a) return null;
  return (
    <Card title={t('sa.title')} tight>
      <div className="small muted" style={{ marginBottom: 6 }}>{t('sa.hint')}</div>
      {a.trainees.length === 0 && <p className="small muted">{t('sa.none')}</p>}
      {a.trainees.map((s) => (
        <div key={s.id}>
          <TraineeRow s={s} onClick={() => open({ kind: 'trainee', id: s.id })} />
          <div style={{ margin: '-4px 0 8px 52px' }}>
            <Pill tone={readyTone(s.ready)}>{t(`sa.ready.${s.ready}` as Key)}</Pill>
          </div>
        </div>
      ))}
      {a.trainees.length < a.slots ? (
        <button className="btn primary" style={{ width: '100%', marginTop: 8 }} onClick={() => open({ kind: 'traineeHire' })}>
          {t('sa.find', { n: a.slots - a.trainees.length })}
        </button>
      ) : (
        <div className="small muted" style={{ marginTop: 8 }}>{t('sa.full', { n: a.slots })}</div>
      )}
    </Card>
  );
}

export function TraineeSheet({ id }: { id: string }) {
  const { t, money } = useI18n();
  const { api, close, open } = useApp();
  const run = useRun();
  const a = useData((x) => x.staffAcademy(), [id]);
  const s = a?.trainees.find((x) => x.id === id);
  return (
    <Sheet onClose={close} label={t('sa.title')}>
      {!a ? (
        <Loading />
      ) : !s ? (
        <p className="muted">{t('reason.gone')}</p>
      ) : (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div className="small muted">{t('sa.traineeOf', { role: t(`role.${s.role}` as Key) })}</div>
              <div className="num" style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.1 }}>{s.name}</div>
              <div className="small muted">{t('sa.sheetLine', { age: s.age, salary: money(s.salary), years: s.contractYears })}</div>
            </div>
            <button className="linkbtn" onClick={close}>{t('close')}</button>
          </div>
          <div className="panel">
            <div className="kv">
              <span>{t('sa.skillNow')}</span>
              <b>{s.skill}</b>
            </div>
            <div className="kv">
              <span>{t('sa.ceiling')}</span>
              <b>{s.potLo}–{s.potHi}</b>
            </div>
            <div className="small muted">{a.judge ? t('sa.judgedBy', { name: a.judge }) : t('sa.judgedNobody')}</div>
            <div className="kv" style={{ marginTop: 6 }}>
              <span>{t('sa.learnsFrom')}</span>
              <span>{s.mentor ? `${s.mentor} (${s.mentorSkill})` : t('sa.noMentor')}</span>
            </div>
            <div className="small muted">{t('sa.learnHint', { xp: s.xp, need: s.xpNeed })}</div>
          </div>
          <div className="panel">
            <Pill tone={readyTone(s.ready)}>{t(`sa.ready.${s.ready}` as Key)}</Pill>
            <div className="small" style={{ marginTop: 6 }}>
              {s.holderSkill === null ? t('sa.cmpEmpty', { skill: s.skill }) : t('sa.cmpHolder', { skill: s.skill, holder: s.holderSkill })}
            </div>
            <button
              className={`btn ${s.ready === 'ready' ? 'primary' : ''}`}
              style={{ width: '100%', marginTop: 8 }}
              onClick={() => run(() => api.promoteTrainee(s.id), t('sa.promoted', { name: s.name })).then((r) => r?.ok && close())}
            >
              {t('sa.promote')}
            </button>
            <div className="small muted" style={{ marginTop: 4 }}>
              {t('sa.promoteHint', { salary: money(s.promoteSalary) })}
              {s.replaceCost > 0 && <> {t('sa.promoteCost', { cost: money(s.replaceCost) })}</>}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              className="btn"
              style={{ flex: 1 }}
              onClick={() => {
                close();
                setTimeout(() => open({ kind: 'staffExtend', staffId: s.id }), 50);
              }}
            >
              {t('sx.open')}
            </button>
            <button className="btn danger" style={{ flex: 1 }} onClick={() => run(() => api.releaseTrainee(s.id), t('sa.released')).then((r) => r?.ok && close())}>
              {t('sa.release')}
            </button>
          </div>
          <button
            className="btn"
            onClick={() => {
              close();
              setTimeout(() => open({ kind: 'staffDeal', staffId: s.id }), 50);
            }}
          >
            {t('sm.sellBtn')}
          </button>
        </>
      )}
    </Sheet>
  );
}

export function TraineeHireSheet() {
  const { t, money } = useI18n();
  const { api, close } = useApp();
  const run = useRun();
  const a = useData((x) => x.staffAcademy());
  return (
    <Sheet onClose={close} label={t('sa.candidates')}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div className="num" style={{ fontSize: 22, fontWeight: 700 }}>{t('sa.candidates')}</div>
          <div className="small muted">{a ? t('sa.candHint', { salary: money(a.salary) }) : ''}</div>
        </div>
        <button className="linkbtn" onClick={close}>{t('close')}</button>
      </div>
      {!a ? (
        <Loading />
      ) : (
        <>
          {a.candidates.length === 0 && <p className="small muted">{t('sa.noCand')}</p>}
          {a.candidates.map((c) => (
            <TraineeRow
              key={c.id}
              s={c}
              action={
                <button className="btn primary" onClick={() => run(() => api.hireTrainee(c.id), t('sa.hired', { name: c.name })).then((r) => r?.ok && close())}>
                  {t('sa.take')}
                </button>
              }
            />
          ))}
          <div className="small muted">{a.judge ? t('sa.judgedBy', { name: a.judge }) : t('sa.judgedNobody')}</div>
        </>
      )}
    </Sheet>
  );
}
