import { useEffect, useState } from 'react';
import type { Tactics } from '@basketbam/engine';
import { useI18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Crest, Loading, Pill, TopBar } from '../ui/components';
import type { DefendFocusDto, GamePlanDto, OpponentReportDto, ScoutAreaDto } from '../game/dto';

/**
 * Scouting report on the next opponent and the game plan for that game:
 * whom to stop, which area to protect, tactics for this game only.
 */
export function OpponentPage() {
  const { t } = useI18n();
  const { close } = useApp();
  const d = useData((a) => a.opponentReport().then((report) => ({ report })));
  const r = d?.report;
  return (
    <>
      <TopBar
        title={t('op.title')}
        sub={r ? `${r.opponent.name} · ${r.playoff ? t('op.playoff') : t('op.round', { n: r.round + 1 })} · ${r.home ? t('ov.home') : t('ov.away')}` : undefined}
        onBack={close}
      />
      <main className="content">{!d ? <Loading /> : r ? <Report r={r} /> : <p className="muted">{t('op.none')}</p>}</main>
    </>
  );
}

function Report({ r }: { r: OpponentReportDto }) {
  const { t, num } = useI18n();
  const { open } = useApp();
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const threeDiff = r.threeShare - r.leagueThreeShare;
  return (
    <>
      <Card>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <Crest team={r.opponent} size={46} />
          <div className="grow">
            <div style={{ fontWeight: 700 }}>{r.opponent.name}</div>
            <div className="small muted">
              {t('op.record', { w: r.w, l: r.l, rank: r.rank })}
              {r.ppg !== null && r.oppPpg !== null ? ` · ${t('op.ppg', { pf: num(r.ppg, 1), pa: num(r.oppPpg, 1) })}` : ''}
            </div>
            {r.lastResults.length > 0 && (
              <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
                {r.lastResults.map((x, i) => (
                  <Pill key={i} tone={x === 'W' ? 'good' : 'bad'}>
                    {x === 'W' ? t('op.w') : t('op.l')}
                  </Pill>
                ))}
              </div>
            )}
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="num" style={{ fontSize: 22, fontWeight: 700, whiteSpace: 'nowrap' }}>
              {num(r.myStrength, 1)} : {num(r.oppStrength, 1)}
            </div>
            <div className="small muted">{t('ov.strength')}</div>
          </div>
        </div>
      </Card>

      <ScoutNote r={r} />

      <Card title={t('op.style')}>
        <div className="small" style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 12px' }}>
          <span className="muted">{t('tac.pace')}</span>
          <b>{t(`tac.pace.${r.tactics.pace}` as Key)}</b>
          <span className="muted">{t('tac.focus')}</span>
          <b>{t(`tac.focus.${r.tactics.focus}` as Key)}</b>
          <span className="muted">{t('tac.defense')}</span>
          <b>{t(`tac.defense.${r.tactics.defense}` as Key)}</b>
          <span className="muted">{t('op.threeShare')}</span>
          <b>
            {pct(r.threeShare)}{' '}
            <span className="muted" style={{ fontWeight: 400 }}>
              ({t('op.league')} {pct(r.leagueThreeShare)})
            </span>
          </b>
        </div>
        <p className="small" style={{ marginBottom: 0 }}>
          {threeDiff >= 0.03 ? t('op.styleThree') : threeDiff <= -0.07 ? t('op.styleInside') : t('op.styleMixed')}
        </p>
      </Card>

      <Card title={t('op.leaders')} tight>
        {r.leaders.map((l) => (
          <button key={l.id} className="row" onClick={() => open({ kind: 'player', id: l.id })}>
            <div className="ovr">
              <b>~{l.ovr}</b>
            </div>
            <div className="grow" style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>
                {l.name} {l.injured && <Pill tone="bad">{t('tag.injured')}</Pill>}
              </div>
              <div className="small muted">
                {l.position} · {t('op.age', { n: l.age })}
                {l.ppg !== null ? ` · ${t('op.statLine', { pts: num(l.ppg, 1), reb: num(l.rpg ?? 0, 1), ast: num(l.apg ?? 0, 1) })}` : ''}
              </div>
              {l.tags.length > 0 && (
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
                  {l.tags.map((g) => (
                    <Pill key={g.key} tone={g.tone === 'good' ? 'good' : g.tone === 'bad' ? 'bad' : 'info'}>
                      {t(`tag.${g.key}` as Key)}
                    </Pill>
                  ))}
                </div>
              )}
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="num" style={{ fontSize: 20, fontWeight: 700 }}>{l.threat}</div>
              <div className="small muted">{t('op.threat')}</div>
            </div>
          </button>
        ))}
        {r.injured.length > 0 && (
          <div className="small muted" style={{ padding: '8px 16px' }}>
            {t('op.injured')}: {r.injured.map((x) => t('op.injuredLine', { name: x.name, n: x.games })).join(', ')}
          </div>
        )}
      </Card>

      <Card title={t('op.areas')}>
        <div className="small muted" style={{ marginBottom: 8 }}>
          {t('op.areasHint')}
        </div>
        {r.areas.map((a) => (
          <AreaRow key={a.key} a={a} />
        ))}
      </Card>

      <PlanCard r={r} />
    </>
  );
}

function ScoutNote({ r }: { r: OpponentReportDto }) {
  const { t } = useI18n();
  return (
    <Card>
      <div className="small">
        {r.scout.name ? t('op.scoutBy', { name: r.scout.name, skill: r.scout.skill }) : t('op.noScout')}
        {' · '}
        {t('op.accuracy', { n: r.scout.error })}
        {' · '}
        {t('op.prep', { n: Math.round(r.scout.prep * 100) })}
      </div>
    </Card>
  );
}

