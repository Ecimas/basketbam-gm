import { LiveCard } from './Live';
import { useState, type ReactNode } from 'react';
import { useI18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Crest, Loading, Pill, Sheet, TopBar } from '../ui/components';
import { Icons } from '../ui/icons';
import { newsText } from '../ui/news';
import { roundLabel } from './Honours';
import { pluralKey } from './Contracts';
import { PressCard } from './Press';
import type { Decision, Overview } from '../game/dto';

export function phaseLine(o: Pick<Overview, 'phase' | 'round' | 'totalRounds'>, t: ReturnType<typeof useI18n>['t']): string {
  if (o.phase === 'playoffs') return t('ov.playoffs');
  if (o.phase === 'offseason') return t('ov.offseason');
  return t('ov.dayOf', { day: Math.min(o.round + 1, o.totalRounds), total: o.totalRounds });
}

/** "today 20:00", "tomorrow 12:00" or "Mon 12:00" in the person's own time zone. */
function whenText(iso: string, lang: 'lt' | 'en'): string {
  const d = new Date(iso);
  const locale = lang === 'lt' ? 'lt-LT' : 'en-GB';
  const time = d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(d) - day(new Date())) / 86_400_000);
  if (diff === 0) return `${lang === 'lt' ? 'šiandien' : 'today'} ${time}`;
  if (diff === 1) return `${lang === 'lt' ? 'rytoj' : 'tomorrow'} ${time}`;
  return `${d.toLocaleDateString(locale, { weekday: 'short' })} ${time}`;
}

