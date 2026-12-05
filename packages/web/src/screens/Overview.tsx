import { useI18n } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { BudgetBar, Card, Loading, Pill, TopBar } from '../ui/components';
import { newsText } from '../ui/news';
import { RoundTeamList, roundLabel } from './Honours';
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
  const { t, money, num, division } = i;
  const { api, act, toast, goTab, open, online } = useApp();
  const o = useData((a) => a.overview());
  const info = useData((a) => a.serverInfo());
  if (!o) return <Loading />;

  const playDay = () =>
    act(async () => {
      const r = await api.playDay();
      const parts: string[] = [];
      if (r.myGame) parts.push(`${r.myGame.won ? t('ov.won') : t('ov.lost')} ${r.myGame.my}:${r.myGame.opp} · ${r.myGame.oppName}`);
      for (const n of r.news.slice(0, 2)) parts.push(newsText(n, i));
      if (parts.length === 0) parts.push(r.played ? t('ov.noGame') : t('ov.seasonOver'));
      toast(parts.join(' — '));
    });

  const wagePct = o.wageBudget > 0 ? Math.round((o.payroll / o.wageBudget) * 100) : 0;
  const zoneHint = o.upByPlayoffs
    ? o.canRelegate
      ? t('ov.zoneHintPo', { p: o.playoffTeams, n: o.relegated })
      : t('ov.zoneHintPoBottom', { p: o.playoffTeams })
    : o.division.tier === 0
      ? o.canRelegate
        ? t('ov.zoneHintTop', { n: o.relegated })
        : t('ov.zoneHintTopOnly')
      : o.canRelegate
        ? t('ov.zoneHint', { n: o.relegated })
        : t('ov.zoneHintBottom');

  return (
    <>
      <TopBar team={o.team} title={o.team.name} sub={`${division(o.division.tier, o.division.index)} · ${phaseLine(o, t)}`} />
      <main className="content">
        <section className="hero">
          {o.nextGame ? (
            <>
              <div className="small" style={{ opacity: 0.85 }}>
                {t('ov.next')} · {o.nextGame.home ? t('ov.home') : t('ov.away')}
              </div>
              <div className="vs">
                <div className="side">
                  <div className="n">{o.team.name}</div>
                  <div className="s">{num(o.nextGame.myStrength, 1)}</div>
                </div>
                <div className="num" style={{ fontSize: 18, opacity: 0.8 }}>
                  {t('ov.vs')}
                </div>
                <div className="side">
                  <div className="n">{o.nextGame.opponent.name}</div>
                  <div className="s">{num(o.nextGame.oppStrength, 1)}</div>
                </div>
              </div>
              <div className="small" style={{ opacity: 0.75, textAlign: 'center', marginTop: -6, marginBottom: 12 }}>
                {t('ov.strength')}
              </div>
              <button className="btn light" style={{ width: '100%', marginBottom: 8 }} onClick={() => open({ kind: 'page', page: 'opponent' })}>
                {t('ov.scoutOpp')}
              </button>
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
                <button className="btn light" style={{ width: '100%', marginBottom: 8 }} onClick={() => goTab('league')}>
                  {t('ov.seePlayoffs')}
                </button>
              )}
            </>
          )}
          {online ? (
            <>
              <button className="btn light" style={{ width: '100%' }} onClick={() => goTab('roster')}>
                {t('ov.prepare')}
              </button>
              {info?.nextDayAt && (
                <div className="num" style={{ fontSize: 18, fontWeight: 700, marginTop: 10 }}>
                  {t('ov.nextDay', { time: whenText(info.nextDayAt, i.lang) })}
                </div>
              )}
              <div className="small" style={{ opacity: 0.7, marginTop: 4 }}>
                {t('ov.nextDayHint')}
              </div>
              {info?.playNow && (
                <>
                  <button className="btn primary" style={{ width: '100%', marginTop: 10 }} onClick={playDay}>
                    {t('ov.playNow')}
                  </button>
                  <div className="small" style={{ opacity: 0.7, marginTop: 4 }}>
                    {t('ov.playNowHint')}
                  </div>
                </>
              )}
            </>
          ) : (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button className="btn light" onClick={() => goTab('roster')}>
                  {t('ov.prepare')}
                </button>
                <button className="btn primary" onClick={playDay}>
                  {t('ov.playDay')}
                </button>
              </div>
              <div className="small" style={{ opacity: 0.7, marginTop: 8 }}>
                {t('ov.playDayHint')}
              </div>
            </>
          )}
        </section>

        <div className="btngrid full">
          <button className="btn" onClick={() => open({ kind: 'page', page: 'club' })}>{t('ov.club')}</button>
          <button className="btn" onClick={() => open({ kind: 'page', page: 'training' })}>{t('ov.training')}</button>
          <button className="btn" onClick={() => open({ kind: 'page', page: 'schedule' })}>{t('ov.games')}</button>
        </div>

        {o.phase !== 'offseason' && (o.squadWarnings.length > 0 || !o.captain) && (
          <Card className="full remind" title={t('rem.title')}>
            {o.squadWarnings.map((w) => (
              <p key={w.playerId} className="small" style={{ margin: '0 0 6px' }}>
                {t(w.starter ? 'rem.starter' : 'rem.bench', { player: w.name, n: w.injuryGames })}
                {w.captain ? ` ${t('rem.captain')}` : ''}
              </p>
            ))}
            {!o.captain && <p className="small" style={{ margin: '0 0 6px' }}>{t('rem.noCaptain')}</p>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn primary" style={{ flex: 1 }} onClick={() => goTab('roster')}>
                {t('rem.fix')}
              </button>
              {o.squadWarnings.length > 0 && (
                <button className="btn" style={{ flex: 1 }} onClick={() => act(() => api.autoLineup())}>
                  {t('rem.auto')}
                </button>
              )}
            </div>
          </Card>
        )}

        <Card title={t('ov.decisions')} tight>
          {o.decisions.length === 0 && (
            <p className="muted small" style={{ marginTop: 0 }}>
              {t('ov.noDecisions')}
            </p>
          )}
          {o.decisions.map((d) => (
            <DecisionRow
              key={d.id}
              d={d}
              onOpen={() => (d.kind === 'expiring' ? open({ kind: 'extend', playerId: d.playerId }) : open({ kind: 'player', id: d.playerId }))}
            />
          ))}
        </Card>

        <Card
          title={division(o.division.tier, o.division.index)}
          action={
            <button className="linkbtn" onClick={() => goTab('league')}>
              {t('ov.table')}
            </button>
          }
        >
          <table className="tbl">
            <tbody>
              {o.standings.map((r) => (
                <tr key={r.team.id} className={r.team.isMine ? 'me' : undefined}>
                  <td style={{ width: 34 }}>
                    <span className={`zone ${r.zone ?? ''}`} />
                    {r.rank}
                  </td>
                  <td>{r.team.name}</td>
                  <td className="n">
                    {r.w}–{r.l}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="small muted" style={{ marginTop: 6 }}>
            {zoneHint}
          </div>
        </Card>

        <Card
          title={t('ov.last')}
          action={
            <button className="linkbtn" onClick={() => open({ kind: 'page', page: 'schedule' })}>
              {t('ov.allGames')}
            </button>
          }
        >
          {o.lastResults.length === 0 ? (
            <p className="small muted" style={{ margin: 0 }}>
              {t('ov.noGamesYet')}
            </p>
          ) : (
            <div className="results">
              {o.lastResults.map((r, k) => (
                <span key={k} className={r.won ? 'w' : 'l'} title={r.oppName}>
                  {r.won ? t('ov.won') : t('ov.lost')} {r.my}:{r.opp}
                </span>
              ))}
            </div>
          )}
        </Card>

        {o.roundTeam && (
          <Card
            title={`${t('hn.roundTeam')} · ${roundLabel(o.roundTeam, t)}`}
            tight
            action={
              <button className="linkbtn" onClick={() => open({ kind: 'page', page: 'honours' })}>
                {t('hn.all')}
              </button>
            }
          >
            <RoundTeamList team={o.roundTeam} />
          </Card>
        )}

        <div className="tiles">
          <div className="tile">
            <div className="k">{t('ov.cash')}</div>
            <div className="v">{money(o.cash)}</div>
          </div>
          <div className="tile">
            <div className="k">{t('ov.wages')}</div>
            <div className="v">{wagePct} %</div>
            <BudgetBar used={o.payroll} budget={o.wageBudget} />
            <div className="small muted" style={{ marginTop: 4 }}>
              {t('ov.wagesOf', { budget: money(o.wageBudget) })}
            </div>
          </div>
          <div className="tile">
            <div className="k">{t('ov.fans')}</div>
            <div className="v">{num(o.fans)}</div>
            <div className="small muted">{t('ov.mood', { n: o.mood })}</div>
          </div>
          <div className="tile">
            <div className="k">{t('ov.followers')}</div>
            <div className="v">{num(o.followers)}</div>
          </div>
        </div>

        {o.news.length > 0 && (
          <Card title={t('ov.news')} tight>
            {o.news.map((n) => {
              const pid = typeof n.params.playerId === 'string' ? n.params.playerId : null;
              return pid ? (
                <button key={n.id} className="kv newslink" onClick={() => open({ kind: 'player', id: pid })}>
                  <span>{newsText(n, i)}</span>
                  <span className="chev">›</span>
                </button>
              ) : (
                <div key={n.id} className="kv" style={{ display: 'block' }}>
                  {newsText(n, i)}
                </div>
              );
            })}
          </Card>
        )}
      </main>
    </>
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
          <Pill tone="warn">{human ? t('dec.human') : t('dec.incoming')}</Pill>
          <div style={{ marginTop: 4 }}>{d.loan ? t('dec.loanText', params) : t('dec.incomingText', params)}</div>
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
