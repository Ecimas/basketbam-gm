import { useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Crest, Loading, Pill, Sheet, TopBar } from '../ui/components';
import { PlayerReportView } from '../ui/PlayerReport';
import { POSITIONS, type Position } from '@basketbam/engine';
import type { LoanClause, LoanDto, LoanMarketRow, LoanReportDto, RosterSkills } from '../game/dto';
import { FlagName } from '../ui/Flag';

const CLAUSE_TONE: Record<LoanClause, 'good' | 'bad' | 'warn' | 'neutral'> = { none: 'neutral', ok: 'good', low: 'warn', broken: 'bad' };
/** Minutes bar scale: a full game is 40 minutes. */
const FULL = 40;
const LOAN_MINUTES = [0, 10, 15, 20, 25];

/** Team > Loans: my players at other clubs, players I borrowed and players I offer for a loan. */
export function LoansPage() {
  const { t } = useI18n();
  const { close, open } = useApp();
  const loans = useData((a) => a.loans());
  const listed = useData((a) => a.loanListings());
  const roster = useData((a) => a.roster());
  if (!loans || !listed || !roster) return <><TopBar title={t('ln.title')} onBack={close} /><Loading /></>;
  const out = loans.filter((l) => l.out);
  const inn = loans.filter((l) => !l.out);
  const nameOf = (id: string) => [...roster.rotation, ...roster.secondTeam].find((p) => p.id === id);
  return (
    <>
      <TopBar title={t('ln.title')} onBack={close} />
      <main className="content">
        {out.length === 0 && inn.length === 0 && listed.length === 0 && (
          <Card>
            <div className="muted" style={{ padding: '4px 0' }}>{t('ln.empty')}</div>
          </Card>
        )}
        {out.length > 0 && (
          <Card title={t('ln.out')} tight>
            {out.map((l) => (
              <LoanRow key={l.playerId} l={l} onClick={() => open({ kind: 'loan', playerId: l.playerId })} />
            ))}
          </Card>
        )}
        {listed.length > 0 && (
          <Card title={t('ln.listed')} tight>
            {listed.map((x) => {
              const p = nameOf(x.playerId);
              if (!p) return null;
              return (
                <button key={x.playerId} className="row" onClick={() => open({ kind: 'loanOffer', playerId: x.playerId })}>
                  <div className="grow">
                    <div className="name"><FlagName id={x.playerId} name={p.name} /></div>
                    <div className="small muted">
                      {p.position} · {t('pl.age', { n: p.age })} · {x.minMinutes ? t('ln.minN', { n: x.minMinutes }) : t('ln.noPromise')}
                    </div>
                  </div>
                  <span className="num" style={{ fontWeight: 700, fontSize: 20 }}>{p.ovr}</span>
                  <span className="chev">›</span>
                </button>
              );
            })}
          </Card>
        )}
        {inn.length > 0 && (
          <Card title={t('ln.in')} tight>
            {inn.map((l) => (
              <LoanRow key={l.playerId} l={l} onClick={() => open({ kind: 'loan', playerId: l.playerId })} />
            ))}
          </Card>
        )}
      </main>
    </>
  );
}

function OvrChange({ from, to }: { from: number; to: number }) {
  const d = to - from;
  return (
    <div style={{ textAlign: 'center', minWidth: 44 }}>
      <div className="num" style={{ fontSize: 24, fontWeight: 700, lineHeight: 1 }}>{to}</div>
      <div className={`small ${d > 0 ? 'good' : d < 0 ? 'bad' : 'muted'}`} style={{ fontWeight: 700 }}>
        {d > 0 ? `▲ ${d}` : d < 0 ? `▼ ${-d}` : '▬'}
      </div>
    </div>
  );
}

