import { useState } from 'react';
import { useI18n } from '../i18n';
import { useApp } from '../ui/app-context';
import { Pill, Sheet, Stepper } from '../ui/components';
import type { Decision, SaleInfo } from '../game/dto';

/** Rounded to thousands, like every fee in the game. */
const k = (x: number) => Math.round(x / 1000) * 1000;

/** Green profit / red loss next to the price. */
export function ProfitLine({ profit, label }: { profit: number; label?: string }) {
  const { t, money } = useI18n();
  const up = profit >= 0;
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
      <span style={{ fontWeight: 600 }}>{label ?? (up ? t('so.profit') : t('so.loss'))}</span>
      <span style={{ fontWeight: 800, fontSize: 17, color: up ? 'var(--green)' : '#dc2626' }}>
        {up ? '+' : '−'}
        {money(Math.abs(profit))} {up ? '▲' : '▼'}
      </span>
    </div>
  );
}

/** What I paid, his market value and the profit or loss at this fee. */
export function SaleFacts({ s, fee }: { s: SaleInfo; fee: number }) {
  const { t, money } = useI18n();
  const paidText =
    s.how === 'transfer' || s.how === 'trade'
      ? t('so.paidFee', { fee: money(s.paid) })
      : t(s.how === 'freeAgent' ? 'so.paidFree' : s.how === 'academy' ? 'so.paidAcademy' : 'so.paidStart');
  const vsValue = fee - s.marketValue;
  return (
    <div className="panel small" style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <span className="muted">{t('so.paid')}</span>
        <span style={{ fontWeight: 600, textAlign: 'right' }}>
          {paidText}
          {s.season > 0 && <span className="muted"> · {t('so.season', { n: s.season })}</span>}
        </span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <span className="muted">{t('so.value')}</span>
        <span style={{ fontWeight: 600 }}>
          {money(s.marketValue)}{' '}
          <span style={{ color: vsValue >= 0 ? 'var(--green)' : '#dc2626', fontWeight: 500 }}>
            ({vsValue >= 0 ? t('so.aboveValue', { n: money(vsValue) }) : t('so.belowValue', { n: money(-vsValue) })})
          </span>
        </span>
      </div>
      <div style={{ borderTop: '1px solid var(--line2)', paddingTop: 4 }}>
        <ProfitLine profit={fee - s.paid} />
      </div>
    </div>
  );
}

/**
 * An offer for my player (or the owner's asking price for a player I bid for):
 * facts, then Atmesti / Derėtis / Priimti.
 */
export function OfferDecision({ d, onOpen }: { d: Decision; onOpen: () => void }) {
  const { t, money } = useI18n();
  const { api, act, toast } = useApp();
  const [haggle, setHaggle] = useState(false);
  const fee = d.fee ?? 0;
  const s = d.sale;
  const counter = d.kind === 'humanCounter';
  const human = d.kind === 'humanOffer' || counter;
  const canHaggle = !d.loan && !s?.waiting && !(s?.final && !human);
  const respond = (accept: boolean) =>
    act(async () => {
      const r = human ? await api.respondHumanOffer(d.id, accept) : await api.respondIncoming(d.id, accept);
      if (!r.ok) toast(t(`reason.${r.reason}` as never));
      else if (accept && !d.loan) toast(t('so.sold', { fee: money(fee) }));
    });
  const params = { team: d.teamName ?? '', fee: money(fee), player: d.playerName };
  const pill = counter ? t('so.counterPill') : d.kind === 'humanOffer' ? t('dec.human') : d.loan ? t('dec.loanReq') : t('dec.incoming');
  return (
    <div className="row" style={{ cursor: 'default', flexWrap: 'wrap' }}>
      <div className="grow" style={{ minWidth: 0 }}>
        <div role="button" tabIndex={0} onClick={onOpen} style={{ cursor: 'pointer' }}>
          <Pill tone="warn">{pill}</Pill>
          <div style={{ marginTop: 4 }}>
            {counter ? t('so.counterText', { ...params, mine: money(d.myFee ?? 0) }) : d.loan ? t('dec.loanText', params) : t('dec.incomingText', params)}
            {d.loan && d.minMinutes ? ` ${t('dec.loanMin', { n: d.minMinutes })}` : ''}
          </div>
        </div>
        {s && <SaleFacts s={s} fee={fee} />}
        {s?.asked && !s.waiting && (
          <div className="small" style={{ marginTop: 6 }}>
            {t('so.youAsked', { fee: money(s.asked) })} {s.final ? <strong>{t('so.finalOffer')}</strong> : t('so.theyRaised')}
          </div>
        )}
        {s?.waiting && <div className="small" style={{ marginTop: 6, fontWeight: 600 }}>⏳ {t('so.waiting', { fee: money(s.asked ?? 0) })}</div>}
        <div className="small" style={{ color: 'var(--accent)', fontWeight: 600, marginTop: 4 }}>
          {d.expiresInDays && d.expiresInDays > 1 ? t('dec.incomingDays', { n: d.expiresInDays }) : t('dec.incomingToday')}
        </div>
      </div>
      {!s?.waiting && (
        <div style={{ display: 'flex', gap: 8, width: '100%' }}>
          <button className="btn" style={{ flex: 1, padding: '12px 4px' }} onClick={() => respond(false)}>
            {t('reject')}
          </button>
          {canHaggle && (
            <button className="btn" style={{ flex: 1, padding: '12px 4px', fontWeight: 700 }} onClick={() => setHaggle(true)}>
              💬 {t('so.haggle')}
            </button>
          )}
          <button className="btn primary" style={{ flex: 1, padding: '12px 4px' }} onClick={() => respond(true)}>
            {t('accept')}
          </button>
        </div>
      )}
      {haggle && <HaggleSheet d={d} onClose={() => setHaggle(false)} />}
    </div>
  );
}

