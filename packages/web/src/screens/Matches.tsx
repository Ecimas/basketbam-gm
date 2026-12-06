import { useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Crest, Loading, Pill, TopBar } from '../ui/components';
import { Replay } from './Replay';
import type { BoxLine, GameReportDto, PlayEvent, ScheduleDto } from '../game/dto';
import { FlagName } from '../ui/Flag';

/** My club's games this season: results (tap for the report) and what is still to come. */
export function ScheduleList({ s }: { s: ScheduleDto }) {
  const { t } = useI18n();
  const { open } = useApp();
  const played = s.fixtures.filter((f) => f.result);
  const next = s.fixtures.filter((f) => !f.result);
  const row = (f: ScheduleDto['fixtures'][number]) => (
    <button key={f.gameId} className="row" disabled={!f.hasReport} onClick={() => f.hasReport && open({ kind: 'report', id: f.gameId })} style={{ cursor: f.hasReport ? 'pointer' : 'default' }}>
      <div className="num muted" style={{ width: 30, fontSize: 15 }}>{f.playoff ? 'PO' : f.round + 1}</div>
      <Crest team={f.opponent} size={30} />
      <div className="grow">
        <div className="name">{f.opponent.name}</div>
        <div className="small muted">{f.home ? t('sch.home') : t('sch.away')}</div>
      </div>
      {f.result ? (
        <span className={`num`} style={{ fontSize: 18, fontWeight: 700, color: f.result.won ? 'var(--green)' : 'var(--red)' }}>
          {f.result.won ? t('ov.won') : t('ov.lost')} {f.result.my}:{f.result.opp}
        </span>
      ) : (
        <span className="small muted">{t('sch.upcoming')}</span>
      )}
      {f.hasReport && <span className="chev">›</span>}
    </button>
  );
  return (
    <>
      <Card title={t('sch.next')} tight>
        {next.length === 0 ? <p className="small muted" style={{ marginTop: 0 }}>{t('sch.none')}</p> : next.slice(0, 6).map(row)}
      </Card>
      <Card title={t('sch.played')} tight>
        {played.length === 0 ? <p className="small muted" style={{ marginTop: 0 }}>{t('ov.noGamesYet')}</p> : [...played].reverse().map(row)}
      </Card>
    </>
  );
}

export function SchedulePage() {
  const { t } = useI18n();
  const { close } = useApp();
  const s = useData((a) => a.schedule());
  return (
    <>
      <TopBar title={t('sch.title')} sub={s ? t('sch.season', { n: s.season }) : undefined} onBack={close} />
      <main className="content">{s ? <ScheduleList s={s} /> : <Loading />}</main>
    </>
  );
}

function mmss(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.max(0, Math.round(sec - m * 60));
  return `${m}:${String(s).padStart(2, '0')}`;
}

function eventText(e: PlayEvent, t: (k: Key, p?: Record<string, string | number>) => string): string {
  const p = { player: e.player ?? '', other: e.other ?? '' };
  const key = `ev.${e.type}` as Key;
  let text = t(key, p);
  if (text === key) text = e.type;
  if ((e.type === 'made2' || e.type === 'made3') && e.other) text += ` ${t('ev.assist', p)}`;
  return text;
}

