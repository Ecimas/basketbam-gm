import { useEffect, useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Loading, Pill, Sheet, Stepper, TopBar, moneyStep } from '../ui/components';
import { StaffAcademyCard } from './StaffAcademy';
import { StaffExchangeCard } from './StaffMarket';
import type { ActionResult, StaffDto, StaffExtensionDto, StaffNote, TrainingAdvice, TrainingDto, TrainingWeekDto } from '../game/dto';
import { FlagName } from '../ui/Flag';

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

export function FitnessBar({ v }: { v: number }) {
  const color = v >= 85 ? 'var(--green)' : v >= 70 ? 'var(--blue)' : v >= 55 ? 'var(--amber)' : '#dc2626';
  return (
    <div className="bar" style={{ width: 56, flex: 'none' }} role="img" aria-label={`${v}%`}>
      <div style={{ width: `${v}%`, background: color }} />
    </div>
  );
}

export function Delta({ d, size = 13 }: { d: number; size?: number }) {
  if (d === 0) return <span className="muted" style={{ fontSize: size }}>±0</span>;
  return (
    <span style={{ fontSize: size, fontWeight: 700, color: d > 0 ? 'var(--green)' : '#dc2626' }}>
      {d > 0 ? `+${d}` : d}
    </span>
  );
}

const pct = (x: number) => `${(x * 100).toFixed(1)} %`;

export function TrainingScreen() {
  const { t } = useI18n();
  const { close } = useApp();
  const tr = useData((a) => a.training());
  const [tab, setTab] = useState<'team' | 'players'>('team');
  if (!tr) return <><TopBar title={t('tr.title')} onBack={close} /><Loading /></>;
  return (
    <>
      <TopBar title={t('tr.title')} sub={t('tr.chemistry', { n: tr.chemistry })} onBack={close} />
      <main className="content">
        <div className="seg full">
          {(['team', 'players'] as const).map((k) => (
            <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>
              {t(`tr.tab.${k}` as Key)}
            </button>
          ))}
        </div>
        {tab === 'team' ? <TeamTab tr={tr} /> : <PlayersTab tr={tr} />}
      </main>
    </>
  );
}

/** Coaches, scouts and medics: hiring, licences and courses (Team > Staff). */
export function StaffPage() {
  const { t } = useI18n();
  const { close } = useApp();
  const tr = useData((a) => a.training());
  if (!tr) return <><TopBar title={t('sec.staff')} onBack={close} /><Loading /></>;
  return (
    <>
      <TopBar title={t('sec.staff')} onBack={close} />
      <main className="content">
        <StaffTab tr={tr} />
        <StaffAcademyCard />
        <StaffExchangeCard />
      </main>
    </>
  );
}

function TeamTab({ tr }: { tr: TrainingDto }) {
  const { t, money } = useI18n();
  const { api } = useApp();
  const run = useRun();
  const st = tr.stats;
  return (
    <>
      <div className="tiles full">
        <div className="tile">
          <div className="k">{t('tr.avgFit')}</div>
          <div className="v">{st.avgFitness} %</div>
          <div className="small muted">{t('tr.tiredN', { n: st.tired })}</div>
        </div>
        <div className="tile">
          <div className="k">{t('tr.avgRisk')}</div>
          <div className="v">{pct(st.avgRisk)}</div>
          <div className="small muted">{t('tr.injuredN', { n: st.injured })}</div>
        </div>
        <div className="tile">
          <div className="k">{t('tr.seasonProgress')}</div>
          <div className="v"><Delta d={st.seasonOvr} size={22} /> OVR</div>
          <div className="small muted">{t('tr.upDown', { up: st.improved, down: st.declined })}</div>
        </div>
        <div className="tile">
          <div className="k">{t('tr.nextStep')}</div>
          <div className="v">{st.nextStepIn > 0 ? t('tr.inRounds', { n: st.nextStepIn }) : '—'}</div>
          <div className="small muted">{t('tr.nextStepHint')}</div>
        </div>
      </div>

      {(tr.camp.open || tr.camp.done) && (
        <Card title={t('camp.title')}>
          {tr.camp.done ? (
            <div className="small">{t('camp.done', { name: t(`camp.l${tr.camp.done}` as Key) })}</div>
          ) : (
            <>
              <div className="small muted" style={{ marginBottom: 6 }}>{t('camp.hint', { n: tr.camp.lastRound })}</div>
              {tr.camp.options.map((o) => (
                <button key={o.level} className="btn" style={{ width: '100%', marginTop: 6, textAlign: 'left', display: 'block', height: 'auto', padding: '8px 12px' }} onClick={() => run(() => api.trainingCamp(o.level), t('camp.started'))}>
                  <strong>{t(`camp.l${o.level}` as Key)}</strong> · {money(o.cost)}
                  <div className="small muted">{t('camp.effect', { chem: o.chemistry, growth: o.growth })}</div>
                </button>
              ))}
            </>
          )}
        </Card>
      )}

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

      <Card title={t('tr.weeks')} tight>
        {tr.weeks.length === 0 ? (
          <p className="small muted" style={{ marginTop: 0 }}>{t('tr.noWeeks')}</p>
        ) : (
          tr.weeks.map((w, k) => <WeekRow key={w.round} w={w} first={k === 0} />)
        )}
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
    </>
  );
}

