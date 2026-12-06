import { useEffect, useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Loading, Stepper, TopBar } from '../ui/components';
import type { ActionResult, SponsorDto } from '../game/dto';
import { ArenaArt } from '../ui/Arena';

function useRun() {
  const { t } = useI18n();
  const { act, toast } = useApp();
  return (fn: () => Promise<ActionResult>, ok?: string) =>
    act(async () => {
      const r = await fn();
      if (!r.ok) toast(t(`reason.${r.reason}` as Key));
      else if (ok) toast(ok);
    });
}

function SponsorLine({ s, action }: { s: SponsorDto; action?: React.ReactNode }) {
  const { t, money } = useI18n();
  return (
    <div className="row" style={{ cursor: 'default' }}>
      <div className="grow">
        <div className="name">{s.company}</div>
        <div className="small muted">
          {t(`slot.${s.slot}` as Key)} · {money(s.fixed)}/{t('club.perSeason')} · {t('club.bonus', { bonus: money(s.bonus), goal: t(`goal.${s.bonusGoal}` as Key) })}
          {s.yearsLeft > 0 && <> · {t('club.yearsLeft', { n: s.yearsLeft })}</>}
        </div>
      </div>
      {action}
    </div>
  );
}

type Tile = 'arena' | 'tickets' | 'sponsors' | 'academy' | 'fans' | 'wages';

const MONEY_COLORS = ['#1d4ed8', '#f59e0b', '#16a34a', '#a855f7', '#0891b2', '#e11d48', '#64748b', '#84cc16'];