function BoxTable({ lines }: { lines: BoxLine[] }) {
  const { t } = useI18n();
  const { open } = useApp();
  return (
    <div className="box-scroll">
      <table className="tbl">
        <thead>
          <tr>
            <th>{t('rep.player')}</th>
            <th className="n">MIN</th>
            <th className="n">{t('st.pts')}</th>
            <th className="n">{t('st.reb')}</th>
            <th className="n">{t('st.ast')}</th>
            <th className="n">FG</th>
            <th className="n">3P</th>
            <th className="n">FT</th>
            <th className="n">{t('st.eff')}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((b) => (
            <tr key={b.playerId} onClick={() => open({ kind: 'player', id: b.playerId })} style={{ cursor: 'pointer' }}>
              <td style={{ fontWeight: b.starter ? 600 : 400, maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                <span className="muted" style={{ fontSize: 11, fontWeight: 600, marginRight: 5 }}>{b.position}</span>
                <FlagName id={b.playerId} name={b.name} />
              </td>
              <td className="n">{Math.round(b.min)}</td>
              <td className="n" style={{ fontWeight: 700 }}>{b.pts}</td>
              <td className="n">{b.reb}</td>
              <td className="n">{b.ast}</td>
              <td className="n">{b.fgm}/{b.fga}</td>
              <td className="n">{b.tpm}/{b.tpa}</td>
              <td className="n">{b.ftm}/{b.fta}</td>
              <td className="n">{b.eff}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ReportScreen({ id }: { id: string }) {
  const { t, num } = useI18n();
  const { close } = useApp();
  const r = useData((a) => a.gameReport(id), [id]);
  const [view, setView] = useState<'2d' | 'box' | 'pbp' | null>(null);
  const [side, setSide] = useState<0 | 1 | null>(null);
  if (!r) return <><TopBar title={t('rep.title')} onBack={close} /><Loading /></>;
  const shownView = view ?? (r.events && r.events.length > 0 ? '2d' : 'box');
  const mySide: 0 | 1 = r.away.isMine ? 1 : 0;
  const shown = side ?? mySide;
  const teams = [r.home, r.away] as const;
  return (
    <>
      <TopBar title={r.youth ? t('rep.youthTitle') : t('rep.title')} sub={r.playoff ? t('rep.playoff') : t('rep.round', { n: r.round + 1, season: r.season })} onBack={close} />
      <main className="content">
        <section className="card full">
          <div className="scoreline">
            <div className="tm"><Crest team={r.home} size={42} />{r.home.name}</div>
            <div className="big">{r.score[0]}:{r.score[1]}</div>
            <div className="tm"><Crest team={r.away} size={42} />{r.away.name}</div>
          </div>
          {shownView !== '2d' && <div className="box-scroll" style={{ marginTop: 10 }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th />
                  {r.periods.map((_, i) => (
                    <th key={i} className="n">{i < 4 ? i + 1 : `OT${i - 3}`}</th>
                  ))}
                  <th className="n">Σ</th>
                </tr>
              </thead>
              <tbody>
                {[0, 1].map((s) => (
                  <tr key={s} className={teams[s]!.isMine ? 'me' : undefined}>
                    <td>{teams[s]!.abbrev}</td>
                    {r.periods.map((p, i) => (
                      <td key={i} className="n">{p[s]}</td>
                    ))}
                    <td className="n" style={{ fontWeight: 700 }}>{r.score[s]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>}
          {!r.youth && shownView !== '2d' && <div className="small muted" style={{ marginTop: 8 }}>{t('rep.attendance', { n: num(r.attendance) })}</div>}
        </section>

        {!r.youth && <div className="seg full">
          <button aria-pressed={shownView === '2d'} onClick={() => setView('2d')}>{t('rep.2d')}</button>
          <button aria-pressed={shownView === 'box'} onClick={() => setView('box')}>{t('rep.box')}</button>
          <button aria-pressed={shownView === 'pbp'} onClick={() => setView('pbp')}>{t('rep.pbp')}</button>
        </div>}

        {shownView === '2d' && !r.youth ? (
          <Replay r={r} />
        ) : shownView === 'box' || r.youth ? (
          <Card className="full" tight>
            <div className="chips" style={{ marginBottom: 6 }}>
              {[0, 1].map((s) => (
                <button key={s} className="chip" aria-pressed={shown === s} onClick={() => setSide(s as 0 | 1)}>
                  {teams[s]!.name}
                </button>
              ))}
            </div>
            <BoxTable lines={r.box[shown]} />
          </Card>
        ) : (
          <PlayByPlay r={r} />
        )}
      </main>
    </>
  );
}

function PlayByPlay({ r }: { r: GameReportDto }) {
  const { t } = useI18n();
  const { open } = useApp();
  if (!r.events) return <Card className="full"><p className="small muted" style={{ margin: 0 }}>{t('rep.noPbp')}</p></Card>;
  const teams = [r.home, r.away];
  const periods = [...new Set(r.events.map((e) => e.period))];
  // The logged score is taken before a possession's points are added, so count it here.
  const tally: [number, number] = [0, 0];
  const after = new Map<PlayEvent, string>();
  for (const e of r.events) {
    tally[e.side] += e.type === 'made3' ? 3 : e.type === 'made2' ? 2 : e.type === 'ft' ? 1 : 0;
    after.set(e, `${tally[0]}:${tally[1]}`);
  }
  return (
    <>
      {periods.map((p) => (
        <Card key={p} className="full" title={p <= 4 ? t('rep.period', { n: p }) : t('rep.ot', { n: p - 4 })} tight>
          {r.events!
            .filter((e) => e.period === p && e.type !== 'periodEnd')
            .map((e, i) => {
              const made = e.type === 'made2' || e.type === 'made3' || e.type === 'ft';
              return (
                <div
                  key={i}
                  className={`pbp${made ? ' made' : ''}`}
                  role={e.playerId ? 'button' : undefined}
                  tabIndex={e.playerId ? 0 : undefined}
                  style={e.playerId ? { cursor: 'pointer' } : undefined}
                  onClick={e.playerId ? () => open({ kind: 'player', id: e.playerId! }) : undefined}
                >
                  <span className="clk">{mmss(e.clock)}</span>
                  <Pill tone={teams[e.side]!.isMine ? 'info' : 'neutral'}>{teams[e.side]!.abbrev}</Pill>
                  <span className="tx" style={{ flex: 1 }}>{eventText(e, t)}</span>
                  <span className="sc">{after.get(e)}</span>
                </div>
              );
            })}
        </Card>
      ))}
    </>
  );
}