export function adviceReason(r: TrainingAdvice['reasons'][number], t: (k: Key, p?: Record<string, string | number>) => string): string {
  const params: Record<string, string | number> = { ...r.params };
  if (typeof r.params.group === 'string') params.group = t(`tr.focus.${r.params.group}` as Key);
  if (typeof r.params.attr === 'string' && r.params.attr) params.attr = t(`attr.${r.params.attr}` as Key);
  if (typeof r.params.role === 'string') params.role = t(`role.${r.params.role}` as Key);
  return t(`adv.${r.key}` as Key, params);
}

/** The coaches' suggestion for one player, with a button to follow it. */
export function AdviceBox({ playerId, a }: { playerId: string; a: TrainingAdvice }) {
  const { t } = useI18n();
  const { api } = useApp();
  const run = useRun();
  return (
    <div className="panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div>
          <div className="small muted">{t('adv.title')}</div>
          <strong>{t(`tr.load.${a.load}` as Key)} · {t(`tr.focus.${a.focus}` as Key)}</strong>
        </div>
        {a.followed ? (
          <span className="small muted">{t('adv.followed')}</span>
        ) : (
          <button className="btn" style={{ width: 'auto', padding: '6px 14px' }} onClick={() => run(() => api.applyAdvice(playerId), t('adv.applied'))}>
            {t('adv.apply')}
          </button>
        )}
      </div>
      <ul className="small" style={{ margin: '6px 0 0', paddingLeft: 18 }}>
        {a.reasons.map((r, i) => <li key={i}>{adviceReason(r, t)}</li>)}
      </ul>
    </div>
  );
}