/** Name my own price. */
function HaggleSheet({ d, onClose }: { d: Decision; onClose: () => void }) {
  const { t, money } = useI18n();
  const { api, act, toast } = useApp();
  const fee = d.fee ?? 0;
  const s = d.sale;
  const buyer = d.kind === 'humanCounter';
  // Seller: start a little above the bid (or at his value); buyer: halfway to the asking price.
  const start = buyer ? k((fee + (d.myFee ?? 0)) / 2) : k(Math.max(fee * 1.15, s?.marketValue ?? 0, fee + 1000));
  const [price, setPrice] = useState(start);
  const step = Math.max(1000, k(fee * 0.05));
  const lo = buyer ? (d.myFee ?? 0) + 1000 : fee + 1000;
  const send = () =>
    act(async () => {
      const r = await api.counterOffer(d.id, price);
      onClose();
      if (!r.ok) return toast(r.reason === 'playerRefused' ? t('so.res.refused', { player: d.playerName }) : t(`reason.${r.reason}` as never));
      toast(t(`so.res.${r.message ?? 'sent'}` as never, { team: d.teamName ?? '', fee: money(price) }));
    });
  const ok = buyer ? price > (d.myFee ?? 0) && price < fee : price > fee;
  return (
    <Sheet onClose={onClose} label={t('so.haggleTitle')}>
      <h2 style={{ margin: '0 0 4px' }}>{buyer ? t('so.haggleTitleBuyer') : t('so.haggleTitle')}</h2>
      <p className="small muted" style={{ marginTop: 0 }}>
        {buyer ? t('so.haggleHintBuyer', { team: d.teamName ?? '', fee: money(fee), mine: money(d.myFee ?? 0) }) : t('so.haggleHint', { team: d.teamName ?? '', fee: money(fee), player: d.playerName })}
      </p>
      <Stepper value={price} onChange={(v) => setPrice(Math.max(lo, v))} step={step} min={lo} unit="€" label={t('so.yourPrice')} />
      {!buyer && (
        <div className="chips" style={{ margin: '10px 0' }}>
          {[1.1, 1.2, 1.35].map((x) => (
            <button key={x} className="chip" aria-pressed={price === k(fee * x)} onClick={() => setPrice(k(fee * x))}>
              +{Math.round((x - 1) * 100)}%
            </button>
          ))}
          {s && s.marketValue > fee && (
            <button className="chip" aria-pressed={price === k(s.marketValue)} onClick={() => setPrice(k(s.marketValue))}>
              {t('so.chipValue')}
            </button>
          )}
        </div>
      )}
      {s && (
        <div className="panel small" style={{ margin: '10px 0' }}>
          <ProfitLine profit={price - s.paid} label={price - s.paid >= 0 ? t('so.profitAt') : t('so.lossAt')} />
          <div className="muted" style={{ marginTop: 2 }}>{t('so.vsOffer', { n: money(price - fee) })}</div>
        </div>
      )}
      {!buyer && d.kind === 'incoming' && <p className="small muted">{t('so.aiHint')}</p>}
      <button className="btn primary big" style={{ width: '100%' }} disabled={!ok} onClick={send}>
        {t('so.send', { fee: money(price) })}
      </button>
    </Sheet>
  );
}
