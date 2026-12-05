import { useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { useData } from '../ui/app-context';
import { Card, Loading, TopBar } from '../ui/components';
import { ScheduleList } from './Matches';
import { LeagueStatsView } from './LeagueStats';

export function LeagueScreen() {
  const { t, division } = useI18n();
  const [key, setKey] = useState<string | undefined>(undefined);
  const [view, setView] = useState<'table' | 'games' | 'stats'>('table');
  const s = useData((a) => a.standings(key), [key]);
  const games = useData((a) => (view === 'games' ? a.schedule() : Promise.resolve(null)), [view]);
  if (!s) return <Loading />;
  return (
    <>
      <TopBar title={division(s.division.tier, s.division.index)} sub={t('lg.round', { round: Math.min(s.round, s.totalRounds), total: s.totalRounds })} />
      <main className="content">
        <div className="seg full">
          <button aria-pressed={view === 'table'} onClick={() => setView('table')}>{t('lg.table')}</button>
          <button aria-pressed={view === 'stats'} onClick={() => setView('stats')}>{t('lg.stats')}</button>
          <button aria-pressed={view === 'games'} onClick={() => setView('games')}>{t('lg.games')}</button>
        </div>
        {view === 'stats' ? <LeagueStatsView divisionKey={key} onDivision={setKey} /> : view === 'games' ? (games ? <ScheduleList s={games} /> : <Loading />) : (
        <>
        <div className="chips full">
          {s.divisions.map((d) => (
            <button key={d.key} className="chip" aria-pressed={d.key === s.division.key} onClick={() => setKey(d.key)}>
              {division(d.tier, d.index)}
            </button>
          ))}
        </div>
        <Card className="full">
          <table className="tbl">
            <thead>
              <tr>
                <th style={{ width: 40 }}>#</th>
                <th>{t('lg.team')}</th>
                <th className="n">{t('lg.w')}</th>
                <th className="n">{t('lg.l')}</th>
                <th className="n">{t('lg.diff')}</th>
              </tr>
            </thead>
            <tbody>
              {s.rows.map((r) => (
                <tr key={r.team.id} className={r.team.isMine ? 'me' : undefined}>
                  <td>
                    <span className={`zone ${r.zone ?? ''}`} />
                    {r.rank}
                  </td>
                  <td>{r.team.name}</td>
                  <td className="n">{r.w}</td>
                  <td className="n">{r.l}</td>
                  <td className="n">{r.diff > 0 ? `+${r.diff}` : r.diff}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="small muted" style={{ display: 'flex', gap: 14, marginTop: 10, flexWrap: 'wrap' }}>
            {s.rows.some((r) => r.zone === 'up') && <span><span className="zone up" />{t('lg.legendUp')}</span>}
            {s.rows.some((r) => r.zone === 'playoff') && <span><span className="zone playoff" />{t('lg.legendPlayoff')}</span>}
            {s.rows.some((r) => r.zone === 'down') && <span><span className="zone down" />{t('lg.legendDown')}</span>}
          </div>
        </Card>
        {s.playoffs.length > 0 && (
          <Card className="full" title={s.phase === 'playoffs' ? t('lg.playoffsLive') : t('lg.playoffs')} tight>
            {[...new Set(s.playoffs.map((x) => x.round))].reverse().map((r) => (
              <div key={r}>
                <div className="small muted" style={{ fontWeight: 600, marginTop: 6 }}>{t(`lg.po.${Math.max(0, Math.ceil(Math.log2(s.playoffs.filter((x) => x.round === 0).length * 2)) - 1 - r)}` as Key)}</div>
                {s.playoffs.filter((x) => x.round === r).map((x, i) => (
                  <div key={i} className="kv">
                    <span style={{ fontWeight: x.winnerId === x.high.id ? 700 : 400, color: 'var(--ink)' }}>{x.high.name}</span>
                    <strong className="num" style={{ fontSize: 17 }}>{x.highWins}:{x.lowWins}</strong>
                    <span style={{ fontWeight: x.winnerId === x.low.id ? 700 : 400, textAlign: 'right' }}>{x.low.name}</span>
                  </div>
                ))}
              </div>
            ))}
            <div className="small muted" style={{ marginTop: 6 }}>{t('lg.playoffsHint')}</div>
          </Card>
        )}
        </>
        )}
      </main>
    </>
  );
}