export function OverviewScreen() {
  const i = useI18n();
  const { t, division } = i;
  const { api, act, toast, goTab, open, online } = useApp();
  const o = useData((a) => a.overview());
  const info = useData((a) => a.serverInfo());
  const [showAll, setShowAll] = useState(false);
  const [seenNews, setSeenNews] = useState<number[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('seenNews') ?? '[]') as number[];
    } catch {
      return [];
    }
  });
  if (!o) return <Loading />;

  const playDay = () =>
    act(async () => {
      const r = await api.playDay();
      if (r.live) {
        toast(t('live.started'));
        return;
      }
      const parts: string[] = [];
      if (r.myGame) parts.push(`${r.myGame.won ? t('ov.won') : t('ov.lost')} ${r.myGame.my}:${r.myGame.opp} · ${r.myGame.oppName}`);
      for (const n of r.news.slice(0, 2)) parts.push(newsText(n, i));
      if (parts.length === 0) parts.push(r.played ? t('ov.noGame') : t('ov.seasonOver'));
      toast(parts.join(' — '));
    });

  // Rough win chance from team strength (home court worth ~1.5 points of strength).
  const winPct = o.nextGame
    ? Math.round(100 / (1 + Math.exp(-((o.nextGame.myStrength - o.nextGame.oppStrength + (o.nextGame.home ? 1.5 : -1.5)) / 6))))
    : 0;
  const lineupOk = o.squadWarnings.length === 0 && !!o.captain;

  // Everything that needs the manager, most urgent first; only 3 shown until expanded.
  const items: ReactNode[] = [];
  if (o.phase !== 'offseason') {
    for (const w of o.squadWarnings)
      items.push(
        <AttentionRow
          key={`w-${w.playerId}`}
          icon="🤕"
          tone="bad"
          title={t('att.injured', { player: w.name })}
          sub={t(w.starter ? 'att.injuredStarter' : 'att.injuredBench', { n: w.injuryGames })}
          action={t('att.fix')}
          onClick={() => goTab('team', 'roster')}
        />,
      );
    if (o.locker?.event)
      items.push(
        <AttentionRow
          key="locker"
          icon={({ late: '⏰', fight: '🥊', role: '⭐', complaint: '📢', dinner: '🍽️' } as Record<string, string>)[o.locker.event.kind] ?? '🚪'}
          tone="warn"
          title={t(`lk.ev.${o.locker.event.kind}` as Key, { a: o.locker.event.a.name, b: o.locker.event.b?.name ?? '' })}
          sub={t('lk.attSub')}
          action={t('lk.attAct')}
          onClick={() => open({ kind: 'page', page: 'locker' })}
        />,
      );
    if (!o.captain)
      items.push(<AttentionRow key="cap" icon="©" tone="warn" title={t('att.noCaptain')} sub={t('att.noCaptainSub')} action={t('att.pick')} onClick={() => goTab('team', 'roster')} />);
  }
  for (const d of o.decisions)
    if (d.kind === 'contracts') {
      const n = d.count ?? 1;
      items.push(
        <AttentionRow
          key="contracts"
          icon="📝"
          tone="warn"
          title={t(pluralKey(n, 'ct.attOne', 'ct.attFew', 'ct.attMany'), { n })}
          sub={t('ct.attSub')}
          action={t('ct.attAct')}
          onClick={() => goTab('team', 'contracts')}
        />,
      );
    } else if (d.kind === 'staffBid') {
      items.push(
        <AttentionRow
          key={d.id}
          icon="🤝"
          tone="warn"
          title={t(d.loan ? 'sl.attTitle' : 'sm.attTitle', { name: d.playerName, team: d.teamName ?? '' })}
          sub={t('sm.attSub', { fee: i.money(d.fee ?? 0), n: d.expiresInDays ?? 0 })}
          action={t('ct.attAct')}
          onClick={() => open({ kind: 'staffDeal', staffId: d.playerId })}
        />,
      );
    } else if (d.kind === 'staffContracts') {
      const n = d.count ?? 1;
      items.push(
        <AttentionRow
          key="staffContracts"
          icon="🧑‍🏫"
          tone="warn"
          title={n === 1 ? t('sx.attOne', { name: d.playerName }) : t('sx.attMany', { n })}
          sub={t('sx.attSub')}
          action={t('ct.attAct')}
          onClick={() => goTab('team', 'staff')}
        />,
      );
    } else
    items.push(
      <DecisionRow key={d.id} d={d} onOpen={() => (d.kind === 'expiring' ? open({ kind: 'extend', playerId: d.playerId }) : open({ kind: 'player', id: d.playerId }))} />,
    );
  const shown = showAll ? items : items.slice(0, 3);

  const unseen = o.news.filter((n) => !seenNews.includes(n.id)).length;
  const bell = (
    <button
      className="iconbtn bell"
      aria-label={t('ov.news')}
      onClick={() => {
        const ids = o.news.map((n) => n.id);
        localStorage.setItem('seenNews', JSON.stringify(ids));
        setSeenNews(ids);
        open({ kind: 'news' });
      }}
    >
      <Icons.bell />
      {unseen > 0 && <span className="badge-dot">{unseen}</span>}
    </button>
  );

  return (
    <>
      <TopBar team={o.team} title={o.team.name} sub={`${division(o.division.tier, o.division.index)} · ${phaseLine(o, t)}`} right={bell} />
      <main className="content">
        {o.live && <LiveCard brief={o.live} onFinishNow={online && info?.playNow ? playDay : undefined} />}
        {!o.live && <section className="hero today">
          {o.nextGame ? (
            <>
              <div className="today-top">
                <span>
                  {t('ov.next')} · {o.nextGame.home ? t('ov.home') : t('ov.away')}
                </span>
                {online && info?.nextDayAt && <b>⏱ {whenText(info.nextDayAt, i.lang)}</b>}
              </div>
              <div className="vs">
                <div className="side">
                  <Crest team={o.team} size={56} />
                  <div className="n">{o.team.name}</div>
                </div>
                <div className="num vs-mid">{t('ov.vs')}</div>
                <button className="side plain" onClick={() => goTab('team', 'plan')}>
                  <Crest team={o.nextGame.opponent} size={56} />
                  <div className="n">{o.nextGame.opponent.name}</div>
                </button>
              </div>
              <div className="small" style={{ opacity: 0.85, textAlign: 'center' }}>
                {t('ov.winChance')}
              </div>
              <div className="chance" aria-label={`${winPct} %`}>
                <i style={{ width: `${winPct}%` }} />
              </div>
              <div className="chance-n num">
                <span>{winPct} %</span>
                <span>{100 - winPct} %</span>
              </div>
              <button className="btn primary big" style={{ width: '100%', marginTop: 12 }} onClick={() => goTab('team', 'plan')}>
                🏀 {t('ov.getReady')}
              </button>
              <div className="small" style={{ opacity: 0.8, textAlign: 'center', marginTop: 6 }}>
                {lineupOk ? `✓ ${t('ov.lineupOk')}` : `⚠ ${t('ov.lineupFix')}`}
              </div>
            </>
          ) : (
            <>
              <p style={{ marginTop: 0 }}>
                {o.seasonWait?.kind === 'playoffs'
                  ? t('ov.waitPlayoffs', { n: o.seasonWait.maxDays })
                  : o.seasonWait?.kind === 'close'
                    ? t('ov.waitClose')
                    : o.phase === 'offseason' || o.phase === 'playoffs'
                      ? t('ov.seasonOver')
                      : t('ov.noGame')}
              </p>
              {o.seasonWait && <p className="small" style={{ opacity: 0.85, marginTop: 0 }}>{t('ov.offseasonWhat')}</p>}
              {o.seasonWait?.kind === 'playoffs' && (
                <button className="btn light" style={{ width: '100%', marginBottom: 8 }} onClick={() => goTab('league', 'table')}>
                  {t('ov.seePlayoffs')}
                </button>
              )}
              {online && info?.nextDayAt && (
                <div className="num" style={{ fontSize: 18, fontWeight: 700 }}>
                  {t('ov.nextDay', { time: whenText(info.nextDayAt, i.lang) })}
                </div>
              )}
            </>
          )}
          {online ? (
            info?.playNow && (
              <button className="btn light" style={{ width: '100%', marginTop: 10 }} onClick={playDay}>
                {t('ov.playNow')}
              </button>
            )
          ) : (
            <button className="btn light" style={{ width: '100%', marginTop: 10 }} onClick={playDay}>
              ▶ {t('ov.playDay')}
            </button>
          )}
        </section>}
        {o.press && <PressCard press={o.press} />}

        <Card title={items.length > 0 ? `${t('att.title')} · ${items.length}` : t('att.title')} tight>
          {items.length === 0 && (
            <p className="muted small" style={{ marginTop: 0 }}>
              ✓ {t('ov.noDecisions')}
            </p>
          )}
          {shown}
          {items.length > 3 && !showAll && (
            <button className="linkbtn" style={{ padding: '10px 0' }} onClick={() => setShowAll(true)}>
              {t('att.more', { n: items.length - 3 })}
            </button>
          )}
        </Card>

        <section className="card formcard">
          <button className="plain" onClick={() => goTab('league', 'games')}>
            <div className="small muted">{t('ov.form')}</div>
            <div className="formdots">
              {o.lastResults.length === 0 && <span className="small muted">{t('ov.noGamesYet')}</span>}
              {o.lastResults.map((r, k) => (
                <b key={k} className={r.won ? 'w' : 'l'} title={`${r.my}:${r.opp} · ${r.oppName}`}>
                  {r.won ? t('ov.won') : t('ov.lost')}
                </b>
              ))}
            </div>
          </button>
          <button className="plain" style={{ textAlign: 'right' }} onClick={() => goTab('league', 'table')}>
            <div className="small muted">{t('ov.place')}</div>
            <div className="num place">
              {o.myRank}
              <span> / {o.groupSize}</span>
            </div>
          </button>
        </section>
      </main>
    </>
  );
}

