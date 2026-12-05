import { useEffect, useState } from 'react';
import type { Tactics } from '@basketbam/engine';
import { useI18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Crest, Loading, Pill, TopBar } from '../ui/components';
import type { DefendFocusDto, GamePlanDto, OpponentReportDto, PlanPlayerDto, ScoutAreaDto } from '../game/dto';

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

type Role = NonNullable<GamePlanDto['roles']>[string];
const VOLUMES: Role['volume'][] = ['low', 'normal', 'high'];
const ZONES: Role['zone'][] = ['auto', 'three', 'mid', 'inside'];

/** "SF A. Balsys": position first, short name, so chips stay small on a phone. */
function short(p: PlanPlayerDto): string {
  const parts = p.name.split(' ');
  const last = parts.slice(1).join(' ') || p.name;
  return `${p.position} ${parts.length > 1 ? `${parts[0]![0]}. ` : ''}${last}`;
}

function PlanCard({ r }: { r: OpponentReportDto }) {
  const { t } = useI18n();
  const { api, act, toast } = useApp();
  const [plan, setPlan] = useState<GamePlanDto>(r.plan ?? r.suggested);
  useEffect(() => setPlan(r.plan ?? r.suggested), [r]);
  const tac = plan.tactics ?? r.myTactics;
  const sugStop = r.leaders.find((l) => l.id === r.suggested.stopPlayerId);
  const mine = r.myPlayers.slice(0, 8);
  const theirs = r.theirPlayers.slice(0, 8);
  const roles = plan.roles ?? {};
  const matchups = plan.matchups ?? {};
  const roleOf = (id: string): Role => roles[id] ?? { volume: 'normal', zone: 'auto' };
  const setRole = (id: string, role: Role) => setPlan({ ...plan, roles: { ...roles, [id]: role } });
  const setMatchup = (oppId: string, myId: string) => {
    const next = { ...matchups };
    // One defender guards one man: drop his old assignment.
    for (const [k, v] of Object.entries(next)) if (v === myId) delete next[k];
    if (myId) next[oppId] = myId;
    else delete next[oppId];
    setPlan({ ...plan, matchups: next });
  };
  const save = (p: GamePlanDto | null) =>
    act(async () => {
      const res = await api.setGamePlan(p);
      toast(res.ok ? (p ? t('op.saved') : t('op.cleared')) : t(`reason.${res.reason}` as Key));
    });
  const head = (k: Key) => <div style={{ fontSize: 13, fontWeight: 600, margin: '14px 0 6px' }}>{t(k)}</div>;
  const hint = (k: Key) => (
    <div className="small muted" style={{ marginTop: 4 }}>
      {t(k)}
    </div>
  );
  const chips = (list: PlanPlayerDto[], value: string | null | undefined, set: (id: string | null) => void, none: Key, extra?: (p: PlanPlayerDto) => string) => (
    <div className="chips" style={{ flexWrap: 'wrap' }}>
      <button className="chip" aria-pressed={!value} onClick={() => set(null)}>
        {t(none)}
      </button>
      {list.map((p) => (
        <button key={p.id} className="chip" aria-pressed={value === p.id} onClick={() => set(p.id)}>
          {short(p)}
          {extra ? <span className="muted"> · {extra(p)}</span> : null}
        </button>
      ))}
    </div>
  );

  return (
    <>
      <Card title={t('op.plan')} action={r.plan ? <Pill tone="good">{t('op.planSet')}</Pill> : <Pill tone="neutral">{t('op.planAuto')}</Pill>}>
        <p className="small" style={{ margin: 0 }}>
          {t('op.suggestion', {
            stop: sugStop ? t('op.sugStop', { name: sugStop.name }) : t('op.sugNoStop'),
            defend: t(`op.defend.${r.suggested.defend}` as Key).toLowerCase(),
          })}
        </p>
        <p className="small muted" style={{ marginBottom: 0 }}>
          {t('op.planNote')}
        </p>
      </Card>

      <Card title={t('op.offense')}>
        {head('op.focus')}
        {chips(mine, plan.focusPlayerId, (id) => setPlan({ ...plan, focusPlayerId: id }), 'op.coachDecides')}
        {hint('op.focusHint')}

        {head('op.attack')}
        {chips(theirs, plan.attackPlayerId, (id) => setPlan({ ...plan, attackPlayerId: id }), 'op.nobody', (p) => t('op.defShort', { p: p.perimDef, i: p.intDef }))}
        {hint('op.attackHint')}

        {head('op.clutch')}
        {chips(mine, plan.clutchPlayerId, (id) => setPlan({ ...plan, clutchPlayerId: id }), 'op.coachDecides')}
        {hint('op.clutchHint')}

        {head('op.shots')}
        {hint('op.shotsHint')}
        {mine.map((p) => {
          const role = roleOf(p.id);
          const best = (['three', 'mid', 'inside'] as const).reduce((b, z) => (p.pps[z] > p.pps[b] ? z : b), 'three' as 'three' | 'mid' | 'inside');
          return (
            <div key={p.id} style={{ borderTop: '1px solid var(--line2)', paddingTop: 10, marginTop: 10 }}>
              <div style={{ fontWeight: 600 }}>
                <span className="muted" style={{ fontSize: 12, marginRight: 6 }}>{p.position}</span>
                {p.name}
              </div>
              <div className="small muted" style={{ margin: '2px 0 6px' }}>
                {(['three', 'mid', 'inside'] as const).map((z, i) => (
                  <span key={z}>
                    {i > 0 ? ' · ' : ''}
                    {t(`op.zone.${z}` as Key)}{' '}
                    <b className={z === best ? 'good' : undefined}>{p.pps[z].toFixed(2)}</b>
                  </span>
                ))}
              </div>
              <div className="seg" style={{ marginBottom: 6 }}>
                {VOLUMES.map((v) => (
                  <button key={v} aria-pressed={role.volume === v} onClick={() => setRole(p.id, { ...role, volume: v })}>
                    {t(`op.volume.${v}` as Key)}
                  </button>
                ))}
              </div>
              <div className="seg">
                {ZONES.map((z) => (
                  <button key={z} aria-pressed={role.zone === z} onClick={() => setRole(p.id, { ...role, zone: z })}>
                    {t(`op.zoneBtn.${z}` as Key)}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </Card>

      <Card title={t('op.defense')}>
        {head('op.matchups')}
        {hint('op.matchupsHint')}
        {theirs.map((o) => (
          <div key={o.id} style={{ marginTop: 10 }}>
            <div className="small" style={{ marginBottom: 4 }}>
              <b>{short(o)}</b>
              <span className="muted"> · {t('op.offShort', { t: o.three, m: o.mid, i: o.inside })}</span>
            </div>
            <select className="select" value={matchups[o.id] ?? ''} onChange={(e) => setMatchup(o.id, e.target.value)} aria-label={t('op.matchups')}>
              <option value="">{t('op.byPosition')}</option>
              {mine.map((p) => (
                <option key={p.id} value={p.id}>
                  {short(p)} · {t('op.defShort', { p: p.perimDef, i: p.intDef })}
                </option>
              ))}
            </select>
          </div>
        ))}

        {head('op.stop')}
        <div className="chips" style={{ flexWrap: 'wrap' }}>
          <button className="chip" aria-pressed={plan.stopPlayerId === null} onClick={() => setPlan({ ...plan, stopPlayerId: null })}>
            {t('op.stopNone')}
          </button>
          {theirs
            .filter((p) => r.leaders.some((l) => l.id === p.id))
            .map((p) => (
              <button key={p.id} className="chip" aria-pressed={plan.stopPlayerId === p.id} onClick={() => setPlan({ ...plan, stopPlayerId: p.id })}>
                {short(p)}
              </button>
            ))}
        </div>
        {hint('op.stopHint')}

        {head('op.defendTitle')}
        <div className="seg">
          {DEFENDS.map((d) => (
            <button key={d} aria-pressed={plan.defend === d} onClick={() => setPlan({ ...plan, defend: d })}>
              {t(`op.defend.${d}` as Key)}
            </button>
          ))}
        </div>
        {hint(`op.defendHint.${plan.defend}` as Key)}
      </Card>

      <Card title={t('op.gameTactics')}>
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
      </Card>

      <div style={{ position: 'sticky', bottom: 'calc(env(safe-area-inset-bottom) + 72px)', zIndex: 2 }}>
        <button className="btn primary big" style={{ width: '100%', boxShadow: '0 4px 14px rgba(0,0,0,.18)' }} onClick={() => save(plan)}>
          {t('op.savePlan')}
        </button>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button className="btn" style={{ flex: 1 }} onClick={() => setPlan({ ...r.suggested })}>
          {t('op.useSuggestion')}
        </button>
        {r.plan && (
          <button className="btn" style={{ flex: 1 }} onClick={() => save(null)}>
            {t('op.clearPlan')}
          </button>
        )}
      </div>
    </>
  );
}
