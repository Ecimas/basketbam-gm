import { useI18n } from '../i18n';
import { Face } from './Face';
import type { JerseyPattern } from '@basketbam/engine';
import { Flag } from './Flag';
import type { RosterRow } from '../game/dto';
import { SLOTS, slotDistance } from './RosterLine';

/** Where each starting slot stands on a half court, in % of the court box (basket at the bottom). */
const SPOT: Record<(typeof SLOTS)[number], { x: number; y: number }> = {
  PG: { x: 50, y: 14 },
  SG: { x: 85, y: 33 },
  SF: { x: 15, y: 33 },
  PF: { x: 74, y: 66 },
  C: { x: 30, y: 74 },
};

function lastName(name: string): string {
  const parts = name.split(' ');
  return parts.length > 1 ? parts.slice(1).join(' ') : name;
}

/**
 * The starting five drawn on a half court, each at his slot's spot with the
 * position's plain-language name. Tapping a player selects him (to swap).
 */
export function Court({ starters, picked, onTap, captainId, kit }: { starters: RosterRow[]; picked: string | null; onTap: (p: RosterRow) => void; captainId?: string | null; kit?: { colors: [string, string]; pattern?: JerseyPattern } }) {
  const { t } = useI18n();
  return (
    <div className="court" role="group" aria-label={t('ro.court')}>
      <svg viewBox="0 0 100 94" preserveAspectRatio="none" aria-hidden="true">
        <rect x="1" y="1" width="98" height="92" rx="2" className="ln" />
        {/* Paint and free-throw circle. */}
        <rect x="34" y="55" width="32" height="38" className="paint" />
        <circle cx="50" cy="55" r="12" className="ln" />
        {/* Three-point line: corners, then the arc. */}
        <path d="M 7 93 L 7 70 A 46 46 0 0 1 93 70 L 93 93" className="ln" />
        {/* Restricted area, backboard and hoop. */}
        <path d="M 43 85 A 7 7 0 0 1 57 85" className="ln" />
        <line x1="44" y1="88" x2="56" y2="88" className="board" />
        <circle cx="50" cy="85" r="2.4" className="hoop" />
      </svg>
      {starters.slice(0, 5).map((p, i) => {
        const slot = SLOTS[i]!;
        const s = SPOT[slot];
        const off = slotDistance(p.position, slot);
        const cls = ['tok', picked === p.id ? 'on' : '', p.injuryGames > 0 ? 'hurt' : off > 1 ? 'bad' : off === 1 ? 'warn' : ''].filter(Boolean).join(' ');
        return (
          <button key={p.id} className={cls} style={{ left: `${s.x}%`, top: `${s.y}%` }} onClick={() => onTap(p)} aria-label={`${t(`ro.posName.${slot}`)}: ${p.name}, OVR ${p.ovr}`}>
            <span className="dot has-face">
              <Face id={p.id} name={p.name} age={p.age} kit={kit} size={52} />
              <b className="ovb num">{p.ovr}</b>
            </span>
            <span className="nm">
              {lastName(p.name)}
              {p.id === captainId && <span className="cap">C</span>}
            </span>
            <span className="role">{p.injuryGames > 0 ? `🤕 ${t('ro.injured', { n: p.injuryGames })}` : <><Flag id={p.id} name={p.name} size={13} />{t(`ro.posName.${slot}`)}</>}</span>
            {p.injuryGames === 0 && <Fresh v={p.fitness} />}
          </button>
        );
      })}
    </div>
  );
}

/** Small freshness bar under a player token. */
export function Fresh({ v }: { v: number }) {
  const color = v >= 85 ? 'var(--green)' : v >= 70 ? 'var(--blue)' : v >= 55 ? 'var(--amber)' : '#dc2626';
  return (
    <span className="fresh" role="img" aria-label={`${v} %`}>
      <i style={{ width: `${v}%`, background: color }} />
    </span>
  );
}
