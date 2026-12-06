import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { BudgetBar, Card, Loading, TopBar } from '../ui/components';
import type { DepthDto, DepthInput, RosterDto, RosterRow } from '../game/dto';
import { SLOTS, slotDistance } from '../ui/RosterLine';
import { FlagName } from '../ui/Flag';

type Fatigue = DepthInput['fatigue'];
type Fouls = DepthInput['fouls'];
const RANKS = [0, 1, 2] as const;
const FATIGUE: Fatigue[] = ['early', 'normal', 'late'];
const FOULS: Fouls[] = ['careful', 'normal', 'risky'];

/** Distinct players in a chart: starters first, then 2nd and 3rd in line. */
function chartPlayers(chart: string[][]): string[] {
  const out: string[] = [];
  for (const r of RANKS) for (const l of chart) if (l[r] && !out.includes(l[r]!)) out.push(l[r]!);
  return out;
}

/** What is wrong with a chart (the same checks the game makes), or null. */
function problem(d: DepthInput, max: number, total: number, name: (id: string) => string, t: ReturnType<typeof useI18n>['t']): string | null {
  const starters = d.chart.map((l) => l[0]);
  if (starters.some((s) => !s)) return t('dp.err.depthNoStarter');
  const twice = starters.find((s, i) => starters.indexOf(s) !== i);
  if (twice) return t('dp.err.depthStarterTwice', { player: name(twice) });
  const n = chartPlayers(d.chart).length;
  if (n > max) return t('dp.err.depthTooMany', { n, max });
  const used = Object.values(d.minutes).reduce((s, v) => s + v, 0);
  if (used > total) return t('dp.err.depthMinutes', { used, total });
  return null;
}

/**
 * Depth chart: for each position who starts, who comes in second and third,
 * minutes per player and how the coach handles fatigue and fouls. Every change
 * is saved at once (when it is valid).
 */
export function DepthPage() {
  const { t } = useI18n();
  const { close } = useApp();
  const r = useData((a) => a.roster());
  return (
    <>
      <TopBar title={t('dp.title')} sub={t('dp.sub')} onBack={close} />
      <main className="content">{!r ? <Loading /> : <DepthEditor r={r} />}</main>
    </>
  );
}