/** Opponent vs league (bar) and a word on who has the edge. */
function AreaRow({ a }: { a: ScoutAreaDto }) {
  const { t } = useI18n();
  const w = Math.min(50, Math.abs(a.theirs) * 4);
  const edge = a.mine - a.theirs;
  return (
    <div style={{ marginBottom: 10 }}>
      <div className="small" style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span style={{ fontWeight: 600 }}>{t(`op.area.${a.key}` as Key)}</span>
        <span className={edge >= 4 ? 'good' : edge <= -4 ? 'bad' : 'muted'}>
          {a.theirs >= 4 ? t('op.strong') : a.theirs <= -4 ? t('op.weak') : t('op.average')}
          {' · '}
          {edge >= 4 ? t('op.ourEdge') : edge <= -4 ? t('op.theirEdge') : t('op.even')}
        </span>
      </div>
      <div className="bar" style={{ position: 'relative', marginTop: 4 }}>
        <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: 'var(--muted)' }} />
        <div
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: a.theirs >= 0 ? '50%' : `${50 - w}%`,
            width: `${w}%`,
            background: a.theirs >= 0 ? 'var(--red)' : 'var(--green)',
          }}
        />
      </div>
    </div>
  );
}

const DEFENDS: DefendFocusDto[] = ['balanced', 'perimeter', 'paint'];
const TAC_OPTIONS: { key: keyof Tactics; values: string[] }[] = [
  { key: 'pace', values: ['slow', 'normal', 'fast'] },
  { key: 'focus', values: ['balanced', 'three', 'inside'] },
  { key: 'defense', values: ['man', 'zone'] },
];

function PlanCard({ r }: { r: OpponentReportDto }) {
  const { t } = useI18n();
  const { api, act, toast } = useApp();
  const start = r.plan ?? r.suggested;
  const [plan, setPlan] = useState<GamePlanDto>(start);
  useEffect(() => setPlan(r.plan ?? r.suggested), [r]);
  const tac = plan.tactics ?? r.myTactics;
  const sugStop = r.leaders.find((l) => l.id === r.suggested.stopPlayerId);
  const save = (p: GamePlanDto | null) =>
    act(async () => {
      const res = await api.setGamePlan(p);
      toast(res.ok ? (p ? t('op.saved') : t('op.cleared')) : t(`reason.${res.reason}` as Key));
    });
  return (
    <Card title={t('op.plan')} action={r.plan ? <Pill tone="good">{t('op.planSet')}</Pill> : <Pill tone="neutral">{t('op.planAuto')}</Pill>}>
      <p className="small" style={{ marginTop: 0 }}>
        {t('op.suggestion', {
          stop: sugStop ? t('op.sugStop', { name: sugStop.name }) : t('op.sugNoStop'),
          defend: t(`op.defend.${r.suggested.defend}` as Key).toLowerCase(),
        })}
      </p>

      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{t('op.stop')}</div>
      <div className="chips" style={{ flexWrap: 'wrap', marginBottom: 4 }}>
        <button className="chip" aria-pressed={plan.stopPlayerId === null} onClick={() => setPlan({ ...plan, stopPlayerId: null })}>
          {t('op.stopNone')}
        </button>
        {r.leaders
          .filter((l) => !l.injured)
          .map((l) => (
            <button key={l.id} className="chip" aria-pressed={plan.stopPlayerId === l.id} onClick={() => setPlan({ ...plan, stopPlayerId: l.id })}>
              {l.name}
            </button>
          ))}
      </div>
      <div className="small muted" style={{ marginBottom: 12 }}>
        {t('op.stopHint')}
      </div>

      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{t('op.defendTitle')}</div>
      <div className="seg">
        {DEFENDS.map((d) => (
          <button key={d} aria-pressed={plan.defend === d} onClick={() => setPlan({ ...plan, defend: d })}>
            {t(`op.defend.${d}` as Key)}
          </button>
        ))}
      </div>
      <div className="small muted" style={{ margin: '4px 0 12px' }}>
        {t(`op.defendHint.${plan.defend}` as Key)}
      </div>

      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{t('op.gameTactics')}</div>
      <div className="seg" style={{ marginBottom: 8 }}>
        <button aria-pressed={plan.tactics === null} onClick={() => setPlan({ ...plan, tactics: null })}>
          {t('op.tacUsual')}
        </button>
        <button aria-pressed={plan.tactics !== null} onClick={() => setPlan({ ...plan, tactics: { ...r.myTactics } })}>
          {t('op.tacCustom')}
        </button>
      </div>
      {plan.tactics &&
        TAC_OPTIONS.map((o) => (
          <div key={o.key} style={{ marginBottom: 8 }}>
            <div className="small muted" style={{ marginBottom: 4 }}>
              {t(`tac.${o.key}` as Key)}
            </div>
            <div className="seg">
              {o.values.map((v) => (
                <button key={v} aria-pressed={tac[o.key] === v} onClick={() => setPlan({ ...plan, tactics: { ...tac, [o.key]: v } as Tactics })}>
                  {t(`tac.${o.key}.${v}` as Key)}
                </button>
              ))}
            </div>
          </div>
        ))}

      <button className="btn primary big" style={{ width: '100%', marginTop: 8 }} onClick={() => save(plan)}>
        {t('op.savePlan')}
      </button>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button className="btn" style={{ flex: 1 }} onClick={() => setPlan({ ...r.suggested, tactics: plan.tactics })}>
          {t('op.useSuggestion')}
        </button>
        {r.plan && (
          <button className="btn" style={{ flex: 1 }} onClick={() => save(null)}>
            {t('op.clearPlan')}
          </button>
        )}
      </div>
      <p className="small muted" style={{ marginBottom: 0 }}>
        {t('op.planNote')}
      </p>
    </Card>
  );
}
