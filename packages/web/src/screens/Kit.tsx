import { useEffect, useState } from 'react';
import { JERSEY_PATTERNS, type JerseyPattern } from '@basketbam/engine';
import { useI18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Loading, TopBar } from '../ui/components';
import { JerseyArt } from '../ui/Jersey';
import { Face } from '../ui/Face';

const BASES = ['#1d4ed8', '#1e3a8a', '#0ea5e9', '#b91c1c', '#9f1239', '#be185d', '#c2410c', '#f59e0b', '#a16207', '#15803d', '#047857', '#0f766e', '#7c3aed', '#4c1d95', '#111827', '#334155', '#ffffff'];
const ACCENTS = ['#ffffff', '#111827', '#facc15', '#f59e0b', '#ef4444', '#1d4ed8', '#22c55e', '#94a3b8', '#c2410c', '#7c3aed'];

function Swatches({ list, value, other, onPick, label }: { list: string[]; value: string; other: string; onPick: (c: string) => void; label: string }) {
  const { t } = useI18n();
  const custom = !list.includes(value);
  return (
    <div className="kit-sw" role="group" aria-label={label}>
      {list.map((c) => (
        <button key={c} className="swatch" style={{ background: c }} aria-label={c} aria-pressed={c === value} disabled={c === other} onClick={() => onPick(c)} />
      ))}
      <label className="swatch kit-other" aria-pressed={custom} style={custom ? { background: value } : undefined} title={t('kit.other')}>
        <span aria-hidden="true">{custom ? '' : '🎨'}</span>
        <input type="color" value={value} aria-label={t('kit.other')} onChange={(e) => e.target.value.toLowerCase() !== other && onPick(e.target.value.toLowerCase())} />
      </label>
    </div>
  );
}

/** Club > Apranga: the manager designs the club's shirt; the club colours follow it. */
export function KitPage() {
  const { t } = useI18n();
  const { api, act, toast, close } = useApp();
  const r = useData((a) => a.roster());
  const [pattern, setPattern] = useState<JerseyPattern>('plain');
  const [base, setBase] = useState('#1d4ed8');
  const [accent, setAccent] = useState('#ffffff');
  const team = r?.team;
  useEffect(() => {
    if (!team) return;
    setPattern(team.pattern ?? 'plain');
    setBase(team.colors[0].toLowerCase());
    setAccent(team.colors[1].toLowerCase());
  }, [team?.pattern, team?.colors[0], team?.colors[1]]);
  if (!r || !team) return <><TopBar title={t('sec.kit')} onBack={close} /><Loading /></>;

  const model = r.rotation.find((p) => p.id === r.captainId) ?? r.rotation[0];
  const changed = pattern !== (team.pattern ?? 'plain') || base !== team.colors[0].toLowerCase() || accent !== team.colors[1].toLowerCase();
  const kit = { colors: [base, accent] as [string, string], pattern };
  const save = () =>
    act(async () => {
      const res = await api.setJersey({ pattern, base, accent });
      toast(res.ok ? t('kit.saved') : t(`reason.${res.reason}` as Key));
    });

  return (
    <>
      <TopBar team={team} title={t('sec.kit')} sub={team.name} onBack={close} />
      <main className="content">
        <section className="card full kit-hero">
          <div className="kit-stage">
            <JerseyArt pattern={pattern} base={base} accent={accent} number={7} label={team.abbrev} size={150} />
            {model && (
              <div className="kit-model">
                <Face id={model.id} name={model.name} age={model.age} kit={kit} size={96} />
                <span className="small muted">{model.name.split(' ').slice(-1)[0]}</span>
              </div>
            )}
          </div>
          <p className="small muted" style={{ margin: '8px 0 0' }}>{t('kit.hint')}</p>
        </section>

        <Card title={t('kit.pattern')} className="full">
          <div className="kit-pats">
            {JERSEY_PATTERNS.map((p) => (
              <button key={p} className="kit-pat" aria-pressed={p === pattern} onClick={() => setPattern(p)}>
                <JerseyArt pattern={p} base={base} accent={accent} size={58} />
                <span>{t(`kit.pat.${p}` as Key)}</span>
              </button>
            ))}
          </div>
        </Card>

        <Card title={t('kit.base')} className="full">
          <Swatches list={BASES} value={base} other={accent} onPick={setBase} label={t('kit.base')} />
        </Card>
        <Card title={t('kit.accent')} className="full">
          <Swatches list={ACCENTS} value={accent} other={base} onPick={setAccent} label={t('kit.accent')} />
        </Card>

        <div className="full kit-save">
          <button className="btn primary big" style={{ width: '100%' }} disabled={!changed} onClick={save}>
            {t('kit.save')}
          </button>
        </div>
      </main>
    </>
  );
}
