import { useEffect, useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Loading, Stepper, TopBar } from '../ui/components';
import type { ActionResult, SponsorDto } from '../game/dto';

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

function Money({ rows }: { rows: Record<string, number> }) {
  const { t, money } = useI18n();
  const list = Object.entries(rows).filter(([, v]) => Math.round(v) !== 0).sort((a, b) => b[1] - a[1]);
  if (list.length === 0) return <p className="small muted" style={{ margin: 0 }}>—</p>;
  return (
    <>
      {list.map(([k, v]) => {
        const key = `fin.${k}` as Key;
        const label = t(key);
        return (
          <div key={k} className="kv">
            <span>{label === key ? k : label}</span>
            <strong>{money(v)}</strong>
          </div>
        );
      })}
    </>
  );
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

export function ClubScreen() {
  const { t, money, num } = useI18n();
  const { api, close, open } = useApp();
  const run = useRun();
  const c = useData((a) => a.club());
  const loans = useData((a) => a.loans());
  const [price, setPrice] = useState<number | null>(null);
  useEffect(() => setPrice(c?.ticketPrice ?? null), [c?.ticketPrice]);
  if (!c) return <><TopBar title={t('club.title')} onBack={close} /><Loading /></>;

  const rev = Object.values(c.seasonRevenue).reduce((s, v) => s + v, 0);
  const exp = Object.values(c.seasonExpenses).reduce((s, v) => s + v, 0);
  const offerSlots = Object.entries(c.sponsorOffers).filter(([, l]) => l.length > 0);

  return (
    <>
      <TopBar team={c.team} title={t('club.title')} sub={c.team.name} onBack={close} />
      <main className="content">
        <div className="tiles full">
          <div className="tile">
            <div className="k">{t('ov.cash')}</div>
            <div className="v">{money(c.cash)}</div>
          </div>
          <div className="tile">
            <div className="k">{t('club.net')}</div>
            <div className="v" style={{ color: rev - exp >= 0 ? 'var(--green)' : 'var(--red)' }}>{money(rev - exp)}</div>
          </div>
          <div className="tile">
            <div className="k">{t('ov.fans')}</div>
            <div className="v">{num(c.fans)}</div>
            <div className="small muted">{t('ov.mood', { n: c.mood })}</div>
          </div>
          <div className="tile">
            <div className="k">{t('ov.followers')}</div>
            <div className="v">{num(c.followers)}</div>
          </div>
        </div>

        <Card title={t('club.tickets')}>
          <Stepper value={price ?? c.ticketPrice} onChange={(v) => setPrice(Math.min(80, Math.max(5, v)))} step={1} min={5} unit="€" label={t('club.ticketPrice')} />
          <div className="small muted" style={{ marginTop: 6 }}>{t('club.ticketHint')}</div>
          <div className="kv"><span>{t('club.avgAtt')}</span><strong>{num(c.avgAttendance)} / {num(c.arenaCapacity)}</strong></div>
          <button className="btn primary" style={{ width: '100%', marginTop: 6 }} disabled={price === null || price === c.ticketPrice} onClick={() => run(() => api.setTicketPrice(price ?? c.ticketPrice), t('club.saved'))}>
            {t('save')}
          </button>
        </Card>

        <Card title={t('club.arena')}>
          <div className="kv"><span>{t('club.capacity')}</span><strong>{num(c.arenaCapacity)}</strong></div>
          <button className="btn" style={{ width: '100%', marginTop: 6 }} disabled={c.cash < c.arenaExpandCost} onClick={() => run(() => api.expandArena(), t('club.expanded'))}>
            {t('club.expand', { seats: num(c.arenaExpandSeats), cost: money(c.arenaExpandCost) })}
          </button>
        </Card>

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

        {loans && loans.length > 0 && (
          <Card title={t('club.loans')} tight>
            {loans.map((l) => (
              <button key={l.playerId} className="row" onClick={() => open({ kind: 'player', id: l.playerId })}>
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

        <Card title={t('club.revenue', { n: c.season })}>
          <Money rows={c.seasonRevenue} />
        </Card>
        <Card title={t('club.expenses', { n: c.season })}>
          <Money rows={c.seasonExpenses} />
          <div className="small muted" style={{ marginTop: 6 }}>{t('club.expensesHint')}</div>
        </Card>
        <Card title={t('club.budget')}>
          <div className="kv"><span>{t('club.lastRevenue')}</span><strong>{money(c.lastSeasonRevenue)}</strong></div>
          <div className="kv"><span>{t('club.payroll')}</span><strong>{money(c.payroll)} / {money(c.wageBudget)}</strong></div>
        </Card>
      </main>
    </>
  );
}

