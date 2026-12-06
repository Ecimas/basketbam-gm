import { useState } from 'react';
import { useI18n, type I18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Loading, Pill } from '../ui/components';
import type { LeagueStatsDto, PlayerStatKey, TeamStatKey, TeamStatsRow } from '../game/dto';
import { FlagName } from '../ui/Flag';

const TEAM_KEYS: TeamStatKey[] = ['net', 'ortg', 'drtg', 'pace', 'ppg', 'oppPpg', 'efg', 'ts', 'threePct', 'threeRate', 'ftRate', 'tovPct', 'orbPct', 'drbPct', 'astPct', 'oppEfg', 'oppTovPct', 'stlPct', 'rpg', 'apg', 'pir'];
const PLAYER_KEYS: PlayerStatKey[] = ['pir', 'ppg', 'rpg', 'apg', 'spg', 'bpg', 'tpmPg', 'ts', 'efg', 'threePct', 'ftPct', 'mpg', 'pm'];
const PCT = new Set<string>(['efg', 'ts', 'threePct', 'threeRate', 'ftRate', 'orbPct', 'drbPct', 'astPct', 'oppEfg', 'ftPct']);
const SIGNED = new Set<string>(['net', 'pm']);

/** Attack and defence at a glance: the four factors EuroLeague analysts use. */
const ATTACK: TeamStatKey[] = ['ppg', 'efg', 'ts', 'tovPct', 'orbPct', 'ftRate', 'astPct'];
const DEFENCE: TeamStatKey[] = ['oppPpg', 'oppEfg', 'oppTovPct', 'drbPct', 'stlPct'];

export function fmtStat(i18n: I18n, key: string, v: number): string {
  if (PCT.has(key)) return `${i18n.num(v * 100, 1)}%`;
  const s = i18n.num(v, 1);
  return SIGNED.has(key) && v > 0 ? `+${s}` : s;
}

const teamLabel = (k: TeamStatKey): Key => `st.t.${k}` as Key;
const teamHelp = (k: TeamStatKey): Key => `st.th.${k}` as Key;
const playerLabel = (k: PlayerStatKey): Key => `st.p.${k}` as Key;
const playerHelp = (k: PlayerStatKey): Key => `st.ph.${k}` as Key;

export function LeagueStatsView({ divisionKey, onDivision }: { divisionKey?: string; onDivision: (key: string) => void }) {
  const i18n = useI18n();
  const { t, division } = i18n;
  const [who, setWho] = useState<'teams' | 'players'>('teams');
  const s = useData((a) => a.leagueStats(divisionKey), [divisionKey]);
  if (!s) return <Loading />;
  return (
    <>
      <div className="chips full">
        {s.divisions.map((d) => (
          <button key={d.key} className="chip" aria-pressed={d.key === s.division.key} onClick={() => onDivision(d.key)}>
            {division(d.tier, d.index)}
          </button>
        ))}
      </div>
      <div className="seg full">
        <button aria-pressed={who === 'teams'} onClick={() => setWho('teams')}>{t('st.teams')}</button>
        <button aria-pressed={who === 'players'} onClick={() => setWho('players')}>{t('st.players')}</button>
      </div>
      {s.rows.length === 0 ? (
        <Card className="full">
          <p className="muted" style={{ margin: 0 }}>{t('st.empty')}</p>
        </Card>
      ) : who === 'teams' ? (
        <TeamsView s={s} />
      ) : (
        <PlayersView s={s} />
      )}
    </>
  );
}

function RankPill({ rank, of }: { rank: number; of: number }) {
  const { t } = useI18n();
  const tone = rank <= Math.ceil(of / 4) ? 'good' : rank > of - Math.ceil(of / 4) ? 'bad' : 'neutral';
  return <Pill tone={tone}>{t('st.rank', { rank, of })}</Pill>;
}

