import { useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Crest, Loading, Pill, TopBar } from '../ui/components';
import type { NegotiationDto, OfferAttemptDto } from '../game/dto';
import { FlagName } from '../ui/Flag';
import { ProfitLine } from './SaleOffer';

const STATUS_TONE: Record<OfferAttemptDto['status'], 'good' | 'info' | 'bad' | 'warn' | 'neutral'> = {
  pending: 'info',
  accepted: 'good',
  rejected: 'bad',
  withdrawn: 'neutral',
  expired: 'warn',
};

/** Rinka > Pasiūlymai: every offer made, why it failed and what would work now. */
export function NegotiationsPage() {
  const { t } = useI18n();
  const d = useData((a) => a.negotiations());
  return (
    <>
      <TopBar title={t('sec.offers')} />
      <main className="content">
        {!d ? (
          <Loading />
        ) : d.items.length === 0 ? (
          <div className="card small muted full">{t('ng.empty')}</div>
        ) : (
          <>
            <div className="small muted full">{t('ng.hint')}</div>
            {d.items.map((n) => (
              <NegotiationCard key={n.playerId} n={n} />
            ))}
          </>
        )}
      </main>
    </>
  );
}

function Terms({ a }: { a: OfferAttemptDto }) {
  const { t, money } = useI18n();
  if (a.kind === 'sale') return <>{t('ng.termsSale', { team: a.clubName ?? '?', fee: money(a.fee) })}</>;
  if (a.kind === 'loan') return <>{t('ng.termsLoan', { fee: money(a.fee) })}</>;
  if (a.fee > 0) return <>{t('ng.termsFee', { fee: money(a.fee), salary: money(a.salary), years: a.years })}</>;
  return <>{t('ng.terms', { salary: money(a.salary), years: a.years })}</>;
}

/** Plain-word reasons why an offer failed. */
function whyLines(a: OfferAttemptDto, t: (k: Key, p?: Record<string, string | number>) => string, money: (x: number) => string): string[] {
  if (a.status !== 'rejected') return [];
  if (a.reason === 'playerRefused' && a.why.length) return a.why.map((w) => t(`ng.why.${w}` as Key));
  if (a.reason === 'feeTooLow') return [a.askingFee ? t('ng.r.feeTooLow', { fee: money(a.askingFee) }) : t('ng.r.feeTooLowNoFee')];
  if (a.reason === 'notForSale' || a.reason === 'ownerDeclined' || a.reason === 'humanOwner' || a.reason === 'declinedByMe' || a.reason === 'walkedAway' || a.reason === 'buyerDeclined') return [t(`ng.r.${a.reason}` as Key)];
  const r = t(`reason.${a.reason ?? 'playerRefused'}` as Key);
  return [r.charAt(0).toUpperCase() + r.slice(1) + '.'];
}

/** The back-and-forth on a bid for my player, and the profit at the latest fee. */
function SaleSteps({ a }: { a: OfferAttemptDto }) {
  const { t, money } = useI18n();
  return (
    <div className="panel small" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {a.steps.length > 1 && (
        <div>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>{t('ng.steps')}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            {a.steps.map((x, i) => (
              <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                {i > 0 && <span className="muted">→</span>}
                <Pill tone={x.by === 'me' ? 'info' : 'neutral'}>{x.by === 'me' ? t('ng.stepMe', { fee: money(x.fee) }) : t('ng.stepThem', { team: a.clubName ?? '?', fee: money(x.fee) })}</Pill>
              </span>
            ))}
          </div>
        </div>
      )}
      {a.paid !== null && (
        <>
          <div className="muted">
            {t('so.paid')}: {money(a.paid)}
          </div>
          <ProfitLine profit={a.fee - a.paid} />
        </>
      )}
    </div>
  );
}

function Line({ ok, children }: { ok: boolean | null; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '3px 0' }}>
      <span aria-hidden="true" style={{ width: 18, textAlign: 'center', color: ok === null ? 'var(--muted)' : ok ? 'var(--green)' : '#dc2626', fontWeight: 700 }}>
        {ok === null ? '•' : ok ? '✓' : '✗'}
      </span>
      <span className="grow">{children}</span>
    </div>
  );
}