function PlayersTab({ tr }: { tr: TrainingDto }) {
  const { t } = useI18n();
  const { open, api } = useApp();
  const run = useRun();
  const todo = tr.players.filter((p) => !p.advice.followed).length;
  return (
    <Card className="full" tight>
      <div className="small muted" style={{ marginBottom: 4 }}>{t('tr.playersHint')}</div>
      {todo > 0 ? (
        <button className="btn" style={{ marginBottom: 8 }} onClick={() => run(async () => {
          const r = await api.applyAdvice('all');
          return r;
        }, t('adv.appliedAll', { n: todo }))}>
          {t('adv.applyAll', { n: todo })}
        </button>
      ) : (
        <div className="small muted" style={{ marginBottom: 8 }}>{t('adv.allFollowed')}</div>
      )}
      {tr.players.map((p) => (
        <button key={p.id} className="row" onClick={() => open({ kind: 'playerTraining', playerId: p.id })}>
          <div className="ovr">
            <b>{p.ovr}</b>
            <span><Delta d={p.seasonOvrDelta} size={11} /></span>
          </div>
          <div className="grow">
            <div className="name"><FlagName id={p.id} name={p.name} /></div>
            <div className="small muted">
              {p.position} · {t('pl.age', { n: p.age })} · {t(`tr.load.${p.load}` as Key)}
              {p.ownFocus && <> · {t(`tr.focus.${p.focus}` as Key)}</>}
              {p.topAttrs.length > 0 && <> · {p.topAttrs.map((a) => `${t(`attr.${a.key}` as Key)} ${a.delta > 0 ? '+' : ''}${a.delta}`).join(', ')}</>}
            </div>
            {p.injuryGames > 0 && <Pill tone="bad">{t('ro.injured', { n: p.injuryGames })}</Pill>}
            {p.grumbling && <Pill tone="bad">{t('mor.grumbling')}</Pill>}
            {p.retrain && <Pill tone="info">{t('rt.pill', { pos: p.retrain.to, n: p.retrain.progress })}</Pill>}
            {p.mentor && <Pill tone="good">{t('mt.pill', { name: p.mentor.name })}</Pill>}
            {!p.advice.followed && <Pill tone="info">{t('adv.badge')}: {t(`tr.load.${p.advice.load}` as Key)} · {t(`tr.focus.${p.advice.focus}` as Key)}</Pill>}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
            <span className="small" style={{ fontWeight: 600 }}>{p.fitness} %</span>
            <FitnessBar v={p.fitness} />
            <span className="small" style={{ color: p.injuryRisk >= 0.04 ? '#dc2626' : 'var(--muted)' }}>{t('tr.riskShort', { pct: pct(p.injuryRisk) })}</span>
          </div>
        </button>
      ))}
    </Card>
  );
}

function StaffTab({ tr }: { tr: TrainingDto }) {
  const { t, money } = useI18n();
  const { open } = useApp();
  const byRole = new Map(tr.staff.map((s) => [s.role, s]));
  return (
    <>
      <Card title={t('tr.report')} tight>
        <div className="small muted" style={{ marginBottom: 6 }}>{tr.report.author ? t('tr.reportBy', { name: tr.report.author }) : t('tr.reportNoCoach')}</div>
        {tr.report.notes.map((n, i) => (
          <div key={i} className="kv" style={{ display: 'block' }}>
            <Pill tone={n.tone === 'warn' ? 'warn' : n.tone === 'bad' ? 'bad' : n.tone === 'good' ? 'good' : 'info'}>{t(`note.tag.${n.tone}` as Key)}</Pill>
            <div style={{ marginTop: 4 }}>{noteText(n, t)}</div>
          </div>
        ))}
      </Card>
      <Card title={t('tr.staff')} tight>
        {ROLES.map((role) => {
          const s = byRole.get(role);
          return (
            <button key={role} className="row" onClick={() => open({ kind: 'staff', role })}>
              <div className="grow">
                <div className="small muted">{t(`role.${role}` as Key)}</div>
                <div className="name">
                  {s ? s.name : <span className="muted">{t('tr.empty')}</span>}
                  {s && s.contractYears <= 1 && !s.onLoan && <> <Pill tone="warn">{t('sx.ending')}</Pill></>}
                  {s?.onLoan && <> <Pill tone="info">{t('sl.pill')}</Pill></>}
                </div>
                {s && <div className="small muted">{t('tr.staffLine', { skill: s.skill, salary: money(s.salary), years: s.contractYears })}</div>}
                {s && (
                  <div className="small muted">
                    {t('lic.line', { licence: s.licence, cap: s.licenceCap })}
                    {s.specialty && <> · {t(`spec.${s.specialty}` as Key)}</>}
                    {s.courseDaysLeft > 0 && <> · <strong>{t('lic.onCourse', { n: s.courseDaysLeft }).split('.')[0]}</strong></>}
                  </div>
                )}
              </div>
              {s && <SkillBar v={s.skill} />}
              <span className="chev">›</span>
            </button>
          );
        })}
        <div className="small muted" style={{ marginTop: 8 }}>{t('tr.staffHint', { total: money(tr.staffBudgetNote) })}</div>
      </Card>
    </>
  );
}

function noteText(n: StaffNote, t: (k: Key, p?: Record<string, string | number>) => string): string {
  const params: Record<string, string | number> = { ...n.params };
  if (typeof n.params.role === 'string') params.role = t(`role.${n.params.role}` as Key);
  if (typeof n.params.group === 'string') params.group = t(`tr.focus.${n.params.group}` as Key);
  return t(`note.${n.kind}` as Key, params);
}

