import { useState } from 'react';
import { useI18n } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Loading, PlayerLine, TopBar } from '../ui/components';
import type { PlayerRow } from '../game/dto';

export function RosterScreen() {
  const { t } = useI18n();
  const { api, act, open } = useApp();
  const r = useData((a) => a.roster());
  const [reorder, setReorder] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  if (!r) return <Loading />;

  const ids = r.rotation.map((p) => p.id);
  const tap = (p: PlayerRow) => {
    if (!reorder) return open({ kind: 'player', id: p.id });
    if (!picked) return setPicked(p.id);
    if (picked === p.id) return setPicked(null);
    const a = ids.indexOf(picked);
    const b = ids.indexOf(p.id);
    const next = [...ids];
    next[a] = p.id;
    next[b] = picked;
    setPicked(null);
    void act(() => api.setRotation(next));
  };

  const move = (id: string, dir: -1 | 1) => {
    const a = ids.indexOf(id);
    const b = a + dir;
    if (b < 0 || b >= ids.length) return;
    const next = [...ids];
    next[a] = ids[b]!;
    next[b] = id;
    setPicked(null);
    void act(() => api.setRotation(next));
  };

  const arrows = (p: PlayerRow) => {
    const k = ids.indexOf(p.id);
    const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
    return (
      <span style={{ display: 'flex', gap: 4 }} onClick={stop}>
        <button aria-label={t('ro.up')} className={`arrow${k === 0 ? ' off' : ''}`} onClick={() => move(p.id, -1)}>
          ▲
        </button>
        <button aria-label={t('ro.down')} className={`arrow${k === ids.length - 1 ? ' off' : ''}`} onClick={() => move(p.id, 1)}>
          ▼
        </button>
      </span>
    );
  };

  const section = (title: string, list: PlayerRow[], offset: number) =>
    list.length > 0 && (
      <Card title={title} tight className={offset === 0 ? 'full' : undefined}>
        {list.map((p, k) => (
          <PlayerLine
            key={p.id}
            p={p}
            onClick={() => tap(p)}
            highlight={picked === p.id}
            controls={reorder}
            right={reorder ? arrows(p) : offset === 0 ? <span className="num muted" style={{ width: 24, textAlign: 'right', fontSize: 16 }}>{['PG', 'SG', 'SF', 'PF', 'C'][k]}</span> : undefined}
          />
        ))}
      </Card>
    );

  return (
    <>
      <TopBar team={r.team} title={t('tab.roster')} sub={t('ro.count', { n: r.rotation.length, min: r.rosterMin, max: r.rosterMax })} />
      <main className="content">
        <div className="btngrid full">
          <button className="btn" onClick={() => open({ kind: 'tactics' })}>
            {t('ro.tactics')}
          </button>
          <button className="btn" onClick={() => act(() => api.autoLineup())}>
            {t('ro.auto')}
          </button>
          <button
            className={`btn${reorder ? ' primary' : ''}`}
            aria-pressed={reorder}
            onClick={() => {
              setReorder(!reorder);
              setPicked(null);
            }}
          >
            {reorder ? t('ro.done') : t('ro.reorder')}
          </button>
        </div>
        {reorder && <p className="small muted full" style={{ margin: 0 }}>{t('ro.reorderHint')}</p>}
        {section(t('ro.starters'), r.rotation.slice(0, 5), 0)}
        {section(t('ro.bench'), r.rotation.slice(5, 10), 5)}
        {section(t('ro.deep'), r.rotation.slice(10), 10)}
        {r.academy.length > 0 && (
          <Card title={t('ro.academy')} tight>
            {r.academy.map((p) => (
              <PlayerLine key={p.id} p={p} onClick={() => open({ kind: 'player', id: p.id })} />
            ))}
          </Card>
        )}
      </main>
    </>
  );
}
