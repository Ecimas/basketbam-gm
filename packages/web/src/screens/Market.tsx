import { useState } from 'react';
import { POSITIONS } from '@basketbam/engine';
import { useI18n } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Crest, Loading, Pill, PlayerLine, TopBar, ValueDelta } from '../ui/components';
import type { MarketFilter } from '../game/dto';

const FEES = [null, 100_000, 250_000, 500_000, 1_000_000, 2_000_000];
const AGES = [40, 30, 25, 22];

export function MarketScreen() {
  const { t, money, division } = useI18n();
  const { api, act, open } = useApp();
  const [f, setF] = useState<MarketFilter>({ scope: 'all', position: 'any', maxAge: 40, maxFee: null, sort: 'ovr' });
  const m = useData((a) => a.market(f), [JSON.stringify(f)]);
  const team = useData((a) => a.overview().then((o) => o.team));

  return (
    <>
      {team ? <TopBar team={team} title={t('mk.title')} /> : <TopBar title={t('mk.title')} />}
      <main className="content">
        <button className="btn full" onClick={() => open({ kind: 'page', page: 'scout' })}>
          🔍 {t('sc.marketLink')}
        </button>
        <div className="full" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="seg">
            {(['all', 'freeAgents'] as const).map((s) => (
              <button key={s} aria-pressed={f.scope === s} onClick={() => setF({ ...f, scope: s })}>
                {s === 'all' ? t('mk.all') : t('mk.freeAgents')}
              </button>
            ))}
          </div>
          <div className="chips" role="group" aria-label="POS">
            <button className="chip" aria-pressed={f.position === 'any'} onClick={() => setF({ ...f, position: 'any' })}>
              {t('mk.anyPos')}
            </button>
            {POSITIONS.map((p) => (
              <button key={p} className="chip" aria-pressed={f.position === p} onClick={() => setF({ ...f, position: p })}>
                {p}
              </button>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
            <select className="select" aria-label={t('mk.maxFee')} value={f.maxFee ?? ''} onChange={(e) => setF({ ...f, maxFee: e.target.value ? Number(e.target.value) : null })}>
              {FEES.map((v) => (
                <option key={v ?? 'any'} value={v ?? ''}>
                  {v === null ? t('mk.fee') : `≤ ${money(v)}`}
                </option>
              ))}
            </select>
            <select className="select" aria-label="Age" value={f.maxAge} onChange={(e) => setF({ ...f, maxAge: Number(e.target.value) })}>
              {AGES.map((a) => (
                <option key={a} value={a}>
                  {a === 40 ? t('mk.sort.age') : t('mk.maxAge', { n: a })}
                </option>
              ))}
            </select>
            <select className="select" aria-label={t('mk.sort')} value={f.sort} onChange={(e) => setF({ ...f, sort: e.target.value as MarketFilter['sort'] })}>
              {(['ovr', 'pot', 'price', 'age'] as const).map((s) => (
                <option key={s} value={s}>
                  ↓ {t(`mk.sort.${s}`)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {m && m.myOffers.length > 0 && (
          <Card title={t('mk.myOffers')} tight action={<span className="small muted">{t('mk.myOffersHint')}</span>}>
            {m.myOffers.map((o) => (
              <PlayerLine
                key={o.id}
                p={o.player}
                onClick={() => open({ kind: 'player', id: o.player.id })}
                extra={<Pill tone="info">{money(o.fee)} · {money(o.salary)}</Pill>}
                right={
                  <span
                    role="button"
                    tabIndex={0}
                    className="linkbtn"
                    onClick={(e) => {
                      e.stopPropagation();
                      void act(() => api.cancelOffer(o.id));
                    }}
                  >
                    {t('mk.withdraw')}
                  </span>
                }
              />
            ))}
          </Card>
        )}

        {!m ? (
          <Loading />
        ) : (
          <Card tight className="full">
            <div className="small muted" style={{ paddingBottom: 6 }}>
              {m.rows.length === 0 ? t('mk.none') : t('mk.found', { n: m.total, shown: m.rows.length })}
            </div>
            {m.rows.map((r) => (
              <PlayerLine
                key={r.id}
                p={{ ...r, salary: 0 }}
                onClick={() => open({ kind: 'player', id: r.id })}
                extra={
                  <>
                    {r.team ? (
                      <span className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Crest team={r.team} size={16} />
                        {r.team.name} · {r.divisionTier !== null ? division(r.divisionTier, 0).replace(/ 1$/, '') : ''}
                      </span>
                    ) : (
                      <Pill tone="good">{t('pl.freeAgent')}</Pill>
                    )}
                    {r.pendingOffer && <Pill tone="info">{t('pl.offerPending')}</Pill>}
                  </>
                }
                right={
                  <div style={{ textAlign: 'right', flex: 'none' }}>
                    <div className="num" style={{ fontSize: 18, fontWeight: 700 }}>
                      {r.askingFee ? money(r.askingFee) : t('mk.free')}
                    </div>
                    <div className="small muted">{t('mk.wants', { salary: money(r.salaryDemand) })}</div>
                    <div className="small muted">
                      {t('mk.value', { value: money(r.marketValue) })} <ValueDelta d={r.valueDelta} size={11} />
                    </div>
                  </div>
                }
              />
            ))}
          </Card>
        )}
      </main>
    </>
  );
}
