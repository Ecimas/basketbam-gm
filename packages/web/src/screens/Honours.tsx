import { useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Crest, Loading, TopBar } from '../ui/components';
import type { AwardDto, AwardKind, RoundTeamDto } from '../game/dto';
import { FlagName } from '../ui/Flag';

const KINDS: AwardKind[] = ['mvp', 'young', 'defender'];

/** "3 turas" or "Atkrintamųjų 2 diena". */
export function roundLabel(r: Pick<RoundTeamDto, 'round' | 'playoff'>, t: ReturnType<typeof useI18n>['t']): string {
  return r.playoff ? t('hn.playoffDay', { n: r.round }) : t('hn.round', { n: r.round });
}

/** The best five of a game day: player of the round first, with his PIR and line. */
export function RoundTeamList({ team }: { team: RoundTeamDto }) {
  const { t } = useI18n();
  const { open } = useApp();
  return (
    <>
      {team.players.map((x, i) => (
        <button key={x.id} className={`row${x.team.isMine ? ' mine' : ''}`} onClick={() => open({ kind: 'player', id: x.id })}>
          <div className={`ovr${i === 0 ? ' best' : ''}`}>
            <b>{x.pir}</b>
            <span>PIR</span>
          </div>
          <div className="grow">
            <div className="name">
              <FlagName id={x.id} name={x.name} />
              {i === 0 && <span className="pill warn" style={{ marginLeft: 6 }}>{t('hn.best')}</span>}
            </div>
            <div className="small muted" style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
              <span>{x.position} ·</span>
              <Crest team={x.team} size={16} />
              <span>{x.team.name}</span>
            </div>
            <div className="small muted num">{t('hn.line', { pts: x.pts, reb: x.reb, ast: x.ast })}</div>
          </div>
          <span className="chev">›</span>
        </button>
      ))}
    </>
  );
}

function AwardRow({ a, rank, unit, digits = 1 }: { a: AwardDto; rank?: number; unit: string; digits?: number }) {
  const { t, num } = useI18n();
  const { open } = useApp();
  return (
    <button className={`row${a.team?.isMine ? ' mine' : ''}`} onClick={() => open({ kind: 'player', id: a.playerId })}>
      {rank !== undefined && <span className="num" style={{ width: 18, fontSize: 18, fontWeight: 700 }}>{rank}</span>}
      <div className="grow">
        <div className="name"><FlagName id={a.playerId} name={a.name} /></div>
        <div className="small muted" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {a.team && <Crest team={a.team} size={16} />}
          <span>{a.team?.name ?? t('pl.freeAgent')}</span>
        </div>
      </div>
      <div style={{ textAlign: 'right' }}>
        <div className="num" style={{ fontSize: 18, fontWeight: 700 }}>{num(a.value, digits)}</div>
        <div className="small muted">{unit}</div>
      </div>
    </button>
  );
}

export function HonoursPage() {
  const { t, division } = useI18n();
  const { close } = useApp();
  const h = useData((a) => a.honours());
  const [pick, setPick] = useState(0);
  if (!h) return <Loading />;
  const shown = h.rounds[Math.min(pick, h.rounds.length - 1)];
  const unit = (k: AwardKind) => (k === 'defender' ? t('hn.defUnit') : t('hn.pirUnit'));

  return (
    <>
      <TopBar title={t('hn.title')} sub={`${division(h.division.tier, h.division.index)} · ${t('hn.season', { n: h.season })}`} onBack={close} />
      <main className="content">
        <Card title={t('hn.roundTeam')} tight className="full">
          {!shown ? (
            <p className="small muted" style={{ marginTop: 0 }}>{t('hn.noRounds')}</p>
          ) : (
            <>
              {h.rounds.length > 1 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 6px' }}>
                  <button className="btn" disabled={pick >= h.rounds.length - 1} onClick={() => setPick(pick + 1)} aria-label={t('hn.prev')}>
                    ‹
                  </button>
                  <div className="grow" style={{ textAlign: 'center', fontWeight: 700 }}>{roundLabel(shown, t)}</div>
                  <button className="btn" disabled={pick === 0} onClick={() => setPick(pick - 1)} aria-label={t('hn.next')}>
                    ›
                  </button>
                </div>
              )}
              {h.rounds.length === 1 && <div style={{ fontWeight: 700, marginBottom: 6 }}>{roundLabel(shown, t)}</div>}
              <RoundTeamList team={shown} />
              <p className="small muted" style={{ margin: '6px 0 0' }}>{t('hn.roundHint')}</p>
            </>
          )}
        </Card>

        {h.leaders.length > 0 && (
          <Card title={t('hn.mostPicks')} tight>
            {h.leaders.map((l) => (
              <AwardRow key={l.playerId} a={{ kind: 'mvp', playerId: l.playerId, name: l.name, team: l.team, value: l.count }} unit={t('hn.times')} digits={0} />
            ))}
          </Card>
        )}

        {KINDS.map((k) => (
          <Card key={k} title={t(`hn.race.${k}` as Key)} tight>
            <p className="small muted" style={{ margin: '0 0 4px' }}>{t(`hn.how.${k}` as Key)}</p>
            {h.race[k].length === 0 ? (
              <p className="small muted" style={{ margin: 0 }}>{t('hn.noRace')}</p>
            ) : (
              h.race[k].map((a, i) => <AwardRow key={a.playerId} a={a} rank={i + 1} unit={unit(k)} />)
            )}
          </Card>
        ))}

        {h.past.length > 0 && (
          <Card title={t('hn.past')} tight className="full">
            {h.past.map((s) => (
              <div key={s.season}>
                <div className="small" style={{ fontWeight: 700, margin: '8px 0 2px' }}>{t('hn.season', { n: s.season })}</div>
                {s.awards.map((a) => (
                  <AwardRow key={a.kind} a={a} unit={t(`hn.award.${a.kind}` as Key)} />
                ))}
              </div>
            ))}
          </Card>
        )}
      </main>
    </>
  );
}
