import { useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Crest, Loading, Pill, PlayerLine, TopBar } from '../ui/components';
import type { PlayerRow, YouthDto, YouthPlayerRow } from '../game/dto';

/**
 * The second team: academy youngsters plus first-team players sent down.
 * The academy coach picks the lineup; the manager sees the stats and can
 * call sent-down players back.
 */
export function YouthPage() {
  const { t } = useI18n();
  const { close } = useApp();
  const y = useData((a) => a.youth());
  const [view, setView] = useState<'players' | 'games' | 'table'>('players');
  return (
    <>
      <TopBar title={t('yt.title')} sub={y ? t('yt.sub', { season: y.season }) : undefined} onBack={close} />
      <main className="content">
        {!y ? (
          <Loading />
        ) : (
          <>
            <div className="seg full">
              <button aria-pressed={view === 'players'} onClick={() => setView('players')}>{t('yt.players')}</button>
              <button aria-pressed={view === 'games'} onClick={() => setView('games')}>{t('yt.games')}</button>
              <button aria-pressed={view === 'table'} onClick={() => setView('table')}>{t('yt.table')}</button>
            </div>
            {view === 'players' ? <Players y={y} /> : view === 'games' ? <Games y={y} /> : <Table y={y} />}
          </>
        )}
      </main>
    </>
  );
}

function asRow(p: YouthPlayerRow): PlayerRow {
  return { ...p, salary: 0, yearsLeft: 0, marketValue: 0, valueDelta: 0, listed: false, ppg: p.pts, eff: p.eff };
}

function Players({ y }: { y: YouthDto }) {
  const { t, num } = useI18n();
  const { api, act, open, toast } = useApp();
  const last = y.games.filter((g) => g.result).at(-1);
  const roleTone = { starter: 'good', bench: 'info', out: 'neutral' } as const;
  const line = (p: YouthPlayerRow) => (
    <PlayerLine
      key={p.id}
      p={asRow(p)}
      controls={p.kind === 'sentDown'}
      onClick={() => open({ kind: 'player', id: p.id })}
      right={
        p.kind === 'sentDown' ? (
          <button
            className="btn"
            onClick={(e) => {
              e.stopPropagation();
              void act(async () => {
                const r = await api.setSecondTeam(p.id, false);
                toast(r.ok ? t('yt.recalled', { player: p.name }) : t(`reason.${r.reason}` as Key));
              });
            }}
          >
            {t('yt.recall')}
          </button>
        ) : undefined
      }
      extra={
        <>
          <Pill tone={roleTone[p.role]}>{t(`yt.role.${p.role}` as Key)}</Pill>
          {p.kind === 'sentDown' && <Pill tone="warn">{t('yt.fromFirst')}</Pill>}
          <span className="small muted" style={{ width: '100%' }}>
            {p.gp > 0
              ? t('yt.statLine', { gp: p.gp, min: num(p.min, 1), pts: num(p.pts, 1), reb: num(p.reb, 1), ast: num(p.ast, 1), eff: num(p.eff, 1) })
              : t('yt.noGames')}
          </span>
        </>
      }
    />
  );
  return (
    <>
      <Card className="full">
        <p className="small" style={{ margin: 0 }}>{t('yt.intro')}</p>
        {last?.result && (
          <p className="small muted" style={{ margin: '8px 0 0' }}>
            {t('yt.last', { team: last.opponent.name, my: last.result.my, opp: last.result.opp })}
          </p>
        )}
        {y.trialists > 0 && (
          <p className="small muted" style={{ margin: '8px 0 0' }}>{t('yt.trialists', { n: y.trialists })}</p>
        )}
      </Card>
      <Card title={t('yt.squad', { n: y.players.length })} tight className="full">
        {y.players.length === 0 ? <p className="small muted" style={{ marginTop: 0 }}>{t('yt.empty')}</p> : y.players.map(line)}
      </Card>
      <p className="small muted full" style={{ margin: 0 }}>{t('yt.sendHint', { n: y.firstTeamMin })}</p>
    </>
  );
}

function Games({ y }: { y: YouthDto }) {
  const { t } = useI18n();
  const { open } = useApp();
  const played = y.games.filter((g) => g.result).reverse();
  const next = y.games.filter((g) => !g.result).slice(0, 3);
  const row = (g: YouthDto['games'][number]) => (
    <button key={g.id} className="row" disabled={!g.hasReport} onClick={() => g.hasReport && open({ kind: 'report', id: g.id })} style={{ cursor: g.hasReport ? 'pointer' : 'default' }}>
      <div className="num muted" style={{ width: 30, fontSize: 15 }}>{g.round + 1}</div>
      <Crest team={g.opponent} size={30} />
      <div className="grow">
        <div className="name">{g.opponent.name}</div>
        <div className="small muted">{g.home ? t('sch.home') : t('sch.away')}</div>
      </div>
      {g.result ? (
        <span className="num" style={{ fontSize: 18, fontWeight: 700, color: g.result.won ? 'var(--green)' : 'var(--red)' }}>
          {g.result.won ? t('ov.won') : t('ov.lost')} {g.result.my}:{g.result.opp}
        </span>
      ) : (
        <span className="small muted">{t('sch.upcoming')}</span>
      )}
      {g.hasReport && <span className="chev">›</span>}
    </button>
  );
  return (
    <>
      <Card title={t('sch.next')} tight>
        {next.length === 0 ? <p className="small muted" style={{ marginTop: 0 }}>{t('sch.none')}</p> : next.map(row)}
      </Card>
      <Card title={t('sch.played')} tight>
        {played.length === 0 ? <p className="small muted" style={{ marginTop: 0 }}>{t('ov.noGamesYet')}</p> : played.map(row)}
      </Card>
    </>
  );
}

function Table({ y }: { y: YouthDto }) {
  const { t } = useI18n();
  return (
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
          {y.table.map((r) => (
            <tr key={r.team.id} className={r.team.isMine ? 'me' : undefined}>
              <td>{r.rank}</td>
              <td>{r.team.name}</td>
              <td className="n">{r.w}</td>
              <td className="n">{r.l}</td>
              <td className="n">{r.diff > 0 ? `+${r.diff}` : r.diff}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="small muted" style={{ margin: '10px 0 0' }}>{t('yt.tableHint')}</p>
    </Card>
  );
}