export function PlayerTrainingSheet({ playerId }: { playerId: string }) {
  const { t } = useI18n();
  const { api, close, open } = useApp();
  const run = useRun();
  const p = useData((a) => a.player(playerId), [playerId]);
  const tr = useData((a) => a.training(), [playerId]);
  const tp = tr?.players.find((x) => x.id === playerId);
  const c = p?.condition;
  return (
    <Sheet onClose={close} label={p?.name ?? t('tr.title')}>
      {!p || !c ? (
        <Loading />
      ) : (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div className="num" style={{ fontSize: 22, fontWeight: 700 }}><FlagName id={playerId} name={p.name} /></div>
              <div className="small muted">{p.position} · OVR {p.ovr} (<Delta d={c.seasonOvrDelta} size={12} /> {t('tr.thisSeason')})</div>
            </div>
            <button className="linkbtn" onClick={close}>{t('close')}</button>
          </div>
          <div className="panel">
            <div className="kv" style={{ borderTop: 0 }}>
              <span>{t('tr.fitness')}</span>
              <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><strong>{c.fitness} %</strong><FitnessBar v={c.fitness} /></span>
            </div>
            <div className="kv">
              <span>{t('tr.risk')}</span>
              <strong style={{ color: c.injuryRisk >= 0.04 ? '#dc2626' : undefined }}>{pct(c.injuryRisk)}</strong>
            </div>
          </div>
          {p.advice && <AdviceBox playerId={p.id} a={p.advice} />}
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{t('tr.ownLoad')}</div>
            <div className="chips" style={{ flexWrap: 'wrap' }}>
              {(['team', 'rest', 'light', 'normal', 'hard'] as const).map((l) => {
                const on = l === 'team' ? !c.ownLoad : c.ownLoad && c.load === l;
                return (
                  <button key={l} className="chip" aria-pressed={on} onClick={() => run(() => api.setPlayerTraining(p.id, l, c.ownFocus ? c.focus : 'team'))}>
                    {l === 'team' ? t('tr.asTeam') : t(`tr.load.${l}` as Key)}
                  </button>
                );
              })}
            </div>
            <div className="small muted" style={{ marginTop: 4 }}>{t(`tr.loadHint.${c.load}` as Key)}</div>
          </div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{t('tr.ownFocus')}</div>
            <div className="chips" style={{ flexWrap: 'wrap' }}>
              {(['team', ...FOCUSES] as const).map((f) => {
                const on = f === 'team' ? !c.ownFocus : c.ownFocus && c.focus === f;
                return (
                  <button key={f} className="chip" aria-pressed={on} onClick={() => run(() => api.setPlayerTraining(p.id, c.ownLoad ? c.load : 'team', f))}>
                    {f === 'team' ? t('tr.asTeam') : t(`tr.focus.${f}` as Key)}
                  </button>
                );
              })}
            </div>
          </div>
          {tp && tr && (
            <MentorAndPosition p={tp} tr={tr} position={p.position} age={p.age} />
          )}
          <div>
            <div style={{ fontSize: 13, fontWeight: 600 }}>{t('tr.changes')}</div>
            {c.seasonAttrs.length === 0 ? (
              <div className="small muted">{t('tr.noChanges')}</div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                {c.seasonAttrs.map((a) => (
                  <Pill key={a.key} tone={a.delta > 0 ? 'good' : 'bad'}>
                    {t(`attr.${a.key}` as Key)} {a.delta > 0 ? `+${a.delta}` : a.delta}
                  </Pill>
                ))}
              </div>
            )}
          </div>
          <button className="btn" onClick={() => { close(); setTimeout(() => open({ kind: 'player', id: p.id }), 50); }}>
            {t('tr.openCard')}
          </button>
        </>
      )}
    </Sheet>
  );
}

const POS = ['PG', 'SG', 'SF', 'PF', 'C'] as const;

