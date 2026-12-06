import { useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Crest, Loading, TopBar } from '../ui/components';
import type { ActionResult, LegendDto, RecordDto, TrophyDto, TrophyKindDto } from '../game/dto';
import { FlagName } from '../ui/Flag';

const TROPHY_ICON: Record<TrophyKindDto, string> = {
  title: '🏆',
  final: '🥈',
  firstPlace: '🥇',
  promoted: '⬆️',
  award: '🎖️',
};

const SHELF_ORDER: TrophyKindDto[] = ['title', 'final', 'firstPlace', 'promoted', 'award'];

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

function Shelf({ trophies }: { trophies: TrophyDto[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const counts = SHELF_ORDER.map((k) => [k, trophies.filter((x) => x.kind === k).length] as const).filter(([, n]) => n > 0);
  return (
    <Card title={t('fame.shelf')} className="full">
      <div className="fm-shelf" role="img" aria-label={counts.map(([k, n]) => `${t(`fame.tr.${k}` as Key)} ${n}`).join(', ') || t('fame.shelfEmpty')}>
        {trophies.length === 0 ? (
          <div className="fm-empty-shelf">{t('fame.shelfEmpty')}</div>
        ) : (
          SHELF_ORDER.flatMap((k) => trophies.filter((x) => x.kind === k)).slice(0, 14).map((x, i) => (
            <span key={i} className={`fm-cup fm-${x.kind}`} title={`${x.season}`}>
              {TROPHY_ICON[x.kind]}
              <small>{x.season}</small>
            </span>
          ))
        )}
      </div>
      {counts.length > 0 && (
        <div className="chips" style={{ marginTop: 8 }}>
          {counts.map(([k, n]) => (
            <span key={k} className="chip" style={{ cursor: 'default' }}>
              {TROPHY_ICON[k]} {t(`fame.tr.${k}` as Key)} <b className="num">{n}</b>
            </span>
          ))}
        </div>
      )}
      {trophies.length > 0 && (
        <>
          <button className="linkbtn" style={{ marginTop: 8 }} onClick={() => setOpen(!open)}>
            {open ? t('fame.hideList') : t('fame.showList')}
          </button>
          {open &&
            trophies.map((x, i) => (
              <div key={i} className="row" style={{ cursor: 'default' }}>
                <span style={{ fontSize: 22 }}>{TROPHY_ICON[x.kind]}</span>
                <div className="grow">
                  <div className="name">{x.kind === 'award' ? `${t(`hn.award.${x.award}` as Key)}: ${x.name}` : t(`fame.tr.${x.kind}` as Key)}</div>
                  <div className="small muted">
                    {t('hn.season', { n: x.season })} · {x.league}
                  </div>
                </div>
              </div>
            ))}
        </>
      )}
    </Card>
  );
}

function Banners({ jerseys, color, text }: { jerseys: { number: number; name: string; season: number }[]; color: string; text: string }) {
  const { t } = useI18n();
  return (
    <Card title={t('fame.rafters')}>
      <div className="fm-rafters">
        {jerseys.map((j) => (
          <div key={j.number} className="fm-banner" style={{ background: color, color: text }}>
            <b className="num">{j.number}</b>
            <span>{j.name.split(' ').slice(-1)[0]}</span>
          </div>
        ))}
        {jerseys.length === 0 && (
          <div className="fm-banner fm-banner-empty">
            <b className="num">?</b>
          </div>
        )}
      </div>
      <p className="small muted" style={{ margin: '8px 0 0' }}>{jerseys.length === 0 ? t('fame.raftersEmpty') : t('fame.raftersHint')}</p>
    </Card>
  );
}

function Stars({ level }: { level: number }) {
  const { t } = useI18n();
  return <span className="fm-stars" aria-label={t(`fame.level.${level}` as Key)}>{'★'.repeat(Math.max(1, level))}</span>;
}

function LegendCard({ l, color, text }: { l: LegendDto; color: string; text: string }) {
  const { t, money } = useI18n();
  const { api, open } = useApp();
  const run = useRun();
  return (
    <div className={`fm-legend${l.level === 2 ? ' great' : ''}`}>
      <button className="fm-jersey" style={{ background: color, color: text }} onClick={() => open({ kind: 'player', id: l.playerId })} aria-label={l.name}>
        <span className="num">{l.number ?? '–'}</span>
      </button>
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="name">
          <FlagName id={l.playerId} name={l.name} /> <Stars level={l.level} />
        </div>
        <div className="small muted">
          {l.position} · {t('fame.years', { a: l.first, b: l.last })} · {t(`fame.status.${l.status}` as Key)}
          {l.jerseyRetired && <> · {t('fame.onWall')}</>}
          {l.hired && <> · {t('fame.inStaff')}</>}
        </div>
        <div className="fm-mini">
          <span><b className="num">{l.seasons}</b> {t('fame.seasonsShort')}</span>
          <span><b className="num">{l.pir}</b> PIR</span>
          <span><b className="num">{l.trophies + l.awards}</b> 🏆</span>
        </div>
        {(l.canRetireJersey || l.canHire) && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
            {l.canRetireJersey && (
              <button className="btn primary" onClick={() => run(() => api.retireJersey(l.playerId), t('fame.retiredOk', { n: l.number ?? 0 }))}>
                {t('fame.retireBtn', { n: l.number ?? 0 })}
              </button>
            )}
            {l.canHire && l.coach && (
              <button className="btn" onClick={() => run(() => api.hireLegend(l.playerId), t('fame.hiredOk'))}>
                {t('fame.hireBtn', { role: t(`role.${l.coach.role}` as Key), money: money(l.coach.salary) })}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function FutureRow({ l, need }: { l: LegendDto; need: number }) {
  const { t } = useI18n();
  const { open } = useApp();
  const pct = Math.round(l.progress * 100);
  return (
    <button className="row" onClick={() => open({ kind: 'player', id: l.playerId })}>
      <div className="grow">
        <div className="name"><FlagName id={l.playerId} name={l.name} /></div>
        <div className="small muted">
          {t('fame.seasonsOf', { n: l.seasons, need })} · {l.pir} PIR{l.trophies + l.awards > 0 ? ` · ${l.trophies + l.awards} 🏆` : ''}
          {l.status !== 'here' && <> · {t(`fame.status.${l.status}` as Key)}</>}
        </div>
        <div className="bar" style={{ marginTop: 4 }} role="img" aria-label={`${pct} %`}>
          <div style={{ width: `${pct}%`, background: pct >= 80 ? 'var(--amber)' : 'var(--blue)' }} />
        </div>
      </div>
      <span className="chev">›</span>
    </button>
  );
}

const GROUPS: [string, string[]][] = [
  ['fame.rec.game', ['gamePts', 'gameReb', 'gameAst', 'gameStl', 'gameBlk', 'gamePir']],
  ['fame.rec.season', ['seasonPts', 'seasonPpg', 'seasonRpg', 'seasonApg']],
  ['fame.rec.team', ['teamPts', 'teamMargin', 'teamWins']],
  ['fame.rec.career', ['careerPts', 'careerGp', 'careerSeasons']],
];

function RecordRow({ r, showTeam }: { r: RecordDto; showTeam: boolean }) {
  const { t, num } = useI18n();
  const { open } = useApp();
  const isTeam = r.key.startsWith('team');
  const body = (
    <>
      <div className="fm-rec-val num">{num(r.value, Number.isInteger(r.value) ? 0 : 1)}</div>
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="small muted">{t(`fame.r.${r.key}` as Key)}</div>
        <div className="name" style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          {showTeam && r.team && <Crest team={r.team} size={16} />}
          <span>{isTeam ? (r.team?.name ?? r.name) : r.name}</span>
        </div>
        <div className="small muted">
          {t('hn.season', { n: r.season })}
          {r.opp && <> · {t('fame.vs', { team: r.opp.name })}</>}
        </div>
      </div>
    </>
  );
  return r.playerId ? (
    <button className={`row${r.team?.isMine && showTeam ? ' mine' : ''}`} onClick={() => open({ kind: 'player', id: r.playerId! })}>
      {body}
      <span className="chev">›</span>
    </button>
  ) : (
    <div className={`row${r.team?.isMine && showTeam ? ' mine' : ''}`} style={{ cursor: 'default' }}>
      {body}
    </div>
  );
}

function Records({ club, league, career }: { club: RecordDto[]; league: RecordDto[]; career: RecordDto[] }) {
  const { t } = useI18n();
  const [which, setWhich] = useState<'club' | 'league'>('club');
  const list = which === 'club' ? [...club, ...career] : league;
  return (
    <Card title={t('fame.records')} className="full">
      <div className="seg" role="tablist" style={{ marginBottom: 8 }}>
        {(['club', 'league'] as const).map((w) => (
          <button key={w} role="tab" aria-pressed={which === w} aria-selected={which === w} onClick={() => setWhich(w)}>
            {t(`fame.rec.${w}` as Key)}
          </button>
        ))}
      </div>
      {list.length === 0 && <p className="small muted" style={{ margin: 0 }}>{t('fame.noRecords')}</p>}
      {GROUPS.map(([title, keys]) => {
        const rows = keys.map((k) => list.find((r) => r.key === k)).filter((r): r is RecordDto => !!r);
        if (rows.length === 0) return null;
        return (
          <div key={title}>
            <div className="small" style={{ fontWeight: 700, margin: '10px 0 2px' }}>{t(title as Key)}</div>
            {rows.map((r) => (
              <RecordRow key={r.key} r={r} showTeam={which === 'league'} />
            ))}
          </div>
        );
      })}
    </Card>
  );
}

export function FamePage() {
  const { t } = useI18n();
  const { api, close } = useApp();
  const run = useRun();
  const f = useData((a) => a.fame());
  if (!f) return <Loading />;
  const [color, text] = f.team.colors;
  const r = f.rules;
  return (
    <>
      <TopBar team={f.team} title={t('fame.title')} sub={f.team.name} onBack={close} />
      <main className="content">
        <Shelf trophies={f.trophies} />
        <Banners jerseys={f.jerseys} color={color} text={text} />

        <Card
          title={t('fame.legends')}
          action={
            f.legends.length > 0 ? (
              <button className="linkbtn" disabled={!f.canLegendNight} onClick={() => run(() => api.legendNight(), t('fame.nightOk'))}>
                {f.legendNightDone ? t('fame.nightDone') : t('fame.nightBtn')}
              </button>
            ) : undefined
          }
        >
          {f.legends.length === 0 ? (
            <p className="small muted" style={{ margin: 0 }}>{t('fame.noLegends')}</p>
          ) : (
            f.legends.map((l) => <LegendCard key={l.playerId} l={l} color={color} text={text} />)
          )}
          {f.legends.length > 0 && <p className="small muted" style={{ margin: '8px 0 0' }}>{t('fame.nightHint')}</p>}
        </Card>

        {f.future.length > 0 && (
          <Card title={t('fame.future')} tight>
            {f.future.map((l) => (
              <FutureRow key={l.playerId} l={l} need={r.legendSeasons} />
            ))}
          </Card>
        )}

        <Records club={f.clubRecords} league={f.leagueRecords} career={f.careerRecords} />

        <Card title={t('fame.howTitle')} className="full">
          <p className="small" style={{ margin: 0 }}>
            <Stars level={1} /> {t('fame.how1', { s: r.legendSeasons, pir: r.legendPir })}
          </p>
          <p className="small" style={{ margin: '6px 0 0' }}>
            <Stars level={2} /> {t('fame.how2', { s: r.greatSeasons, w: r.greatWins, pir: r.greatPir, ls: r.longSeasons, lpir: r.longPir })}
          </p>
          <p className="small muted" style={{ margin: '6px 0 0' }}>{t('fame.how3')}</p>
        </Card>
      </main>
    </>
  );
}