/** Minutes per game as a bar, with the promised minutes as a line. */
function MinutesBar({ mpg, promise, clause }: { mpg: number; promise: number; clause: LoanClause }) {
  const color = clause === 'broken' ? 'var(--red)' : clause === 'low' ? '#d97706' : 'var(--green)';
  return (
    <div style={{ position: 'relative', height: 10, background: 'var(--line2)', borderRadius: 5, overflow: 'visible' }}>
      <div style={{ width: `${Math.min(100, (mpg / FULL) * 100)}%`, height: '100%', background: color, borderRadius: 5 }} />
      {promise > 0 && (
        <div
          title={String(promise)}
          style={{ position: 'absolute', left: `${(promise / FULL) * 100}%`, top: -3, bottom: -3, width: 2, background: 'var(--ink)', borderRadius: 1 }}
        />
      )}
    </div>
  );
}

function LoanRow({ l, onClick }: { l: LoanDto; onClick: () => void }) {
  const { t, num } = useI18n();
  const club = l.out ? l.to : l.from;
  return (
    <button className="row" onClick={onClick} style={{ alignItems: 'center', gap: 10 }}>
      <Crest team={club} size={32} />
      <div className="grow">
        <div className="name"><FlagName id={l.playerId} name={l.name} /></div>
        <div className="small muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {l.position} · {l.out ? club.name : t('club.loanIn', { team: club.name, season: l.untilSeason })}
        </div>
        <div style={{ margin: '6px 0 4px' }}>
          <MinutesBar mpg={l.mpg} promise={l.minMinutes} clause={l.clause} />
        </div>
        <div className="small" style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <span>{l.teamGames ? t('ln.mpg', { n: num(l.mpg, 1) }) : t('ln.noGamesYet')}</span>
          {l.minMinutes > 0 && <Pill tone={CLAUSE_TONE[l.clause]}>{t(`ln.clause.${l.clause}` as Key)}</Pill>}
        </div>
      </div>
      <OvrChange from={l.ovrStart} to={l.ovr} />
      <span className="chev">›</span>
    </button>
  );
}

/** OVR after each game day, as a small line. */
function Trend({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const w = 300;
  const h = 60;
  const lo = Math.min(...values) - 1;
  const hi = Math.max(...values) + 1;
  const x = (i: number) => (i / (values.length - 1)) * w;
  const y = (v: number) => h - ((v - lo) / (hi - lo)) * h;
  const path = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const up = values.at(-1)! >= values[0]!;
  return (
    <svg viewBox={`-4 -6 ${w + 8} ${h + 12}`} style={{ width: '100%', height: 72, display: 'block' }} role="img" aria-label={values.join(', ')}>
      <line x1={0} x2={w} y1={y(values[0]!)} y2={y(values[0]!)} stroke="var(--line)" strokeDasharray="4 4" />
      <path d={path} fill="none" stroke={up ? 'var(--green)' : 'var(--red)'} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(values.length - 1)} cy={y(values.at(-1)!)} r={5} fill={up ? 'var(--green)' : 'var(--red)'} />
    </svg>
  );
}

const SKILLS: (keyof RosterSkills)[] = ['sht', 'ins', 'ply', 'def', 'reb', 'sta'];