function MentorAndPosition({ p, tr, position, age }: { p: TrainingDto['players'][number]; tr: TrainingDto; position: string; age: number }) {
  const { t } = useI18n();
  const { api } = useApp();
  const run = useRun();
  const young = age <= tr.mentorAges.mentee;
  const vets = tr.players.filter((x) => x.age >= tr.mentorAges.mentor && x.id !== p.id);
  const i = POS.indexOf(position as (typeof POS)[number]);
  const targets = POS.filter((x, j) => x !== position && Math.abs(j - i) <= 2);
  return (
    <>
      {p.grumbling && <div className="panel small">{t('mor.hint')}</div>}
      {young && (
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{t('mt.title')}</div>
          {vets.length === 0 ? (
            <div className="small muted">{t('mt.noVets', { n: tr.mentorAges.mentor })}</div>
          ) : (
            <div className="chips" style={{ flexWrap: 'wrap' }}>
              <button className="chip" aria-pressed={!p.mentor} onClick={() => run(() => api.setMentor(p.id, 'none'))}>{t('mt.none')}</button>
              {vets.map((v) => (
                <button key={v.id} className="chip" aria-pressed={p.mentor?.id === v.id} onClick={() => run(() => api.setMentor(p.id, v.id), t('mt.set'))}>
                  {v.name}{v.mentee && v.mentee.id !== p.id ? ` (${t('mt.busy')})` : ''}
                </button>
              ))}
            </div>
          )}
          <div className="small muted" style={{ marginTop: 4 }}>{t('mt.hint')}</div>
        </div>
      )}
      {p.mentee && <div className="small">{t('mt.isMentor', { name: p.mentee.name })}</div>}
      <div>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{t('rt.title')}</div>
        <div className="chips" style={{ flexWrap: 'wrap' }}>
          <button className="chip" aria-pressed={!p.retrain} onClick={() => run(() => api.retrainPosition(p.id, 'none'))}>{t('rt.none', { pos: position })}</button>
          {targets.map((x) => (
            <button key={x} className="chip" aria-pressed={p.retrain?.to === x} onClick={() => run(() => api.retrainPosition(p.id, x), t('rt.started', { pos: x }))}>{x}</button>
          ))}
        </div>
        {p.retrain && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
            <span className="small">{t('rt.progress', { pos: p.retrain.to, n: p.retrain.progress })}</span>
            <SkillBar v={p.retrain.progress} />
          </div>
        )}
        <div className="small muted" style={{ marginTop: 4 }}>{t('rt.hint')}</div>
      </div>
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
        <div className="small muted">
          {t('lic.line', { licence: s.licence, cap: s.licenceCap })}
          {s.specialty && <> · {t(`spec.${s.specialty}` as Key)}</>}
        </div>
      </div>
      {action}
    </div>
  );
}