function NegotiationCard({ n }: { n: NegotiationDto }) {
  const { t, money } = useI18n();
  const { open } = useApp();
  const [showOld, setShowOld] = useState(false);
  const last = n.attempts[0]!;
  const why = whyLines(last, t, money);
  const p = n.player;
  const done = last.status === 'accepted';
  const sale = last.kind === 'sale';
  const w = done || sale ? null : n.wishes;

  const offerAgain = () => {
    const x = n.next;
    if (!x) return;
    if (x.kind === 'extension') open({ kind: 'extend', playerId: n.playerId, salary: x.salary, years: x.years });
    else open({ kind: 'offer', playerId: n.playerId, fee: x.fee, salary: x.salary, years: x.years, loan: x.kind === 'loan' });
  };

  return (
    <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <button className="row" style={{ padding: 0, border: 0 }} onClick={() => p && open({ kind: 'player', id: n.playerId })}>
        <div className="ovr">
          <b>{p?.ovr ?? '–'}</b>
          <span>OVR</span>
        </div>
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="name"><FlagName id={n.playerId} name={n.playerName} /></div>
          <div className="small muted" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {p ? `${p.position} · ${t('pl.age', { n: p.age })}` : t('ng.gone')}
            {p?.team && !n.own && (
              <>
                <Crest team={p.team} size={16} />
                <span>{p.team.name}</span>
              </>
            )}
          </div>
        </div>
        <Pill tone={STATUS_TONE[last.status]}>{t(sale && last.status === 'accepted' ? 'ng.st.sold' : sale && last.status === 'pending' ? 'ng.st.yourTurn' : (`ng.st.${last.status}` as Key))}</Pill>
      </button>

      <div className="small">
        <strong>{t(`ng.kind.${last.kind}` as Key)}</strong> · <Terms a={last} />
        <div className="muted">{t('ng.when', { season: last.season, round: last.round + 1 })}</div>
      </div>

      {sale && <SaleSteps a={last} />}

      {why.length > 0 && (
        <div className="panel small" style={{ borderLeft: '3px solid #dc2626' }}>
          <div style={{ fontWeight: 600, marginBottom: 2 }}>{t('ng.whyTitle')}</div>
          {why.map((x) => (
            <Line key={x} ok={false}>
              {x}
            </Line>
          ))}
        </div>
      )}
      {last.status === 'pending' && !sale && <div className="small muted">{t('ng.pendingNote')}</div>}

      {w && (
        <div className="panel small">
          <div style={{ fontWeight: 600, marginBottom: 2 }}>{n.own ? t('ng.wantsTitleOwn') : t('ng.wantsTitle')}</div>
          <Line ok={null}>💶 {t('ng.w.salary', { lo: money(w.salaryLo), hi: money(w.salaryHi) })}</Line>
          <Line ok={null}>📝 {t('ng.w.years', { n: w.years })}</Line>
          <Line ok={w.roleOk}>{w.betterPlayers === 0 ? t('ng.w.roleTop') : w.roleOk ? t('ng.w.roleOk', { n: w.betterPlayers }) : t('ng.w.roleBad', { n: w.betterPlayers })}</Line>
          {w.wantsWinner && <Line ok={w.winnerOk}>{w.winnerOk ? t('ng.w.winnerOk') : t('ng.w.winnerBad')}</Line>}
          {!n.own && <div className="muted" style={{ marginTop: 4, fontSize: 12 }}>{t('ng.w.scout')}</div>}
        </div>
      )}

      {!done && !sale && n.club && n.club.stance !== 'freeAgent' && (
        <div className="panel small">
          <div style={{ fontWeight: 600, marginBottom: 2 }}>{t('ng.clubTitle', { club: n.club.name })}</div>
          <Line ok={null}>{t(`ng.c.${n.club.stance}` as Key)}</Line>
          {n.club.askingFee !== null && n.club.askingFee > 0 && <Line ok={null}>🏷️ {t('ng.c.ask', { fee: money(n.club.askingFee) })}</Line>}
          {n.club.loanFee !== null && last.kind === 'loan' && <Line ok={null}>🔁 {t('ng.c.askLoan', { fee: money(n.club.loanFee) })}</Line>}
        </div>
      )}

      {n.next && !n.pending && (
        <div>
          <div className="small muted" style={{ marginBottom: 6 }}>
            {t('ng.nextTitle')}:{' '}
            <Terms a={{ ...last, kind: n.next.kind, fee: n.next.fee, salary: n.next.salary, years: n.next.years }} />
          </div>
          <button className="btn primary big" style={{ width: '100%' }} onClick={offerAgain}>
            {n.next.kind === 'extension' ? t('ng.nextExt') : t('ng.next')}
          </button>
        </div>
      )}

      {n.attempts.length > 1 && (
        <div className="small">
          <button className="linkbtn" onClick={() => setShowOld(!showOld)} aria-expanded={showOld}>
            {showOld ? '▾' : '▸'} {t('ng.history', { n: n.attempts.length - 1 })}
          </button>
          {showOld &&
            n.attempts.slice(1).map((a) => (
              <div key={a.id} style={{ borderTop: '1px solid var(--line2)', padding: '6px 0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span>
                    {t(`ng.kind.${a.kind}` as Key)} · <Terms a={a} />
                  </span>
                  <Pill tone={STATUS_TONE[a.status]}>{t(`ng.st.${a.status}` as Key)}</Pill>
                </div>
                <div className="muted">
                  {t('ng.when', { season: a.season, round: a.round + 1 })}
                  {whyLines(a, t, money).length > 0 && ` · ${whyLines(a, t, money).join(' ')}`}
                </div>
              </div>
            ))}
        </div>
      )}
    </section>
  );
}