/** One loan: how he plays and grows, what coach and scout say, and taking him back. */
export function LoanReportPage({ playerId }: { playerId: string }) {
  const { t, num, money, division } = useI18n();
  const { api, act, close, open, toast } = useApp();
  const r = useData((a) => a.loanReport(playerId), [playerId]);
  const [sure, setSure] = useState(false);
  if (r === null) return <><TopBar title={t('ln.title')} onBack={close} /><Loading /></>;
  if (!r) return <><TopBar title={t('ln.title')} onBack={close} /><main className="content"><div className="muted">{t('reason.gone')}</div></main></>;
  const l = r.loan;
  const club = l.out ? l.to : l.from;
  const verdictTone = r.coach.verdict === 'keep' ? 'good' : r.coach.verdict === 'recall' ? 'bad' : 'info';
  const recall = r.recall;
  const doRecall = () =>
    act(async () => {
      const res = await api.recallLoan(playerId);
      if (!res.ok) toast(t(`reason.${res.reason}` as Key));
      else {
        toast(t('ln.recalled', { player: l.name }));
        close();
      }
    });
  return (
    <>
      <TopBar title={l.name} sub={t('ln.sub', { team: club.name })} onBack={close} />
      <main className="content">
        <Card>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <Crest team={club} size={44} />
            <div className="grow" style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700 }}>{l.out ? t('ln.at', { team: club.name }) : t('ln.from', { team: club.name })}</div>
              <div className="small muted">
                {division(r.division.tier, r.division.index)} · {t('ln.until', { season: l.untilSeason })}
              </div>
              <button className="linkbtn small" style={{ padding: 0, marginTop: 4 }} onClick={() => open({ kind: 'player', id: l.playerId })}>
                {l.position} · {t('pl.age', { n: l.age })} · POT {r.potLo === r.potHi ? r.potLo : `${r.potLo}–${r.potHi}`} ›
              </button>
            </div>
            <OvrChange from={l.ovrStart} to={l.ovr} />
          </div>
        </Card>

        <Card title={t('ln.minutes')}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
            <span className="num" style={{ fontSize: 26, fontWeight: 700 }}>{l.teamGames ? t('ln.mpg', { n: num(l.mpg, 1) }) : t('ln.noGamesYet')}</span>
            <Pill tone={CLAUSE_TONE[l.clause]}>{t(`ln.clause.${l.clause}` as Key)}</Pill>
          </div>
          <MinutesBar mpg={l.mpg} promise={l.minMinutes} clause={l.clause} />
          <div className="small muted" style={{ marginTop: 8 }}>
            {l.teamGames ? t('ln.games', { gp: l.gp, n: l.teamGames }) : ''}
            {l.teamGames ? ' · ' : ''}
            {l.minMinutes ? t('ln.promise', { n: l.minMinutes }) : t('ln.noPromise')}
          </div>
        </Card>

        {l.gp > 0 && (
          <Card title={t('ln.avg')}>
            <div className="stats4">
              <div><div className="v">{num(r.avg.pts, 1)}</div><div className="k">{t('st.pts')}</div></div>
              <div><div className="v">{num(r.avg.reb, 1)}</div><div className="k">{t('st.reb')}</div></div>
              <div><div className="v">{num(r.avg.ast, 1)}</div><div className="k">{t('st.ast')}</div></div>
              <div><div className="v">{num(r.avg.eff, 1)}</div><div className="k">{t('st.eff')}</div></div>
            </div>
          </Card>
        )}

        {r.games.length > 0 && (
          <Card title={t('ln.lastGames')} tight>
            {r.games.slice(0, 8).map((g, i) => (
              <div key={i} className="row" style={{ cursor: 'default', gap: 10 }}>
                <Pill tone={g.won ? 'good' : 'bad'}>{g.won ? t('ov.won') : t('ov.lost')}</Pill>
                <div className="grow">
                  <div className="name small">
                    {g.home ? 'vs' : '@'} {g.opp.name}
                  </div>
                  <div className="small muted">
                    {g.score[0]}:{g.score[1]}
                  </div>
                </div>
                <div className="small" style={{ textAlign: 'right', fontWeight: 600, color: g.dnp ? 'var(--muted)' : undefined }}>
                  {g.dnp ? t('ln.dnp') : t('ln.minPts', { min: g.min, pts: g.pts })}
                </div>
              </div>
            ))}
          </Card>
        )}

        <Card title={t('ln.growth')}>
          <div className="small muted">{t('ln.growthSub')}</div>
          <Trend values={r.ovrTrend} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
            {SKILLS.map((k) => {
              const d = r.skillsNow[k] - r.skillsStart[k];
              return (
                <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="small" style={{ width: 96, flex: 'none' }}>{t(`pl.sk.${k}` as Key)}</span>
                  <div className="bar">
                    <div style={{ width: `${r.skillsNow[k]}%`, background: 'var(--blue)' }} />
                  </div>
                  <span className={`small ${d > 0 ? 'good' : d < 0 ? 'bad' : 'muted'}`} style={{ width: 30, textAlign: 'right', fontWeight: 700 }}>
                    {d > 0 ? `+${d}` : d < 0 ? `${d}` : '·'}
                  </span>
                </div>
              );
            })}
          </div>
        </Card>

        <Card title={t('ln.coach')} action={<Pill tone={verdictTone}>{t(`ln.verdict.${r.coach.verdict}` as Key)}</Pill>}>
          {r.coach.name && <div className="small muted">{t('ln.coachBy', { name: r.coach.name })}</div>}
          <div className="report">
            <ul>
              {r.coach.notes.map((n) => (
                <li key={n.key} className={n.tone}>
                  {t(`ln.note.${n.key}` as Key, {
                    ...(n.params ?? {}),
                    ...(n.key === 'grewSkill' && n.params ? { skill: t(`pl.sk.${n.params.skill}` as Key) } : {}),
                  })}
                </li>
              ))}
            </ul>
          </div>
        </Card>

        <Card title={t('ln.scout')}>
          {r.scout.name && <div className="small muted" style={{ marginBottom: 6 }}>{t('ln.scoutBy', { name: r.scout.name })}</div>}
          <PlayerReportView p={{ report: r.report, potLo: r.potLo, potHi: r.potHi, age: l.age }} />
        </Card>

        {recall ? (
          <Card title={t('ln.recallTitle')}>
            <div className="small muted" style={{ marginBottom: 10 }}>{t('ln.recallRules')}</div>
            {!recall.can ? (
              <div style={{ fontWeight: 600 }}>{t('ln.recallWait', { n: recall.daysLeft })}</div>
            ) : (
              <>
                <div style={{ fontWeight: 600, marginBottom: 10 }}>
                  {recall.free ? t('ln.recallFree') : t('ln.recallCost', { team: l.to.name, fee: money(recall.cost) })}
                </div>
                {sure ? (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="btn" style={{ flex: 1 }} onClick={() => setSure(false)}>{t('cancel')}</button>
                    <button className="btn primary" style={{ flex: 1 }} onClick={doRecall}>{t('ln.recallSure')}</button>
                  </div>
                ) : (
                  <button className="btn primary big full" onClick={() => setSure(true)}>{t('ln.recall')}</button>
                )}
              </>
            )}
          </Card>
        ) : (
          <Card>
            <div className="small muted">{t('ln.borrowedNote')}</div>
          </Card>
        )}
      </main>
    </>
  );
}