/** Season money split as one coloured bar with a legend (biggest first). */
function MoneyBar({ title, rows }: { title: string; rows: Record<string, number> }) {
  const { t, money } = useI18n();
  const list = Object.entries(rows)
    .map(([k, v]) => [k, Math.abs(v)] as const)
    .filter(([, v]) => Math.round(v) !== 0)
    .sort((a, b) => b[1] - a[1]);
  const total = list.reduce((x, [, v]) => x + v, 0);
  if (total === 0) return null;
  const label = (k: string) => {
    const key = `fin.${k}` as Key;
    return t(key) === key ? k : t(key);
  };
  return (
    <div style={{ marginTop: 12 }}>
      <div className="small muted">{title}</div>
      <div className="mbar" role="img" aria-label={list.map(([k, v]) => `${label(k)} ${money(v)}`).join(', ')}>
        {list.map(([k, v], i) => (
          <i key={k} style={{ width: `${(v / total) * 100}%`, background: MONEY_COLORS[i % MONEY_COLORS.length] }} />
        ))}
      </div>
      <div className="mlegend">
        {list.map(([k, v], i) => (
          <span key={k}>
            <i style={{ background: MONEY_COLORS[i % MONEY_COLORS.length] }} />
            {label(k)} <b>{money(v)}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

export function ClubScreen() {
  const { t, money, num } = useI18n();
  const { api, close, open } = useApp();
  const run = useRun();
  const c = useData((a) => a.club());
  const loans = useData((a) => a.loans());
  const [price, setPrice] = useState<number | null>(null);
  const [tile, setTile] = useState<Tile | null>(null);
  useEffect(() => setPrice(c?.ticketPrice ?? null), [c?.ticketPrice]);
  if (!c) return <><TopBar title={t('club.title')} onBack={close} /><Loading /></>;

  const rev = Object.values(c.seasonRevenue).reduce((s, v) => s + v, 0);
  const exp = Object.values(c.seasonExpenses).reduce((s, v) => s + v, 0);
  const offerSlots = Object.entries(c.sponsorOffers).filter(([, l]) => l.length > 0);

  const sponsorTotal = c.sponsors.reduce((x, sp) => x + sp.fixed, 0);
  const fill = c.arenaCapacity > 0 ? Math.round((c.avgAttendance / c.arenaCapacity) * 100) : 0;
  const wagePct = c.wageBudget > 0 ? Math.round((c.payroll / c.wageBudget) * 100) : 0;
  const mood = c.mood >= 65 ? '😀' : c.mood >= 45 ? '🙂' : c.mood >= 30 ? '😐' : '😠';
  const tiles: { id: Tile; icon: string; title: string; sub: string; bar?: number }[] = [
    { id: 'arena', icon: '🏟️', title: t('club.arena'), sub: t('club.fillPct', { n: fill }), bar: fill },
    { id: 'tickets', icon: '🎟️', title: t('club.tickets'), sub: `${c.ticketPrice} €` },
    { id: 'sponsors', icon: '🤝', title: t('club.sponsors'), sub: `${c.sponsors.length} · ${money(sponsorTotal)}/${t('club.perSeason')}` },
    { id: 'academy', icon: '🎓', title: t('club.academy'), sub: `${c.academyLevel} / 10`, bar: c.academyLevel * 10 },
    { id: 'fans', icon: '❤️', title: t('ov.fans'), sub: `${num(c.fans)} ${mood}` },
    { id: 'wages', icon: '💶', title: t('ov.wages'), sub: `${wagePct} %`, bar: wagePct },
  ];

  return (
    <>
      <TopBar team={c.team} title={t('club.title')} sub={c.team.name} onBack={close} />
      <main className="content">
        <section className="card full arena-card">
          <ArenaArt capacity={c.arenaCapacity} fill={c.avgAttendance > 0 ? c.avgAttendance / c.arenaCapacity : 0.55} board={c.avgAttendance > 0 ? undefined : '0:0'} team={c.team} />
          <div className="arena-cap">
            <b>🏟️ {num(c.arenaCapacity)}</b>
            <span>{c.avgAttendance > 0 ? t('club.fillPct', { n: fill }) : t('club.arenaNoGames')}</span>
          </div>
        </section>
        <section className="card full">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <div>
              <div className="small muted">{t('ov.cash')}</div>
              <div className="num" style={{ fontSize: 30, fontWeight: 700, lineHeight: 1.1 }}>{money(c.cash)}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="small muted">{t('club.net')}</div>
              <div className="num" style={{ fontSize: 22, fontWeight: 700, color: rev - exp >= 0 ? 'var(--green)' : 'var(--red)' }}>
                {rev - exp >= 0 ? '+' : ''}
                {money(rev - exp)}
              </div>
            </div>
          </div>
          <MoneyBar title={t('club.whereFrom')} rows={c.seasonRevenue} />
          <MoneyBar title={t('club.whereTo')} rows={c.seasonExpenses} />
        </section>

        <div className="ctiles full">
          {tiles.map((x) => (
            <button key={x.id} className="ctile" aria-pressed={tile === x.id} onClick={() => {
                setTile(tile === x.id ? null : x.id);
                if (tile !== x.id) setTimeout(() => document.getElementById('club-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
              }}>
              <span className="ic" aria-hidden="true">{x.icon}</span>
              <b>{x.title}</b>
              <span className="small muted">{x.sub}</span>
              {x.bar !== undefined && (
                <span className="fresh" style={{ marginTop: 6 }}>
                  <i style={{ width: `${Math.min(100, x.bar)}%`, background: x.id === 'wages' && x.bar > 100 ? '#dc2626' : 'var(--blue)' }} />
                </span>
              )}
            </button>
          ))}
        </div>

        <div id="club-detail" className="full" style={{ height: 0, scrollMarginTop: 120 }} />
        {tile === 'tickets' && (
        <Card title={t('club.tickets')}>
          <Stepper value={price ?? c.ticketPrice} onChange={(v) => setPrice(Math.min(80, Math.max(5, v)))} step={1} min={5} unit="€" label={t('club.ticketPrice')} />
          <div className="small muted" style={{ marginTop: 6 }}>{t('club.ticketHint')}</div>
          <div className="kv"><span>{t('club.avgAtt')}</span><strong>{num(c.avgAttendance)} / {num(c.arenaCapacity)}</strong></div>
          <button className="btn primary" style={{ width: '100%', marginTop: 6 }} disabled={price === null || price === c.ticketPrice} onClick={() => run(() => api.setTicketPrice(price ?? c.ticketPrice), t('club.saved'))}>
            {t('save')}
          </button>
        </Card>
        )}

        {tile === 'arena' && (
        <Card title={t('club.arena')}>
          <div className="kv"><span>{t('club.avgAtt')}</span><strong>{num(c.avgAttendance)} / {num(c.arenaCapacity)}</strong></div>
          <button className="btn" style={{ width: '100%', marginTop: 6 }} disabled={c.cash < c.arenaExpandCost} onClick={() => run(() => api.expandArena(), t('club.expanded'))}>
            {t('club.expand', { seats: num(c.arenaExpandSeats), cost: money(c.arenaExpandCost) })}
          </button>
        </Card>
        )}

        {tile === 'academy' && (
        <Card title={t('club.academy')}>
          <div className="kv"><span>{t('club.level')}</span><strong>{c.academyLevel} / 10</strong></div>
          <div className="kv"><span>{t('club.upkeep')}</span><strong>{money(c.academyUpkeep)}/{t('club.perSeason')}</strong></div>
          {c.academyUpgradeCost !== null ? (
            <>
              <button className="btn" style={{ width: '100%', marginTop: 6 }} disabled={c.cash < c.academyUpgradeCost} onClick={() => run(() => api.upgradeAcademy(), t('club.upgraded'))}>
                {t('club.academyUp', { cost: money(c.academyUpgradeCost) })}
              </button>
              <div className="small muted" style={{ marginTop: 4 }}>{t('club.academyHint', { upkeep: money(c.academyUpkeepNext) })}</div>
            </>
          ) : (
            <div className="small muted">{t('club.max')}</div>
          )}
        </Card>
        )}

        {tile === 'sponsors' && (
        <Card title={t('club.sponsors')} tight>
          {c.sponsors.map((s, i) => <SponsorLine key={i} s={s} />)}
          {offerSlots.length > 0 ? (
            <>
              <div className="panel small" style={{ margin: '8px 0' }}>{t('club.sponsorSwitch')}</div>
              {offerSlots.map(([slot, list]) => (
                <div key={slot}>
                  <div className="small" style={{ fontWeight: 600, marginTop: 8 }}>{t('club.offersFor', { slot: t(`slot.${slot}` as Key) })}</div>
                  {list.map((s, i) => (
                    <SponsorLine key={i} s={s} action={<button className="btn" onClick={() => run(() => api.chooseSponsor(slot, i), t('club.signed'))}>{t('club.choose')}</button>} />
                  ))}
                </div>
              ))}
            </>
          ) : (
            <div className="small muted" style={{ marginTop: 8 }}>{t('club.sponsorLate')}</div>
          )}
        </Card>
        )}

        {tile === 'fans' && (
        <Card title={t('ov.fans')}>
          <div className="kv"><span>{t('ov.fans')}</span><strong>{num(c.fans)}</strong></div>
          <div className="kv"><span>{t('club.moodLabel')}</span><strong>{mood} {c.mood}/100</strong></div>
          <div className="kv"><span>{t('ov.followers')}</span><strong>{num(c.followers)}</strong></div>
        </Card>
        )}

        {tile === 'wages' && (
        <Card title={t('club.budget')}>
          <div className="kv"><span>{t('club.lastRevenue')}</span><strong>{money(c.lastSeasonRevenue)}</strong></div>
          <div className="kv"><span>{t('club.payroll')}</span><strong>{money(c.payroll)} / {money(c.wageBudget)}</strong></div>
        </Card>
        )}

        {loans && loans.length > 0 && (
          <Card title={t('club.loans')} tight>
            {loans.map((l) => (
              <button key={l.playerId} className="row" onClick={() => open({ kind: 'loan', playerId: l.playerId })}>
                <div className="grow">
                  <div className="name">{l.name}</div>
                  <div className="small muted">
                    {l.to.isMine ? t('club.loanIn', { team: l.from.name, season: l.untilSeason }) : t('club.loanOut', { team: l.to.name, season: l.untilSeason })} · {money(l.fee)}
                  </div>
                </div>
                <span className="chev">›</span>
              </button>
            ))}
          </Card>
        )}

      </main>
    </>
  );
}