function DepthEditor({ r }: { r: RosterDto }) {
  const { t, num } = useI18n();
  const { api, act, toast } = useApp();
  const [d, setD] = useState<DepthInput>(() => fromDto(r.depth));
  const [auto, setAuto] = useState(r.depth.auto);
  useEffect(() => {
    setD(fromDto(r.depth));
    setAuto(r.depth.auto);
  }, [r.depth]);

  const byId = useMemo(() => new Map(r.rotation.map((p) => [p.id, p])), [r.rotation]);
  const name = (id: string) => byId.get(id)?.name ?? '?';
  const why = problem(d, r.depth.maxPlayers, r.depth.teamMinutes, name, t);

  const save = (next: DepthInput) => {
    setD(next);
    if (problem(next, r.depth.maxPlayers, r.depth.teamMinutes, name, t)) return;
    void act(async () => {
      const res = await api.setDepth(next);
      if (!res.ok) toast(t(`reason.${res.reason}` as never));
      else setAuto(false);
    });
  };

  const setSlot = (pos: number, rank: number, id: string) => {
    const chart = d.chart.map((l) => [...l]);
    const list = chart[pos]!;
    const old = list[rank];
    const at = id ? list.indexOf(id) : -1;
    if (at >= 0 && at !== rank && old) list[at] = old; // already in this position: swap places
    else if (at >= 0 && at !== rank) list.splice(at, 1);
    if (id) list[rank] = id;
    else list.splice(rank, 1);
    chart[pos] = list.filter(Boolean).slice(0, 3);
    save({ ...d, chart });
  };

  const setMinutes = (id: string, v: number | null) => {
    const minutes = { ...d.minutes };
    if (v === null) delete minutes[id];
    else minutes[id] = Math.max(0, Math.min(40, v));
    save({ ...d, minutes });
  };

  const players = chartPlayers(d.chart);
  const used = Object.values(d.minutes).reduce((s, v) => s + v, 0);
  const warnings: string[] = [];
  d.chart.forEach((l, i) =>
    l.forEach((id) => {
      const p = byId.get(id);
      if (!p) return;
      if (p.injuryGames > 0 && !warnings.includes(t('dp.injured', { player: p.name }))) warnings.push(t('dp.injured', { player: p.name }));
      if (slotDistance(p.position, SLOTS[i]!) >= 2) warnings.push(t('dp.far', { player: p.name, slot: t(`ro.posName.${SLOTS[i]!}`).toLowerCase() }));
    }),
  );

  const option = (p: RosterRow, slot: (typeof SLOTS)[number]) => {
    const dist = slotDistance(p.position, slot);
    const bits = [`${p.ovr} ${p.name} (${p.position})`];
    if (dist === 1) bits.push(t('dp.optNear'));
    if (dist >= 2) bits.push(t('dp.optFar'));
    if (p.injuryGames > 0) bits.push(t('dp.optInjured'));
    return bits.join(' · ');
  };

  return (
    <>
      <div className={`small full ${why ? 'bad' : 'muted'}`} role="status" style={{ margin: 0 }}>
        {why ? t('dp.notSaved', { why }) : auto ? t('dp.autoNote') : `✓ ${t('dp.saved')} · ${t('dp.mineNote')}`}
      </div>
      <details className="posinfo full" open={auto}>
        <summary>{t('dp.title')}?</summary>
        <p className="small" style={{ margin: '6px 0' }}>{t('dp.intro')}</p>
      </details>

      {SLOTS.map((slot, i) => (
        <Card key={slot} title={`${t(`ro.posName.${slot}`)} · ${slot}`}>
          {RANKS.map((rank) => {
            const id = d.chart[i]?.[rank] ?? '';
            const p = id ? byId.get(id) : undefined;
            const dist = p ? slotDistance(p.position, slot) : 0;
            const disabled = rank > 0 && !d.chart[i]?.[rank - 1];
            return (
              <div key={rank} className="dp-row">
                <label className="small dp-rank" htmlFor={`dp-${slot}-${rank}`}>
                  {t(`dp.rank${rank + 1}` as never)}
                </label>
                <select
                  id={`dp-${slot}-${rank}`}
                  className={`input dp-sel${dist >= 2 ? ' far' : dist === 1 ? ' near' : ''}`}
                  value={id}
                  disabled={disabled}
                  onChange={(e) => setSlot(i, rank, e.target.value)}
                >
                  {rank > 0 && <option value="">{t('dp.none')}</option>}
                  {r.rotation.map((q) => (
                    <option key={q.id} value={q.id}>
                      {option(q, slot)}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
        </Card>
      ))}

      {warnings.length > 0 && (
        <Card className="full remind">
          {warnings.map((w) => (
            <p key={w} className="small" style={{ margin: '0 0 4px' }}>
              {w}
            </p>
          ))}
        </Card>
      )}

      <Card title={t('dp.minTitle')} className="full" tight>
        <div className="small num" style={{ margin: '4px 0' }}>
          <b>{t('dp.minUsed', { used, total: r.depth.teamMinutes })}</b>
        </div>
        <BudgetBar used={used} budget={r.depth.teamMinutes} />
        <p className="small muted" style={{ margin: '6px 0' }}>{t('dp.minHint')}</p>
        {players.map((id) => {
          const p = byId.get(id);
          if (!p) return null;
          const v = d.minutes[id];
          const places = d.chart
            .map((l, i) => (l.includes(id) ? t('dp.place', { pos: t(`dp.short.${SLOTS[i]!}` as never), rank: l.indexOf(id) + 1 }) : ''))
            .filter(Boolean)
            .join(', ');
          const suggest = Math.round(p.gp > 0 ? p.mpg : 15);
          return (
            <div key={id} className="dp-min">
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="name"><FlagName id={id} name={p.name} /></div>
                <div className="small muted">
                  {places} · {p.gp > 0 ? t('dp.season', { n: num(p.mpg, 1) }) : t('dp.seasonNone')}
                </div>
              </div>
              {v === undefined ? (
                <button className="btn dp-coach" onClick={() => setMinutes(id, suggest)} aria-label={`${p.name}: ${t('dp.setMin')}`}>
                  {t('dp.coach')} ✎
                </button>
              ) : (
                <div className="dp-step">
                  <button className="iconbtn" aria-label={`${p.name} −2`} onClick={() => setMinutes(id, v - 2)}>
                    −
                  </button>
                  <div className="num dp-val">
                    <b>{v}</b>
                    <span className="small muted"> min</span>
                  </div>
                  <button className="iconbtn" aria-label={`${p.name} +2`} onClick={() => setMinutes(id, v + 2)}>
                    +
                  </button>
                  <button className="linkbtn small" onClick={() => setMinutes(id, null)}>
                    {t('dp.coach')}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </Card>

      <Card title={t('dp.rulesTitle')} className="full">
        <div className="small" style={{ fontWeight: 600, margin: '0 0 4px' }}>{t('dp.fatigue')}</div>
        <div className="seg">
          {FATIGUE.map((f) => (
            <button key={f} aria-pressed={d.fatigue === f} onClick={() => save({ ...d, fatigue: f })}>
              {t(`dp.fatigue.${f}`)}
            </button>
          ))}
        </div>
        <p className="small muted" style={{ margin: '6px 0 12px' }}>{t(`dp.fatigueInfo.${d.fatigue}`)}</p>
        <div className="small" style={{ fontWeight: 600, margin: '0 0 4px' }}>{t('dp.fouls')}</div>
        <div className="seg">
          {FOULS.map((f) => (
            <button key={f} aria-pressed={d.fouls === f} onClick={() => save({ ...d, fouls: f })}>
              {t(`dp.fouls.${f}`)}
            </button>
          ))}
        </div>
        <p className="small muted" style={{ margin: '6px 0 0' }}>{t(`dp.foulsInfo.${d.fouls}`)}</p>
      </Card>

      {!auto && (
        <div className="full">
          <button
            className="btn"
            style={{ width: '100%' }}
            onClick={() =>
              act(async () => {
                await api.autoLineup();
              })
            }
          >
            {t('dp.reset')}
          </button>
          <p className="small muted" style={{ margin: '6px 0 0' }}>{t('dp.resetHint')}</p>
        </div>
      )}
    </>
  );
}

function fromDto(d: DepthDto): DepthInput {
  return { chart: d.chart.map((l) => [...l]), minutes: { ...d.minutes }, fatigue: d.fatigue, fouls: d.fouls };
}

/** Short view for the roster screen: each position's line, and a button to the full chart. */
export function DepthSummary({ r }: { r: RosterDto }) {
  const { t } = useI18n();
  const { open } = useApp();
  const byId = new Map(r.rotation.map((p) => [p.id, p]));
  return (
    <Card title={t('dp.card')} className="full">
      {SLOTS.map((slot, i) => (
        <div key={slot} className="dp-sum">
          <span className="num dp-pos">{slot}</span>
          <span className="small">
            {(r.depth.chart[i] ?? []).map((id, k) => {
              const p = byId.get(id);
              const m = r.depth.minutes[id];
              return (
                <span key={id} className={p && slotDistance(p.position, slot) >= 2 ? 'bad' : undefined}>
                  {k > 0 && <span className="muted"> → </span>}
                  {k === 0 ? <b>{p?.name ?? '?'}</b> : (p?.name ?? '?')}
                  {m !== undefined && <span className="muted"> ({m}′)</span>}
                </span>
              );
            })}
          </span>
        </div>
      ))}
      <p className="small muted" style={{ margin: '6px 0 8px' }}>{r.depth.auto ? t('dp.autoNote') : t('dp.mineNote')}</p>
      <button className="btn primary" style={{ width: '100%' }} onClick={() => open({ kind: 'page', page: 'depth' })}>
        {t('dp.open')}
      </button>
    </Card>
  );
}
