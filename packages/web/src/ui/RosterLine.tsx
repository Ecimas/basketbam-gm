import type { ReactNode } from 'react';
import { useI18n } from '../i18n';
import type { RosterRow } from '../game/dto';

type Position = RosterRow['position'];
import { Pill } from './components';
import { FitnessBar } from '../screens/Training';
import { FlagName } from './Flag';

export const SLOTS: Position[] = ['PG', 'SG', 'SF', 'PF', 'C'];
const SKILLS = ['sht', 'ins', 'ply', 'def', 'reb', 'sta'] as const;

/** How many positions away from his own a player is when he plays a slot (0 = his own). */
export function slotDistance(pos: Position, slot: Position): number {
  return Math.abs(SLOTS.indexOf(pos) - SLOTS.indexOf(slot));
}

function tone(v: number): string {
  return v >= 70 ? 'hi' : v < 45 ? 'lo' : '';
}

/**
 * One player on the roster screen: only what helps pick a lineup. Rating, position and
 * where he plays now, this season's numbers per game, recent form and his key skills.
 */
export function RosterLine({ p, onClick, right, highlight, controls, slot, captain }: { p: RosterRow; onClick: () => void; right?: ReactNode; highlight?: boolean; controls?: boolean; slot?: Position; captain?: boolean }) {
  const { t, num } = useI18n();
  const Tag = controls ? 'div' : 'button';
  const off = slot ? slotDistance(p.position, slot) : 0;
  return (
    <Tag className="row rl" onClick={onClick} style={highlight ? { background: 'var(--accent-soft)' } : undefined}>
      <div className="ovr">
        <b>{p.ovr}</b>
        <span>{t(`pos.${p.position}`)}</span>
      </div>
      <div className="grow">
        <div className="name">
          <FlagName id={p.id} name={p.name} />
          {captain && <span className="cap" title={t('cap.title')} aria-label={t('cap.title')}>C</span>}
          <span className="age">{t('pl.age', { n: p.age })}</span>
          {p.form && (
            <span className={`form ${p.form}`} title={t(`ro.form.${p.form}`)} aria-label={t(`ro.form.${p.form}`)}>
              {p.form === 'up' ? '▲' : p.form === 'down' ? '▼' : '▬'}
            </span>
          )}
        </div>
        <div className="small muted num rl-stats">
          {p.gp === 0 ? (
            t('ro.noGames')
          ) : (
            <>
              <span>
                <b>{num(p.mpg, 1)}</b> {t('st.min')}
              </span>
              <span>
                <b>{num(p.ppg, 1)}</b> {t('st.pts')}
              </span>
              <span>
                <b>{num(p.rpg, 1)}</b> {t('st.reb')}
              </span>
              <span>
                <b>{num(p.apg, 1)}</b> {t('st.ast')}
              </span>
              <span>
                <b>{num(p.eff, 1)}</b> {t('st.eff')}
              </span>
            </>
          )}
        </div>
        <div className="skills" aria-label={t('ro.skills')}>
          {SKILLS.map((k) => (
            <div key={k} className={tone(p.skills[k])}>
              <b className="num">{p.skills[k]}</b>
              <span>{t(`ro.sk.${k}`)}</span>
            </div>
          ))}
        </div>
        <div className="rl-cond">
          <span className="small muted">{t('ro.fitness')}</span>
          <FitnessBar v={p.fitness} />
          <b className="num">{p.fitness} %</b>
          {p.injuryGames === 0 && p.injuryRisk >= 0.04 && <Pill tone="warn">{t('ro.risk', { pct: num(p.injuryRisk * 100, 1) })}</Pill>}
          {p.injuryGames > 0 && <Pill tone="bad">{t('ro.injured', { n: p.injuryGames })}</Pill>}
          {p.morale >= 65 && <Pill tone="good">{t('mor.high')}</Pill>}
          {p.morale <= 35 && <Pill tone="warn">{t('mor.low')}</Pill>}
        </div>
        {slot && off > 0 && (
          <div style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
            <Pill tone={off > 1 ? 'bad' : 'warn'}>{t('ro.offPos', { slot, pos: p.position })}</Pill>
          </div>
        )}
      </div>
      {right ?? <span className="chev">›</span>}
    </Tag>
  );
}
