import { useState } from 'react';
import { useI18n } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Loading, PlayerLine, TopBar } from '../ui/components';
import type { RosterRow } from '../game/dto';
import { RosterLine, SLOTS, slotDistance } from '../ui/RosterLine';
import { Court } from '../ui/Court';
import { DepthSummary } from './Depth';

/** Pick the captain: he plays with a small edge that rises and falls with his morale, and feels the pressure. */
function CaptainCard({ players, captainId }: { players: RosterRow[]; captainId: string | null }) {
  const { t } = useI18n();
  const { api, act, toast } = useApp();
  const cap = players.find((p) => p.id === captainId);
  return (
    <Card title={t('cap.title')} className="full">
      <select
        className="input"
        style={{ width: '100%', minHeight: 44, fontSize: 16 }}
        value={captainId ?? ''}
        aria-label={t('cap.title')}
        onChange={(e) => {
          const id = e.target.value;
          if (!id) return;
          void act(async () => {
            const res = await api.setCaptain(id);
            if (!res.ok) toast(t(`reason.${res.reason}` as never));
            else toast(t('cap.set', { player: players.find((p) => p.id === id)?.name ?? '' }));
          });
        }}
      >
        {!cap && <option value="">{t('cap.none')}</option>}
        {players.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} · {p.position} · {p.ovr} · {t('cap.moraleShort', { n: p.morale })}
          </option>
        ))}
      </select>
      <p className="small muted" style={{ margin: '8px 0 0' }}>{cap ? t('cap.status', { player: cap.name, n: cap.morale }) : t('cap.pickHint')}</p>
      <details className="posinfo">
        <summary>{t('cap.what')}</summary>
        <p className="small" style={{ margin: '6px 0' }}>{t('cap.hint')}</p>
      </details>
    </Card>
  );
}

/** Players registered for a game (European rules). */
const SQUAD = 12;

export function RosterScreen() {
  const { t } = useI18n();
  const { api, act, open } = useApp();
  const r = useData((a) => a.roster());
  const [reorder, setReorder] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  if (!r) return <Loading />;

  const ids = r.rotation.map((p) => p.id);
  const tap = (p: RosterRow) => {
    if (!picked) return reorder ? setPicked(p.id) : open({ kind: 'player', id: p.id });
    if (picked === p.id) return setPicked(null);
    swap(picked, p.id);
  };

  const swap = (x: string, y: string) => {
    const a = ids.indexOf(x);
    const b = ids.indexOf(y);
    if (a < 0 || b < 0) return;
    const next = [...ids];
    next[a] = y;
    next[b] = x;
    setPicked(null);
    void act(() => api.setRotation(next));
  };

  const tapCourt = (p: RosterRow) => {
    if (!picked) return setPicked(p.id);
    if (picked === p.id) return setPicked(null);
    swap(picked, p.id);
  };
  const pickedRow = picked ? r.rotation.find((p) => p.id === picked) : undefined;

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

  const arrows = (p: RosterRow) => {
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

  const slotLabel = (p: RosterRow, slot: (typeof SLOTS)[number]) => {
    const d = slotDistance(p.position, slot);
    return <span className={`num slot${d > 1 ? ' bad' : d === 1 ? ' warn' : ' muted'}`}>{slot}</span>;
  };

  const section = (title: string, list: RosterRow[], offset: number, hint?: string) =>
    list.length > 0 && (
      <Card title={title} tight className={offset === 0 ? 'full' : undefined}>
        {hint && <p className="small muted" style={{ margin: '0 0 4px' }}>{hint}</p>}
        {list.map((p, k) => {
          const slot = offset === 0 ? SLOTS[k] : undefined;
          return (
            <RosterLine
              key={p.id}
              p={p}
              slot={slot}
              onClick={() => tap(p)}
              highlight={picked === p.id}
              controls={reorder}
              right={reorder ? arrows(p) : slot ? slotLabel(p, slot) : undefined}
              captain={p.id === r.captainId}
            />
          );
        })}
      </Card>
    );

  return (
    <>
      <TopBar team={r.team} title={t('tab.roster')} sub={t('ro.count', { n: r.rotation.length + r.secondTeam.length, min: r.rosterMin, max: r.rosterMax })} />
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
        {r.squadWarnings.length > 0 && (
          <Card className="full remind" title={t('rem.title')}>
            {r.squadWarnings.map((w) => (
              <p key={w.playerId} className="small" style={{ margin: '0 0 6px' }}>
                {t(w.starter ? 'rem.starter' : 'rem.bench', { player: w.name, n: w.injuryGames })}
              </p>
            ))}
            <p className="small muted" style={{ margin: '0 0 8px' }}>{t('rem.hint')}</p>
            <button className="btn" style={{ width: '100%' }} onClick={() => act(() => api.autoLineup())}>
              {t('rem.auto')}
            </button>
          </Card>
        )}
        <CaptainCard players={[...r.rotation, ...r.secondTeam]} captainId={r.captainId} />
        <Card title={t('ro.court')} className="full">
          <Court starters={r.rotation} picked={picked} onTap={tapCourt} />
          {pickedRow ? (
            <div className="pickbar">
              <div className="small">{t('ro.pickedHint', { player: pickedRow.name })}</div>
              <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                <button className="btn" style={{ flex: 1 }} onClick={() => open({ kind: 'player', id: pickedRow.id })}>
                  {t('ro.openPlayer')}
                </button>
                <button className="btn" style={{ flex: 1 }} onClick={() => setPicked(null)}>
                  {t('ro.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <p className="small muted" style={{ margin: '8px 0 0' }}>{t('ro.courtHint')}</p>
          )}
          <details className="posinfo">
            <summary>{t('ro.posWhat')}</summary>
            {SLOTS.map((s) => (
              <p key={s} className="small" style={{ margin: '6px 0' }}>
                <b>{t(`ro.posName.${s}`)} ({s})</b> – {t(`ro.posInfo.${s}`)}
              </p>
            ))}
            <p className="small muted" style={{ margin: '6px 0' }}>{t('ro.posColors')}</p>
          </details>
        </Card>
        <DepthSummary r={r} />
        {section(t('ro.starters'), r.rotation.slice(0, 5), 0)}
        {section(t('ro.bench'), r.rotation.slice(5, SQUAD), 5, t('ro.benchHint', { n: SQUAD }))}
        {section(t('ro.deep'), r.rotation.slice(SQUAD), SQUAD, t('ro.deepHint', { n: SQUAD }))}
        {r.secondTeam.length > 0 && (
          <Card title={t('ro.secondTeam')} tight>
            <p className="small muted" style={{ margin: '0 0 4px' }}>{t('ro.secondTeamHint')}</p>
            {r.secondTeam.map((p) => (
              <PlayerLine key={p.id} p={p} onClick={() => open({ kind: 'player', id: p.id })} />
            ))}
          </Card>
        )}
        <Card title={t('ro.academy')} tight action={<button className="btn" onClick={() => open({ kind: 'page', page: 'youth' })}>{t('ro.youthOpen')}</button>}>
          {r.academy.length === 0 ? (
            <p className="small muted" style={{ marginTop: 0 }}>{t('yt.empty')}</p>
          ) : (
            r.academy.map((p) => <PlayerLine key={p.id} p={p} onClick={() => open({ kind: 'player', id: p.id })} />)
          )}
        </Card>
        <p className="small muted full" style={{ margin: 0 }}>{t('ro.legend')}</p>
      </main>
    </>
  );
}
