import { useEffect, useState } from 'react';
import type { Tactics } from '@basketbam/engine';
import { useI18n, type Key } from '../i18n';
import { useApp } from '../ui/app-context';
import { Sheet } from '../ui/components';

const OPTIONS: { key: keyof Tactics; values: string[] }[] = [
  { key: 'pace', values: ['slow', 'normal', 'fast'] },
  { key: 'focus', values: ['balanced', 'three', 'inside'] },
  { key: 'defense', values: ['man', 'zone'] },
];

export function TacticsSheet() {
  const { t } = useI18n();
  const { api, act, close } = useApp();
  const [tac, setTac] = useState<Tactics | null>(null);
  useEffect(() => {
    api.roster().then((r) => setTac(r.tactics));
  }, [api]);
  return (
    <Sheet onClose={close} label={t('ro.tactics')}>
      <div className="num" style={{ fontSize: 24, fontWeight: 700 }}>
        {t('ro.tactics')}
      </div>
      {tac &&
        OPTIONS.map((o) => (
          <div key={o.key}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{t(`tac.${o.key}` as Key)}</div>
            <div className="seg">
              {o.values.map((v) => (
                <button key={v} aria-pressed={tac[o.key] === v} onClick={() => setTac({ ...tac, [o.key]: v })}>
                  {t(`tac.${o.key}.${v}` as Key)}
                </button>
              ))}
            </div>
          </div>
        ))}
      <button
        className="btn primary big"
        disabled={!tac}
        onClick={() =>
          tac &&
          act(async () => {
            await api.setTactics(tac);
            close();
          })
        }
      >
        {t('save')}
      </button>
    </Sheet>
  );
}
