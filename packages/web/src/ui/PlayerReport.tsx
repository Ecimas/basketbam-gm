import { useI18n, type Key } from '../i18n';
import type { PlayerCard } from '../game/dto';

/** The coaches' view of a player: where his career is heading and what kind of person he is. */
export function PlayerReportView({ p }: { p: Pick<PlayerCard, 'report' | 'potLo' | 'potHi' | 'age'> }) {
  const { t } = useI18n();
  const r = p.report;
  const pot = p.potLo === p.potHi ? `${p.potLo}` : `${p.potLo}–${p.potHi}`;
  const outlookTone = r.outlook === 'grow' ? 'good' : r.outlook === 'decline' || r.outlook === 'declineFast' ? 'bad' : '';
  return (
    <div className="report">
      <div className={`outlook ${outlookTone}`}>
        <b>{t(`rp.out.${r.outlook}` as Key)}</b>
        <div className="small muted">{t(`rp.outText.${r.outlook}` as Key, { pot, age: p.age })}</div>
      </div>
      {r.known ? (
        r.traits.length > 0 ? (
          <ul>
            {r.traits.map((x) => (
              <li key={x.key} className={x.tone}>
                {t(`rp.${x.key}.${x.level}` as Key)}
              </li>
            ))}
          </ul>
        ) : (
          <div className="small muted">{t('rp.plain')}</div>
        )
      ) : (
        <div className="small muted">{t('rp.unknown')}</div>
      )}
    </div>
  );
}
