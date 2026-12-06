import { useContext, useEffect, useRef, type ReactNode } from 'react';
import { useI18n } from '../i18n';
import type { PlayerRow, TeamRef } from '../game/dto';
import { Icons } from './icons';
import { EmbeddedContext } from './app-context';
import { FlagName } from './Flag';
import { Face } from './Face';

export function TopBar({ title, sub, team, onBack, right }: { title: string; sub?: string; team?: TeamRef; onBack?: () => void; right?: ReactNode }) {
  const { t } = useI18n();
  const embedded = useContext(EmbeddedContext);
  if (embedded) return null;
  return (
    <header className="topbar">
      {onBack ? (
        <button className="iconbtn" style={{ marginLeft: -10 }} onClick={onBack} aria-label={t('back')}>
          <Icons.back />
        </button>
      ) : team ? (
        <Crest team={team} />
      ) : null}
      <div className="grow">
        <div className="title">{title}</div>
        {sub && <div className="sub">{sub}</div>}
      </div>
      {right}
    </header>
  );
}

export function Crest({ team, size = 38 }: { team: TeamRef; size?: number }) {
  return (
    <div className="crest" aria-hidden="true" style={{ background: team.colors[0], width: size, height: size, fontSize: size * 0.4 }}>
      {team.abbrev.slice(0, 3)}
    </div>
  );
}

export function Card({ title, action, children, tight, className }: { title?: ReactNode; action?: ReactNode; children: ReactNode; tight?: boolean; className?: string }) {
  return (
    <section className={`card${tight ? ' tight' : ''}${className ? ` ${className}` : ''}`}>
      {(title || action) && (
        <div className="card-head">
          {title && <h2>{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** Market value change at the latest update: ▲ +40 k€ (green) or ▼ −25 k€ (red); nothing when unchanged. */
export function ValueDelta({ d, size = 12 }: { d: number; size?: number }) {
  const { money, t } = useI18n();
  if (!d) return null;
  const up = d > 0;
  return (
    <span className="num" title={t('val.deltaHint')} style={{ fontSize: size, fontWeight: 700, color: up ? 'var(--green)' : '#dc2626', whiteSpace: 'nowrap' }}>
      {up ? '▲' : '▼'} {up ? '+' : '−'}
      {money(Math.abs(d))}
    </span>
  );
}

export function Pill({ tone, children }: { tone: 'good' | 'info' | 'bad' | 'warn' | 'neutral'; children: ReactNode }) {
  return <span className={`pill ${tone}`}>{children}</span>;
}

/** One player in a list: avatar, name, position/age, rating and a right-hand detail. */
export function PlayerLine({ p, onClick, right, highlight, extra, controls }: { p: PlayerRow; onClick: () => void; right?: ReactNode; highlight?: boolean; extra?: ReactNode; controls?: boolean }) {
  const { t, money } = useI18n();
  // With buttons of its own on the right, the line is not one big button (no buttons inside buttons).
  const Tag = controls ? 'div' : 'button';
  return (
    <Tag className="row" onClick={onClick} style={highlight ? { background: 'var(--accent-soft)' } : undefined}>
      <span className="dot has-face row-face">
        <Face id={p.id} name={p.name} age={p.age} size={44} />
        <b className="ovb num">{p.ovr}</b>
      </span>
      <div className="grow">
        <div className="name"><FlagName id={p.id} name={p.name} /></div>
        <div className="small muted">
          {p.position} · {t('pl.age', { n: p.age })} · POT {p.potLo === p.potHi ? p.potLo : `${p.potLo}–${p.potHi}`}
          {p.salary > 0 && <> · {money(p.salary)}</>}
        </div>
        {(p.injuryGames > 0 || p.listed || extra) && (
          <div style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
            {p.injuryGames > 0 && <Pill tone="bad">{t('ro.injured', { n: p.injuryGames })}</Pill>}
            {p.listed && <Pill tone="warn">{t('ro.listed')}</Pill>}
            {extra}
          </div>
        )}
      </div>
      {right ?? <span className="chev">›</span>}
    </Tag>
  );
}

/** Bottom sheet with a scrim; closes on scrim tap and Escape. */
export function Sheet({ onClose, children, label }: { onClose: () => void; children: ReactNode; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    ref.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="scrim" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={ref} onClick={(e) => e.stopPropagation()}>
        <div className="grabber" />
        {children}
      </div>
    </div>
  );
}

/** Number input with −/+ buttons sized for thumbs. */
export function Stepper({ value, onChange, step, min = 0, unit, label }: { value: number; onChange: (v: number) => void; step: number; min?: number; unit: string; label: string }) {
  const { num } = useI18n();
  return (
    <div className="stepper">
      <button className="iconbtn" aria-label={`${label} −`} onClick={() => onChange(Math.max(min, value - step))}>
        −
      </button>
      <div className="box">
        <input
          aria-label={label}
          inputMode="numeric"
          value={num(value)}
          onChange={(e) => {
            const v = Number(e.target.value.replace(/[^\d]/g, ''));
            if (Number.isFinite(v)) onChange(Math.max(min, v));
          }}
        />
        <span className="small muted">{unit}</span>
      </div>
      <button className="iconbtn" aria-label={`${label} +`} onClick={() => onChange(value + step)}>
        +
      </button>
    </div>
  );
}

export function BudgetBar({ used, budget }: { used: number; budget: number }) {
  const share = budget > 0 ? used / budget : 1;
  const color = share > 1 ? '#dc2626' : share > 0.9 ? 'var(--amber)' : 'var(--green)';
  const scale = Math.max(1.1, share * 1.05);
  return (
    <div className="budget" role="img" aria-label={`${Math.round(share * 100)} %`}>
      <div style={{ width: `${Math.min(100, (share / scale) * 100)}%`, background: color }} />
      <div className="mark" style={{ left: `${(1 / scale) * 100}%` }} />
    </div>
  );
}

export function Loading() {
  const { t } = useI18n();
  return <div className="center muted">{t('loading')}</div>;
}

/** Step size that feels right for an amount of money. */
export function moneyStep(v: number): number {
  if (v >= 2_000_000) return 100_000;
  if (v >= 500_000) return 25_000;
  if (v >= 100_000) return 10_000;
  return 5_000;
}