export function StaffSheet({ role }: { role: string }) {
  const { t, money } = useI18n();
  const { api, close, open } = useApp();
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
              <div className="panel" style={{ marginTop: 10 }}>
                <div className="kv">
                  <span style={{ fontWeight: 600 }}>{t('sx.contract')}</span>
                  <span>{t('sx.left', { salary: money(m.current.salary), years: m.current.contractYears })}</span>
                </div>
                {m.current.contractYears <= 1 && <div className="small bad" style={{ marginTop: 4 }}>{t('sx.leavesHint')}</div>}
                <button
                  className={`btn ${m.current.contractYears <= 1 ? 'primary' : ''}`}
                  style={{ width: '100%', marginTop: 8 }}
                  onClick={() => {
                    const id = m.current!.id;
                    close();
                    setTimeout(() => open({ kind: 'staffExtend', staffId: id }), 50);
                  }}
                >
                  {t('sx.open')}
                </button>
                <button
                  className="btn"
                  style={{ width: '100%', marginTop: 8 }}
                  onClick={() => {
                    const id = m.current!.id;
                    close();
                    setTimeout(() => open({ kind: 'staffDeal', staffId: id }), 50);
                  }}
                >
                  {t('sm.sellBtn')}
                </button>
              </div>
              {m.current.courseCost !== null ? (
                <button className="btn primary" style={{ width: '100%', marginTop: 8 }} onClick={() => run(() => api.staffCourse(m.current!.id), t('tr.coursed'))}>
                  {t('tr.course', { cost: money(m.current.courseCost) })}
                </button>
              ) : (
                <div className="small muted" style={{ marginTop: 8 }}>{t('tr.courseDone')}</div>
              )}
              <div className="small muted" style={{ marginTop: 4 }}>{t('tr.courseHint')}</div>
              <div className="panel" style={{ marginTop: 10 }}>
                <div style={{ fontWeight: 600 }}>{t('lic.title')}</div>
                <div className="kv">
                  <span>{t('lic.line', { licence: m.current.licence, cap: m.current.licenceCap })}</span>
                  <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <span className="small">{t('lic.xp', { xp: m.current.xp, need: m.current.xpNeed })}</span>
                    <SkillBar v={Math.round((m.current.xp / m.current.xpNeed) * 100)} />
                  </span>
                </div>
                <div className="small muted">{t('lic.xpHint', { need: m.current.xpNeed })}</div>
                {m.current.specialty && (
                  <div className="kv">
                    <span>{t('spec.title')}: <strong>{t(`spec.${m.current.specialty}` as Key)}</strong></span>
                  </div>
                )}
                {m.current.specialty && <div className="small muted">{t(`spec.hint.${m.current.specialty}` as Key)}</div>}
                {m.current.courseDaysLeft > 0 ? (
                  <div className="small" style={{ marginTop: 8 }}>{t('lic.onCourse', { n: m.current.courseDaysLeft })}</div>
                ) : !m.current.nextLicence ? (
                  <div className="small muted" style={{ marginTop: 8 }}>{t('lic.max')}</div>
                ) : m.current.nextLicence.ready ? (
                  <>
                    <button className="btn primary" style={{ width: '100%', marginTop: 8 }} onClick={() => run(() => api.staffLicence(m.current!.id), t('lic.started'))}>
                      {t('lic.next', { name: m.current.nextLicence.name, cost: money(m.current.nextLicence.cost), days: m.current.nextLicence.days })}
                    </button>
                    <div className="small muted" style={{ marginTop: 4 }}>{t('lic.nextHint', { name: m.current.nextLicence.name, cap: m.current.nextLicence.cap })}</div>
                  </>
                ) : (
                  <div className="small muted" style={{ marginTop: 8 }}>
                    {t('lic.notReady', { name: m.current.nextLicence.name, need: m.current.nextLicence.needSkill })} {t('lic.nextHint', { name: m.current.nextLicence.name, cap: m.current.nextLicence.cap })}
                  </div>
                )}
              </div>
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

/** One training week in plain words; opens into who got better or worse, and at what. */
function WeekRow({ w, first }: { w: TrainingWeekDto; first: boolean }) {
  const { t } = useI18n();
  const { open } = useApp();
  const [shown, setShown] = useState(first);
  const [rest, setRest] = useState(false);
  const ups = w.players.filter((p) => p.delta > 0);
  const downs = w.players.filter((p) => p.delta < 0);
  const same = w.players.filter((p) => p.delta === 0);
  const line = (p: TrainingWeekDto['players'][number]) => (
    <button key={p.id} className="wk-pl" onClick={() => open({ kind: 'player', id: p.id })}>
      <span className={`wk-arrow ${p.delta > 0 ? 'up' : p.delta < 0 ? 'down' : 'flat'}`} aria-hidden="true">
        {p.delta > 0 ? '▲' : p.delta < 0 ? '▼' : '●'}
      </span>
      <span className="grow">
        <b><FlagName id={p.id} name={p.name} /></b> <span className="small muted">{p.position}</span>
        {p.attrs.length > 0 && (
          <span className="wk-attrs">
            {p.attrs.map((a) => (
              <span key={a.key} className={`tag ${a.delta > 0 ? 'green' : 'red'}`}>
                {t(`attr.${a.key}` as Key)} {a.delta > 0 ? '▲' : '▼'}
                {Math.abs(a.delta)}
              </span>
            ))}
          </span>
        )}
      </span>
      <span className="wk-ovr num">
        {p.delta !== 0 && <span className="muted">{p.ovr - p.delta} → </span>}
        <b className={p.delta > 0 ? 'good' : p.delta < 0 ? 'bad' : undefined}>{p.ovr}</b>
      </span>
    </button>
  );
  return (
    <div className="wk">
      <button className="wk-head" aria-expanded={shown} onClick={() => setShown(!shown)}>
        <span className="grow">
          <b>{t('tr.weekRound', { n: w.round })}</b>
          <span className="small muted" style={{ display: 'block' }}>
            {w.up === 0 && w.down === 0 ? (w.players.length > 0 ? t('tr.weekOnlySkills') : t('tr.weekNone')) : t('tr.weekWords', { up: w.up, down: w.down })}
          </span>
        </span>
        <span className="wk-counts">
          {w.up > 0 && <span className="tag green">▲ {w.up}</span>}
          {w.down > 0 && <span className="tag red">▼ {w.down}</span>}
        </span>
        <span className="chev" style={{ transform: shown ? 'rotate(90deg)' : undefined }}>›</span>
      </button>
      {shown && (
        <div className="wk-body">
          {ups.map(line)}
          {downs.map(line)}
          {same.length > 0 && (
            <>
              <button className="linkbtn" style={{ padding: '10px 0 2px' }} onClick={() => setRest(!rest)}>
                {t('tr.weekSkillsOnly', { n: same.length })} {rest ? '▴' : '▾'}
              </button>
              {rest && same.map(line)}
            </>
          )}
          {w.players.length === 0 && <p className="small muted" style={{ margin: '4px 0' }}>{t('tr.weekNone')}</p>}
        </div>
      )}
    </div>
  );
}

/** New contract for a staff member: he says what he wants, the manager offers pay and years. */
export function StaffExtendSheet({ staffId }: { staffId: string }) {
  const { t, money } = useI18n();
  const { api, act, close, toast } = useApp();
  const [q, setQ] = useState<StaffExtensionDto | null>(null);
  const [salary, setSalary] = useState(0);
  const [years, setYears] = useState(2);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.staffExtension(staffId).then((d) => {
      if (!d) return;
      setQ(d);
      setSalary(d.salaryDemand);
      setYears(d.preferredYears);
    });
  }, [api, staffId]);

  if (!q) return <Sheet onClose={close} label={t('sx.title')}><Loading /></Sheet>;
  // Same rule as the game: 97 % of his demand after 4 % per year away from what he wants.
  const likely = salary * (1 - Math.abs(years - q.preferredYears) * 0.04) >= q.salaryDemand * 0.97;
  return (
    <Sheet onClose={close} label={t('sx.title')}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div className="small muted">{t(`role.${q.role}` as Key)}</div>
          <div className="num" style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.1 }}>{q.name}</div>
          <div className="small muted">{t('sx.now', { age: q.age, skill: q.skill, salary: money(q.currentSalary), years: q.yearsLeft })}</div>
        </div>
        <button className="linkbtn" onClick={close}>{t('close')}</button>
      </div>
      <div className="panel">
        <div>{t('sx.wants', { salary: money(q.salaryDemand), years: q.preferredYears })}</div>
        <div className="small muted" style={{ marginTop: 4 }}>{t('sx.wantsHint')}</div>
      </div>
      <div>
        <div style={{ fontSize: 13, fontWeight: 600 }}>{t('sx.salary')}</div>
        <Stepper value={salary} onChange={setSalary} step={moneyStep(salary) / 5} min={10_000} unit={t('of.perSeason')} label={t('sx.salary')} />
      </div>
      <div>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{t('of.years')}</div>
        <div className="seg">
          {[1, 2, 3, 4].map((y) => (
            <button key={y} aria-pressed={years === y} onClick={() => setYears(y)}>{y}</button>
          ))}
        </div>
      </div>
      <div className={`small ${likely ? 'good' : 'bad'}`}>{t(likely ? 'sx.likelyYes' : 'sx.likelyNo')}</div>
      {error && <div className="bad small">{error}</div>}
      <button
        className="btn primary big"
        onClick={() =>
          act(async () => {
            const r = await api.extendStaff(staffId, salary, years);
            if (r.ok) {
              toast(t('sx.ok', { name: q.name }));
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
