import { useI18n } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Loading, Sheet } from '../ui/components';
import { RosterLine, SLOTS } from '../ui/RosterLine';

/** Put a player into the starting five: pick whose place he takes (they swap places). */
export function StarterSheet({ playerId }: { playerId: string }) {
  const { t } = useI18n();
  const { api, act, close, toast } = useApp();
  const r = useData((a) => a.roster());
  const label = t('st5.title');
  if (!r) return <Sheet onClose={close} label={label}><Loading /></Sheet>;
  const ids = r.rotation.map((p) => p.id);
  const me = r.rotation.find((p) => p.id === playerId);
  const k = ids.indexOf(playerId);

  const swap = (target: string) =>
    act(async () => {
      const a = ids.indexOf(target);
      const next = [...ids];
      next[a] = playerId;
      next[k] = target;
      const res = await api.setRotation(next);
      if (res.ok) {
        toast(t('st5.done', { player: me?.name ?? '' }));
        close();
      }
    });

  return (
    <Sheet onClose={close} label={label}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div className="num" style={{ fontSize: 22, fontWeight: 700 }}>{label}</div>
          <div className="small muted">{k >= 0 && k < 5 ? t('st5.already', { slot: SLOTS[k]! }) : t('st5.lead', { player: me?.name ?? '' })}</div>
        </div>
        <button className="linkbtn" onClick={close}>
          {t('close')}
        </button>
      </div>
      {me && me.injuryGames > 0 && <div className="bad small">{t('st5.injured')}</div>}
      <div>
        {r.rotation.slice(0, 5).map((p, i) => (
          <RosterLine
            key={p.id}
            p={p}
            slot={SLOTS[i]}
            highlight={p.id === playerId}
            onClick={() => p.id !== playerId && swap(p.id)}
            right={<span className="num muted" style={{ width: 28, textAlign: 'right', fontSize: 16 }}>{SLOTS[i]}</span>}
          />
        ))}
      </div>
      <div className="small muted">{t('st5.hint')}</div>
    </Sheet>
  );
}