function AttentionRow({ icon, tone, title, sub, action, onClick }: { icon: string; tone: 'bad' | 'warn'; title: string; sub: string; action: string; onClick: () => void }) {
  return (
    <button className="row att" onClick={onClick}>
      <span className={`att-ic ${tone}`} aria-hidden="true">
        {icon}
      </span>
      <div className="grow">
        <div className="name">{title}</div>
        <div className="small muted">{sub}</div>
      </div>
      <span className="att-act">{action}</span>
    </button>
  );
}

/** News list, opened from the bell on the Today screen. */
export function NewsSheet() {
  const i = useI18n();
  const { close, open } = useApp();
  const o = useData((a) => a.overview());
  return (
    <Sheet onClose={close} label={i.t('ov.news')}>
      <div className="card-head">
        <h2>{i.t('ov.news')}</h2>
        <button className="linkbtn" onClick={close}>
          {i.t('close')}
        </button>
      </div>
      {o?.roundTeam && (
        <button className="kv newslink" onClick={() => { close(); setTimeout(() => open({ kind: 'page', page: 'honours' }), 50); }}>
          <span>
            🏅 {i.t('hn.roundTeam')} · {roundLabel(o.roundTeam, i.t)}: {o.roundTeam.players[0]?.name} (PIR {o.roundTeam.players[0]?.pir})
          </span>
          <span className="chev">›</span>
        </button>
      )}
      {o && o.news.length === 0 && <p className="small muted">{i.t('ov.noNews')}</p>}
      {o?.news.map((n) => {
        const pid = typeof n.params.playerId === 'string' ? n.params.playerId : null;
        return pid ? (
          <button key={n.id} className="kv newslink" onClick={() => { close(); setTimeout(() => open({ kind: 'player', id: pid }), 50); }}>
            <span>{newsText(n, i)}</span>
            <span className="chev">›</span>
          </button>
        ) : (
          <div key={n.id} className="kv" style={{ display: 'block' }}>
            {newsText(n, i)}
          </div>
        );
      })}
    </Sheet>
  );
}