/** Offer my player for a loan: choose the minutes clubs must promise. */
export function LoanOfferSheet({ playerId }: { playerId: string }) {
  const { t } = useI18n();
  const { api, act, close, toast } = useApp();
  const p = useData((a) => a.player(playerId), [playerId]);
  const [pick, setPick] = useState<number | null>(null);
  if (!p) return <Sheet onClose={close} label={t('ln.offer')}><div className="muted">{t('loading')}</div></Sheet>;
  const chosen = pick ?? p.loanListed ?? 15;
  const save = (min: number | null) =>
    act(async () => {
      const r = await api.setLoanListed(playerId, min);
      if (!r.ok) toast(t(`reason.${r.reason}` as Key));
      else {
        toast(min === null ? t('ln.offerOff') : t('ln.offerOn'));
        close();
      }
    });
  return (
    <Sheet onClose={close} label={t('ln.offer')}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div className="small muted">{t('ln.offer')}</div>
          <div className="num" style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.1 }}><FlagName id={playerId} name={p.name} /></div>
        </div>
        <button className="linkbtn" onClick={close}>{t('close')}</button>
      </div>
      <div className="small muted">{t('ln.offerText')}</div>
      <div style={{ fontWeight: 600 }}>{t('ln.minPick')}</div>
      <div className="seg full" role="radiogroup">
        {LOAN_MINUTES.map((m) => (
          <button key={m} role="radio" aria-checked={chosen === m} aria-pressed={chosen === m} onClick={() => setPick(m)}>
            {m === 0 ? t('ln.min0') : `${m}+`}
          </button>
        ))}
      </div>
      <button className="btn primary big full" onClick={() => save(chosen)}>{t('ln.offerSave')}</button>
      {p.loanListed !== null && (
        <button className="btn full" onClick={() => save(null)}>{t('ln.stopOffer')}</button>
      )}
    </Sheet>
  );
}

