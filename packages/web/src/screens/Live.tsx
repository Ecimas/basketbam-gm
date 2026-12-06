import { useCallback, useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import { useApp } from '../ui/app-context';
import { Card, Crest, Loading, TopBar } from '../ui/components';
import type { LiveBenchDto, LiveBrief, LiveGameDto, LiveOrderDto, LivePlayerDto } from '../game/dto';
import { Replay } from './Replay';

/** How often a live screen asks the server for the newest plays. */
const POLL_MS = 4000;

function mmss(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.max(0, Math.round(sec - m * 60));
  return `${m}:${String(s).padStart(2, '0')}`;
}

function clockTime(iso: string, lang: string): string {
  return new Date(iso).toLocaleTimeString(lang === 'lt' ? 'lt-LT' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
}

/** Today screen: my game is on right now. Score refreshes while the card is shown. */
export function LiveCard({ brief, onFinishNow }: { brief: LiveBrief; onFinishNow?: () => void }) {
  const { t } = useI18n();
  const { api, open, refresh } = useApp();
  const [b, setB] = useState(brief);
  useEffect(() => setB(brief), [brief]);
  useEffect(() => {
    const id = setInterval(async () => {
      const nb = await api.liveBrief().catch(() => undefined);
      if (nb === undefined) return;
      if (nb === null) refresh();
      else setB(nb);
    }, POLL_MS * 2);
    return () => clearInterval(id);
  }, [api, refresh]);
  const period = b.period <= 4 ? t('rp.q', { n: b.period }) : t('rp.otShort', { n: b.period - 4 });
  return (
    <>
      <button className="live-card" onClick={() => open({ kind: 'live', id: b.gameId })}>
        <div className="top">
          <span className="live-badge">● {t('live.badge')}</span>
          <span className="num" style={{ fontSize: 16 }}>
            {period} · {mmss(b.clock)}
          </span>
        </div>
        <div className="sc">
          <div className="tm">
            <Crest team={b.home} size={44} />
            {b.home.name}
          </div>
          <div className="big">
            {b.score[0]}:{b.score[1]}
          </div>
          <div className="tm">
            <Crest team={b.away} size={44} />
            {b.away.name}
          </div>
        </div>
        <div className="go">▶ {t('live.watch')}</div>
      </button>
      {onFinishNow && (
        <button className="btn" style={{ width: '100%' }} onClick={onFinishNow}>
          {t('live.finishNow')}
        </button>
      )}
    </>
  );
}

/** A game being played now: the court, and my bench when it is my game. */
export function LiveScreen({ id }: { id: string }) {
  const { t, lang } = useI18n();
  const { api, close, open } = useApp();
  const [d, setD] = useState<LiveGameDto | null | undefined>(undefined);

  const load = useCallback(async () => {
    try {
      setD(await api.liveGame(id));
    } catch (e) {
      console.error(e);
    }
  }, [api, id]);

  useEffect(() => {
    void load();
    const h = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(h);
  }, [load]);

  // The game day has run: show the finished game's report instead.
  useEffect(() => {
    if (d !== null) return;
    const h = setTimeout(() => {
      close();
      open({ kind: 'report', id });
    }, 1200);
    return () => clearTimeout(h);
  }, [d, id, close, open]);

  if (d === undefined) return <><TopBar title={t('live.title')} onBack={close} /><Loading /></>;
  if (d === null)
    return (
      <>
        <TopBar title={t('live.title')} onBack={close} />
        <main className="content"><Card><p style={{ margin: 0 }}>{t('live.over')}</p></Card></main>
      </>
    );
  return (
    <>
      <TopBar title={`● ${t('live.title')}`} sub={d.finished ? t('live.over') : t('live.ends', { time: clockTime(d.endsAt, lang) })} onBack={close} />
      <main className="content">
        <Replay r={d.report} live />
        {d.bench && !d.finished && <Bench gameId={id} bench={d.bench} onCourt={d.onCourt[d.bench.side]} reload={load} />}
      </main>
    </>
  );
}

function energyColor(e: number): string {
  return e >= 0.8 ? 'var(--green)' : e >= 0.6 ? 'var(--amber)' : 'var(--red)';
}

/** My bench: who makes the subs, timeouts, substitutions and tactics. */
function Bench({ gameId, bench, onCourt, reload }: { gameId: string; bench: LiveBenchDto; onCourt: string[]; reload: () => Promise<void> }) {
  const { t } = useI18n();
  const { api, toast } = useApp();
  const [out, setOut] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const byId = new Map(bench.players.map((p) => [p.id, p]));

  const send = async (cmd: LiveOrderDto, note = true) => {
    setBusy(true);
    try {
      const r = await api.liveCommand(gameId, cmd);
      if (!r.ok) toast(t('live.err', { reason: r.reason ?? '?' }));
      else if (note && cmd.type !== 'control') toast(t('live.sent'));
      await reload();
      return r.ok;
    } catch {
      toast(t('live.err', { reason: 'network' }));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const tap = async (p: LivePlayerDto) => {
    if (busy) return;
    const isOn = onCourt.includes(p.id);
    if (isOn) {
      setOut(out === p.id ? null : p.id);
      return;
    }
    if (!out) {
      toast(t('live.pickOut'));
      return;
    }
    // Making a sub means taking the bench from the coach (he would undo it).
    if (bench.control === 'ai' && !(await send({ type: 'control', control: 'manual' }, false))) return;
    await send({ type: 'sub', outId: out, inId: p.id });
    setOut(null);
  };

  const row = (p: LivePlayerDto) => (
    <button key={p.id} className={`lb-row${out === p.id ? ' on' : ''}`} onClick={() => void tap(p)} disabled={busy}>
      <span className="pos">{p.position}</span>
      <span className="nm">{p.name}</span>
      <span className="lb-fouls" aria-label={`${p.fouls} ${t('live.fouls')}`}>{'●'.repeat(Math.min(5, p.fouls))}</span>
      <span className="lb-energy" aria-hidden="true">
        <i style={{ width: `${Math.round(p.energy * 100)}%`, background: energyColor(p.energy) }} />
      </span>
      <span className="lb-pts">{p.pts}</span>
    </button>
  );

  const pending = bench.pending
    .map((c) =>
      c.type === 'sub'
        ? t('live.subOrder', { in: byId.get(c.inId)?.name ?? '?', out: byId.get(c.outId)?.name ?? '?' })
        : c.type === 'timeout'
          ? t('live.timeout')
          : c.type === 'tactics'
            ? t('live.tactics')
            : null,
    )
    .filter(Boolean);
  const onList = onCourt.map((id) => byId.get(id)).filter((p): p is LivePlayerDto => !!p);
  const benchList = bench.players.filter((p) => !onCourt.includes(p.id));
  const tac = bench.tactics;
  const setTac = (k: 'pace' | 'focus' | 'defense', v: string) => void send({ type: 'tactics', tactics: { ...tac, [k]: v } });

  return (
    <>
      <Card tight>
        <div className="lb">
          <div className="lb-segs">
            <div>
              <div className="lbl">{t('live.subsBy')}</div>
              <div className="seg">
                <button aria-pressed={bench.control === 'ai'} disabled={busy} onClick={() => void send({ type: 'control', control: 'ai' })}>
                  🧑‍🏫 {t('live.coach')}
                </button>
                <button aria-pressed={bench.control === 'manual'} disabled={busy} onClick={() => void send({ type: 'control', control: 'manual' })}>
                  🙋 {t('live.me')}
                </button>
              </div>
              <p className="small muted" style={{ margin: '6px 0 0' }}>{bench.control === 'ai' ? t('live.coachNote') : t('live.meNote')}</p>
            </div>
          </div>
          <button className="btn" disabled={busy || bench.timeoutsLeft <= 0} onClick={() => void send({ type: 'timeout' })}>
            ⏸ {t('live.timeout')} · {t('live.timeoutsLeft', { n: bench.timeoutsLeft })}
          </button>
          {pending.length > 0 && (
            <div className="lb-pending">
              ⏳ {t('live.waiting')}: {pending.join(', ')}
            </div>
          )}
        </div>
      </Card>
      <Card title={t('live.onCourt')} tight>
        <p className="small muted" style={{ marginTop: 0 }}>{out ? t('live.pickIn', { name: byId.get(out)?.name ?? '' }) : t('live.pickOut')}</p>
        <div className="lb">{onList.map(row)}</div>
      </Card>
      <Card title={t('live.bench')} tight>
        <div className="lb">{benchList.map(row)}</div>
      </Card>
      <Card title={t('live.tactics')} tight>
        <div className="lb-segs">
          {(
            [
              ['pace', ['slow', 'normal', 'fast']],
              ['focus', ['balanced', 'three', 'inside']],
              ['defense', ['man', 'zone']],
            ] as const
          ).map(([k, opts]) => (
            <div key={k}>
              <div className="lbl">{t(`tac.${k}`)}</div>
              <div className="seg">
                {opts.map((v) => (
                  <button key={v} aria-pressed={tac[k] === v} disabled={busy} onClick={() => setTac(k, v)}>
                    {t(`tac.${k}.${v}` as 'tac.pace.slow')}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}