function DecisionRow({ d, onOpen }: { d: Decision; onOpen: () => void }) {
  const { t, money } = useI18n();
  const { api, act, toast } = useApp();
  if (d.kind === 'incoming' || d.kind === 'humanOffer') {
    const human = d.kind === 'humanOffer';
    const respond = (accept: boolean) =>
      act(async () => {
        const r = human ? await api.respondHumanOffer(d.id, accept) : await api.respondIncoming(d.id, accept);
        if (!r.ok) toast(t(`reason.${r.reason}` as never));
      });
    const params = { team: d.teamName ?? '', fee: money(d.fee ?? 0), player: d.playerName };
    return (
      <div className="row" style={{ cursor: 'default', flexWrap: 'wrap' }}>
        <div className="grow" role="button" tabIndex={0} onClick={onOpen} style={{ cursor: 'pointer' }}>
          <Pill tone="warn">{human ? t('dec.human') : d.loan ? t('dec.loanReq') : t('dec.incoming')}</Pill>
          <div style={{ marginTop: 4 }}>
            {d.loan ? t('dec.loanText', params) : t('dec.incomingText', params)}
            {d.loan && d.minMinutes ? ` ${t('dec.loanMin', { n: d.minMinutes })}` : ''}
          </div>
          <div className="small" style={{ color: 'var(--accent)', fontWeight: 600, marginTop: 2 }}>
            {d.expiresInDays && d.expiresInDays > 1 ? t('dec.incomingDays', { n: d.expiresInDays }) : t('dec.incomingToday')}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, width: '100%' }}>
          <button className="btn" style={{ flex: 1 }} onClick={() => respond(false)}>
            {t('reject')}
          </button>
          <button className="btn primary" style={{ flex: 1 }} onClick={() => respond(true)}>
            {t('accept')}
          </button>
        </div>
      </div>
    );
  }
  const tone = d.kind === 'expiring' ? 'bad' : 'info';
  const label = d.kind === 'expiring' ? t('dec.expiring') : t('dec.academy');
  const text = d.kind === 'expiring' ? t('dec.expiringText', { player: d.playerName }) : t('dec.academyText', { player: d.playerName, age: d.age ?? 18 });
  const action = d.kind === 'expiring' ? t('dec.expiringAction') : t('dec.view');
  return (
    <button className="row" onClick={onOpen}>
      <div className="grow">
        <Pill tone={tone}>{label}</Pill>
        <div style={{ marginTop: 4 }}>{text}</div>
        <div className="small" style={{ color: 'var(--accent)', fontWeight: 600, marginTop: 2 }}>
          {action}
        </div>
      </div>
      <span className="chev">›</span>
    </button>
  );
}