/** Market > Loans: players I can borrow, from other people's clubs and from AI clubs. */
export function LoanMarketPage() {
  const { t } = useI18n();
  const { close, goTab } = useApp();
  const [pos, setPos] = useState<Position | 'any'>('any');
  const m = useData((a) => a.loanMarket({ position: pos, maxAge: 40 }), [pos]);
  return (
    <>
      <TopBar title={t('lm.title')} onBack={close} />
      <main className="content">
        <div className="chips full">
          <button className="chip" aria-pressed={pos === 'any'} onClick={() => setPos('any')}>{t('lm.all')}</button>
          {POSITIONS.map((p) => (
            <button key={p} className="chip" aria-pressed={pos === p} onClick={() => setPos(pos === p ? 'any' : p)}>{p}</button>
          ))}
        </div>
        {!m ? (
          <Loading />
        ) : (
          <>
            <Card title={t('lm.people')} tight>
              {m.people.length === 0 ? (
                <div className="small muted" style={{ padding: '10px 0' }}>{t('lm.peopleEmpty')}</div>
              ) : (
                m.people.map((r) => <LoanMarketLine key={r.id} r={r} />)
              )}
            </Card>
            <Card title={t('lm.ai')} tight>
              <div className="small muted" style={{ padding: '8px 0 4px' }}>{t('lm.aiHint')}</div>
              {m.ai.map((r) => <LoanMarketLine key={r.id} r={r} />)}
            </Card>
            <Card>
              <div className="small muted" style={{ marginBottom: 8 }}>{m.myListed ? t('lm.mine', { n: m.myListed }) : t('lm.mineNone')}</div>
              <button className="btn full" onClick={() => goTab('team', 'loans')}>{t('lm.toMine')}</button>
            </Card>
          </>
        )}
      </main>
    </>
  );
}

function LoanMarketLine({ r }: { r: LoanMarketRow }) {
  const { t, money } = useI18n();
  const { open } = useApp();
  return (
    <div className="row" style={{ gap: 10, alignItems: 'center' }}>
      {r.team && <Crest team={r.team} size={32} />}
      <button className="grow" style={{ textAlign: 'left', background: 'none', border: 0, padding: 0, cursor: 'pointer', minWidth: 0, color: 'inherit', font: 'inherit' }} onClick={() => open({ kind: 'player', id: r.id })}>
        <div className="name"><FlagName id={r.id} name={r.name} /></div>
        <div className="small muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {r.position} · {t('pl.age', { n: r.age })} · {r.team?.name}
        </div>
        <div className="small" style={{ display: 'flex', gap: 6, marginTop: 3, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontWeight: 600 }}>{money(r.loanFee)}</span>
          {r.minMinutes > 0 && <Pill tone="info">{t('lm.promise', { n: r.minMinutes })}</Pill>}
        </div>
      </button>
      <span className="num" style={{ fontWeight: 700, fontSize: 22, minWidth: 28, textAlign: 'center' }}>{r.ovr}</span>
      <button className="btn primary" disabled={r.pendingOffer} onClick={() => open({ kind: 'offer', playerId: r.id, loan: true })}>
        {r.pendingOffer ? t('lm.sent') : t('lm.ask')}
      </button>
    </div>
  );
}