function TeamsView({ s }: { s: LeagueStatsDto }) {
  const i18n = useI18n();
  const { t } = i18n;
  const [key, setKey] = useState<TeamStatKey>('net');
  const mine = s.rows.find((r) => r.team.isMine);
  const n = s.rows.length;
  const low = key === 'drtg' || key === 'oppPpg' || key === 'tovPct' || key === 'oppEfg';
  const sorted = [...s.rows].sort((a, b) => a.ranks[key] - b.ranks[key]);
  const pick = (k: TeamStatKey) => {
    setKey(k);
    document.getElementById('st-rank')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  return (
    <>
      {mine && <MyTeamCard r={mine} of={n} onPick={pick} />}
      <Card className="full" title={<span id="st-rank">{t('st.ranking')}</span>}>
        <div className="chips" style={{ marginBottom: 10 }}>
          {TEAM_KEYS.map((k) => (
            <button key={k} className="chip" aria-pressed={k === key} onClick={() => setKey(k)}>
              {t(teamLabel(k))}
            </button>
          ))}
        </div>
        <p className="small muted" style={{ margin: '0 0 8px' }}>
          {t(teamHelp(key))} {low ? t('st.lowBetter') : ''}
        </p>
        <table className="tbl">
          <thead>
            <tr>
              <th style={{ width: 32 }}>#</th>
              <th>{t('lg.team')}</th>
              <th className="n">{t('st.wl')}</th>
              <th className="n">{t(teamLabel(key))}</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.team.id} className={r.team.isMine ? 'me' : undefined}>
                <td>{r.ranks[key]}</td>
                <td>{r.team.name}</td>
                <td className="n" style={{ fontSize: 13 }}>{r.w}–{r.l}</td>
                <td className="n">{fmtStat(i18n, key, r.values[key])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Glossary />
    </>
  );
}

function MyTeamCard({ r, of, onPick }: { r: TeamStatsRow; of: number; onPick: (k: TeamStatKey) => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const tile = (k: TeamStatKey) => (
    <button className="tile" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => onPick(k)}>
      <div className="k">{t(teamLabel(k))}</div>
      <div className="v">{fmtStat(i18n, k, r.values[k])}</div>
      <div style={{ marginTop: 4 }}>
        <RankPill rank={r.ranks[k]} of={of} />
      </div>
    </button>
  );
  const line = (k: TeamStatKey) => (
    <button key={k} className="kv" style={{ width: '100%', background: 'none', border: 0, borderTop: '1px solid var(--line2)', font: 'inherit', color: 'inherit', cursor: 'pointer', alignItems: 'center' }} onClick={() => onPick(k)}>
      <span>{t(teamLabel(k))}</span>
      <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <b style={{ fontFamily: 'var(--num)' }}>{fmtStat(i18n, k, r.values[k])}</b>
        <RankPill rank={r.ranks[k]} of={of} />
      </span>
    </button>
  );
  return (
    <Card className="full" title={t('st.mine', { team: r.team.name })}>
      <div className="tiles">
        {tile('net')}
        {tile('ortg')}
        {tile('drtg')}
        {tile('pace')}
      </div>
      <p className="small muted" style={{ margin: '10px 0 4px' }}>{t('st.mineNote', { games: r.games })}</p>
      <h3 className="small" style={{ margin: '12px 0 0' }}>{t('st.attack')}</h3>
      {ATTACK.map(line)}
      <h3 className="small" style={{ margin: '12px 0 0' }}>{t('st.defence')}</h3>
      {DEFENCE.map(line)}
    </Card>
  );
}

function PlayersView({ s }: { s: LeagueStatsDto }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { open } = useApp();
  const [key, setKey] = useState<PlayerStatKey>('pir');
  const rows = s.leaders[key];
  return (
    <>
      <Card className="full" title={t('st.leaders')}>
        <div className="chips" style={{ marginBottom: 10 }}>
          {PLAYER_KEYS.map((k) => (
            <button key={k} className="chip" aria-pressed={k === key} onClick={() => setKey(k)}>
              {t(playerLabel(k))}
            </button>
          ))}
        </div>
        <p className="small muted" style={{ margin: '0 0 8px' }}>
          {t(playerHelp(key))} {t('st.perGame')} {t('st.minGames', { n: s.minGames })}
        </p>
        {rows.length === 0 ? (
          <p className="muted">{t('st.noLeaders')}</p>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th style={{ width: 32 }}>#</th>
                <th>{t('st.player')}</th>
                <th className="n">{t('st.gp')}</th>
                <th className="n">{t(playerLabel(key))}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p, i) => (
                <tr key={p.id} className={p.team?.isMine ? 'me' : undefined} onClick={() => open({ kind: 'player', id: p.id })} style={{ cursor: 'pointer' }}>
                  <td>{i + 1}</td>
                  <td>
                    <div style={{ fontWeight: 600 }}><FlagName id={p.id} name={p.name} /></div>
                    <div className="small muted">
                      {p.team?.abbrev} · {p.position} · {p.age}
                    </div>
                  </td>
                  <td className="n" style={{ fontSize: 13 }}>{p.gp}</td>
                  <td className="n">{fmtStat(i18n, key, p.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <Glossary />
    </>
  );
}

function Glossary() {
  const { t } = useI18n();
  return (
    <Card className="full">
      <details>
        <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{t('st.glossary')}</summary>
        <p className="small" style={{ marginTop: 10 }}>{t('st.gl.poss')}</p>
        {(['net', 'ortg', 'drtg', 'pace', 'efg', 'ts', 'tovPct', 'orbPct', 'ftRate'] as TeamStatKey[]).map((k) => (
          <p key={k} className="small" style={{ margin: '8px 0' }}>
            <b>{t(teamLabel(k))}.</b> {t(teamHelp(k))}
          </p>
        ))}
        <p className="small" style={{ margin: '8px 0' }}>
          <b>{t('st.p.pir')}.</b> {t('st.ph.pir')}
        </p>
        <p className="small" style={{ margin: '8px 0' }}>{t('st.gl.factors')}</p>
      </details>
    </Card>
  );
}
