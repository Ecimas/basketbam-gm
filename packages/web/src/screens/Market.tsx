import { useState } from 'react';
import { POSITIONS } from '@basketbam/engine';
import { useI18n } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Crest, Loading, Pill, PlayerLine, TopBar } from '../ui/components';
import type { MarketFilter, MarketRow } from '../game/dto';
import { FlagName } from '../ui/Flag';

const FEES = [null, 100_000, 250_000, 500_000, 1_000_000, 2_000_000];
const AGES = [40, 30, 25, 22];

export function MarketScreen() {
  const { t, money } = useI18n();
  const { api, act, open } = useApp();
  const [f, setF] = useState<MarketFilter>({ scope: 'all', position: 'any', maxAge: 40, maxFee: null, sort: 'ovr' });
  const m = useData((a) => a.market(f), [JSON.stringify(f)]);
  const [more, setMore] = useState(false);
  const [shown, setShown] = useState(15);
  const team = useData((a) => a.overview().then((o) => o.team));

  return (
    <>
      {team ? <TopBar team={team} title={t('mk.title')} /> : <TopBar title={t('mk.title')} />}
      <main className="content">
        <div className="full" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="chips" role="group" aria-label="POS">
            <button className="chip" aria-pressed={f.position === 'any' && f.scope === 'all'} onClick={() => setF({ ...f, position: 'any', scope: 'all' })}>
              {t('mk.all')}
            </button>
            <button className="chip" aria-pressed={f.scope === 'freeAgents'} onClick={() => setF({ ...f, scope: f.scope === 'freeAgents' ? 'all' : 'freeAgents' })}>
              🆓 {t('mk.freeAgents')}
            </button>
            {POSITIONS.map((p) => (
              <button key={p} className="chip" aria-pressed={f.position === p} onClick={() => setF({ ...f, position: f.position === p ? 'any' : p })}>
                {p}
              </button>
            ))}
            <button className="chip" aria-pressed={more} onClick={() => setMore(!more)}>
              ⚙ {t('mk.filters')}
            </button>
          </div>
          {more && (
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
          )}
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
          <>
            <div className="small muted full">{m.rows.length === 0 ? t('mk.none') : t('mk.found', { n: m.total, shown: m.rows.length })}</div>
            {m.rows.slice(0, shown).map((r) => (
              <MarketCard key={r.id} r={r} onClick={() => open({ kind: 'player', id: r.id })} />
            ))}
            {m.rows.length > shown && (
              <button className="btn full" onClick={() => setShown(shown + 15)}>
                {t('att.more', { n: Math.min(15, m.rows.length - shown) })}
              </button>
            )}
          </>
        )}
      </main>
    </>
  );
}

function initials(name: string): string {
  return name
    .split(' ')
    .map((x) => x[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

/** One player for sale: face, rating, club, price and a plain-word verdict on the price. */
function MarketCard({ r, onClick }: { r: MarketRow; onClick: () => void }) {
  const { t, money, division } = useI18n();
  const ratio = r.askingFee && r.marketValue > 0 ? r.askingFee / r.marketValue : 1;
  // AI clubs ask 1.1-1.6x value, so only a real bargain gets a word.
  const verdict = r.askingFee !== null && ratio <= 1.15 ? 'good' : null;
  const talent = r.age <= 23 && r.potHi - r.ovr >= 10;
  return (
    <button className="card mcard" onClick={onClick}>
      <div className="mc-face">
        <span className="mc-av" style={r.team ? { background: r.team.colors[0] } : undefined}>
          {initials(r.name)}
        </span>
        <span className="mc-ovr num">{r.ovr}</span>
      </div>
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="name"><FlagName id={r.id} name={r.name} /></div>
        <div className="small muted">
          {r.position} · {t('pl.age', { n: r.age })}
        </div>
        <div className="small muted mc-club">
          {r.team ? (
            <>
              <Crest team={r.team} size={16} />
              <span>
                {r.team.name}
                {r.divisionTier !== null ? ` · ${division(r.divisionTier, 0).replace(/ 1$/, '')}` : ''}
              </span>
            </>
          ) : (
            <Pill tone="good">{t('pl.freeAgent')}</Pill>
          )}
        </div>
        <div className="mc-tags">
          {talent && <span className="tag blue">⭐ {t('mk.talent')}</span>}
          {r.injuryGames > 0 && <span className="tag red">🤕 {r.injuryGames}</span>}
          {r.pendingOffer && <span className="tag blue">{t('pl.offerPending')}</span>}
          {r.onLoan && <span className="tag grey">{t('mk.onLoan')}</span>}
        </div>
      </div>
      <div className="mc-price">
        <div className="num">{r.askingFee ? money(r.askingFee) : t('mk.free')}</div>
        {verdict && <div className={`small v-${verdict}`}>{t(`mk.v.${verdict}`)}</div>}
      </div>
    </button>
  );
}
