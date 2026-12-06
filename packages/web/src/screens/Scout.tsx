import { useState, type ReactNode } from 'react';
import { POSITIONS } from '@basketbam/engine';
import { useI18n, type I18n, type Key } from '../i18n';
import { useApp, useData } from '../ui/app-context';
import { Card, Crest, Loading, Pill, PlayerLine, TopBar } from '../ui/components';
import type { ScoutCandidateDto, ScoutConcernDto, ScoutReasonDto, ScoutReportDto, ScoutSearchFilter } from '../game/dto';

const FEES = [null, 100_000, 250_000, 500_000, 1_000_000, 2_000_000];
const AGES: [number, number][] = [
  [0, 40],
  [0, 21],
  [0, 25],
  [24, 30],
  [29, 40],
];

const VERDICT_TONE = { sign: 'good', consider: 'warn', pass: 'bad' } as const;

export function reasonText(r: ScoutReasonDto, i: I18n): string {
  const { t, money } = i;
  switch (r.key) {
    case 'starter':
    case 'rotation':
      return t(`sc.r.${r.key}`, { pos: t(`ro.posName.${r.position}` as Key), gain: r.gain });
    case 'depth':
      return t('sc.r.depth', { pos: t(`ro.posName.${r.position}` as Key) });
    case 'fixes':
      return t('sc.r.fixes', { group: t(`pl.sk.${r.group}` as Key), value: r.value, team: r.team });
    case 'talent':
      return t('sc.r.talent', { pot: r.potLo === r.potHi ? String(r.potLo) : `${r.potLo}–${r.potHi}` });
    case 'bargain':
      return t('sc.r.bargain', { worth: money(r.worth), price: money(r.price) });
    case 'producer':
      return t('sc.r.producer', { eff: i.num(r.eff, 1) });
    case 'character':
      return t(`rp.${r.trait}.high` as Key);
    case 'prospect':
      return t('sc.r.prospect', { pot: r.potMid, core: r.core });
    default:
      return t(`sc.r.${r.key}` as Key);
  }
}

function concernText(c: ScoutConcernDto, i: I18n): string {
  const { t, money } = i;
  switch (c.key) {
    case 'overpriced':
      return t('sc.c.overpriced', { worth: money(c.worth), price: money(c.price) });
    case 'wages':
      return t('sc.c.wages', { demand: money(c.demand), room: money(c.room) });
    case 'aging':
      return t('sc.c.aging', { age: c.age });
    default:
      return t(`sc.c.${c.key}` as Key);
  }
}

function FitBar({ fit }: { fit: number }) {
  const color = fit >= 65 ? 'var(--good, #15803d)' : fit >= 40 ? 'var(--warn, #b45309)' : 'var(--bad, #b91c1c)';
  return (
    <div className="bar" style={{ height: 6 }}>
      <div style={{ width: `${fit}%`, background: color }} />
    </div>
  );
}

function CandidateLine({ c, extra }: { c: ScoutCandidateDto; extra?: ReactNode }) {
  const i = useI18n();
  const { t, money, division } = i;
  const { open } = useApp();
  const p = c.player;
  return (
    <PlayerLine
      p={{ ...p, salary: 0 }}
      onClick={() => open({ kind: 'scoutReport', playerId: p.id })}
      extra={
        <>
          <Pill tone={VERDICT_TONE[c.verdict]}>
            {t(`sc.v.${c.verdict}`)} · {c.fit}
          </Pill>
          {c.academy && <Pill tone="good">{t('sc.academyTag')}</Pill>}
          {c.following && <Pill tone="info">{t('sc.followingTag')}</Pill>}
          {p.pendingOffer && <Pill tone="info">{t('pl.offerPending')}</Pill>}
          {extra}
          {p.team && (
            <span className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexBasis: '100%' }}>
              <Crest team={p.team} size={14} />
              {p.team.name}
              {p.divisionTier !== null ? ` · ${division(p.divisionTier, 0).replace(/ 1$/, '')}` : ''}
            </span>
          )}
          {c.reason && <span className="small muted" style={{ flexBasis: '100%' }}>{reasonText(c.reason, i)}</span>}
        </>
      }
      right={
        <div style={{ textAlign: 'right', flex: 'none' }}>
          <div className="num" style={{ fontSize: 17, fontWeight: 700 }}>≈ {money(c.worth)}</div>
          <div className="small muted">
            {p.humanOwned ? t('sc.person') : p.askingFee ? t('sc.asks', { fee: money(p.askingFee) }) : t('mk.free')}
          </div>
        </div>
      }
    />
  );
}

/** The scout's search: players who would help the team, and the players he follows. */
export function ScoutPage() {
  const i = useI18n();
  const { t, money } = i;
  const { close, open } = useApp();
  const [f, setF] = useState<ScoutSearchFilter>({ position: 'need', minAge: 0, maxAge: 40, maxFee: null, focus: 'now' });
  const d = useData((a) => a.scout(f), [JSON.stringify(f)]);
  const ageKey = AGES.findIndex(([lo, hi]) => lo === f.minAge && hi === f.maxAge);

  return (
    <>
      <TopBar title={t('sc.title')} sub={d ? (d.scout.name ? t('sc.by', { name: d.scout.name, skill: d.scout.skill }) : t('sc.noScoutShort')) : undefined} onBack={close} />
      <main className="content">
        {!d ? (
          <Loading />
        ) : (
          <>
            <Card>
              <p style={{ margin: 0 }}>
                {d.scout.name ? t('sc.intro', { name: d.scout.name, skill: d.scout.skill, err: Math.round(d.scout.firstLookError * 100) }) : t('sc.introNoScout', { err: Math.round(d.scout.firstLookError * 100) })}
              </p>
              {!d.scout.name && (
                <button className="linkbtn" onClick={() => open({ kind: 'page', page: 'staff' })}>
                  {t('sc.hire')} ›
                </button>
              )}
              <div className="small muted" style={{ marginTop: 8 }}>
                {t('sc.needs', { pos: d.needPositions.map((p) => t(`ro.posName.${p}` as Key)).join(', ') })}
                {d.weakGroups.length > 0 && <> · {t('sc.weak', { groups: d.weakGroups.map((g) => t(`pl.sk.${g}` as Key).toLowerCase()).join(', ') })}</>}
              </div>
            </Card>

            <Card title={t('sc.following', { n: d.following.length, max: d.followMax })} tight>
              {d.following.length === 0 ? (
                <p className="small muted" style={{ margin: '4px 0 8px' }}>
                  {t('sc.followingNone')}
                </p>
              ) : (
                d.following.map((c) => {
                  const dOvr = c.player.ovr - c.ovrThen;
                  return (
                    <CandidateLine
                      key={c.player.id}
                      c={c}
                      extra={
                        <span className="small muted">
                          {t('sc.days', { n: c.days })}
                          {dOvr !== 0 && <> · OVR {dOvr > 0 ? `+${dOvr}` : dOvr}</>}
                        </span>
                      }
                    />
                  );
                })
              )}
            </Card>

            <div className="full" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="small muted" style={{ fontWeight: 600 }}>{t('sc.search')}</div>
              <div className="seg">
                {(['now', 'future', 'bargain', 'academy'] as const).map((x) => (
                  <button key={x} aria-pressed={f.focus === x} onClick={() => setF({ ...f, focus: x })}>
                    {t(`sc.focus.${x}`)}
                  </button>
                ))}
              </div>
              <div className="chips" role="group" aria-label="POS">
                <button className="chip" aria-pressed={f.position === 'need'} onClick={() => setF({ ...f, position: 'need' })}>
                  {t('sc.needPos', { pos: d.needPositions[0] ?? '' })}
                </button>
                <button className="chip" aria-pressed={f.position === 'any'} onClick={() => setF({ ...f, position: 'any' })}>
                  {t('mk.anyPos')}
                </button>
                {POSITIONS.map((p) => (
                  <button key={p} className="chip" aria-pressed={f.position === p} onClick={() => setF({ ...f, position: p })}>
                    {p}
                  </button>
                ))}
              </div>
              <select
                className="select"
                aria-label={t('sc.tier')}
                value={f.tier ?? 'any'}
                onChange={(e) => setF({ ...f, tier: e.target.value as NonNullable<ScoutSearchFilter['tier']> })}
              >
                {(['any', 'same', 'lower', 'higher'] as const)
                  .filter((x) => !(x === 'higher' && d.myTier === 0))
                  .map((x) => (
                    <option key={x} value={x}>
                      {t(`sc.tier.${x}`)}
                    </option>
                  ))}
              </select>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                <select className="select" aria-label={t('sc.budget')} value={f.maxFee ?? ''} onChange={(e) => setF({ ...f, maxFee: e.target.value ? Number(e.target.value) : null })}>
                  {FEES.map((v) => (
                    <option key={v ?? 'any'} value={v ?? ''}>
                      {v === null ? t('sc.anyBudget') : `${t('sc.budget')} ≤ ${money(v)}`}
                    </option>
                  ))}
                </select>
                <select
                  className="select"
                  aria-label={t('sc.age')}
                  value={ageKey < 0 ? 0 : ageKey}
                  onChange={(e) => {
                    const [lo, hi] = AGES[Number(e.target.value)]!;
                    setF({ ...f, minAge: lo, maxAge: hi });
                  }}
                >
                  {AGES.map(([lo, hi], k) => (
                    <option key={k} value={k}>
                      {k === 0 ? t('sc.anyAge') : lo === 0 ? t('mk.maxAge', { n: hi }) : `${lo}–${hi} ${t('sc.years')}`}
                    </option>
                  ))}
                </select>
              </div>
              {f.focus === 'future' && <div className="small muted">{t('sc.futureHint')}</div>}
              {f.focus === 'academy' && <div className="small muted">{t('sc.academyHint')}</div>}
            </div>

            <Card tight className="full">
              <div className="small muted" style={{ paddingBottom: 6 }}>
                {d.results.length === 0 ? t('sc.none', { looked: d.looked }) : t('sc.found', { looked: d.looked, n: d.results.length })}
              </div>
              {d.results.map((c) => (
                <CandidateLine key={c.player.id} c={c} />
              ))}
              <p className="small muted" style={{ margin: '8px 0 4px' }}>
                {t('sc.moreWithSkill', { n: d.resultMax })}
              </p>
            </Card>
          </>
        )}
      </main>
    </>
  );
}

/** The scout's report on one player: why he fits, what he is worth, what to offer. */
export function ScoutReportPage({ playerId }: { playerId: string }) {
  const { t } = useI18n();
  const { close } = useApp();
  const d = useData((a) => a.scoutReport(playerId).then((r) => ({ r })), [playerId]);
  return (
    <>
      <TopBar title={t('sc.reportTitle')} sub={d?.r?.player.name} onBack={close} />
      <main className="content">{!d ? <Loading /> : d.r ? <Report r={d.r} /> : <p className="muted">{t('reason.gone')}</p>}</main>
    </>
  );
}

function Report({ r }: { r: ScoutReportDto }) {
  const i = useI18n();
  const { t, money } = i;
  const { api, act, open, toast } = useApp();
  const p = r.player;
  const canOffer = !r.own && !p.pendingOffer && !p.onLoan && (p.askingFee !== null || p.humanOwned);
  const following = r.following !== null;
  const toggleFollow = () =>
    act(async () => {
      const res = await api.scoutFollow(p.id, !following);
      if (!res.ok) toast(t(`reason.${res.reason}` as Key));
      else toast(following ? t('sc.unfollowed', { player: p.name }) : t('sc.followed', { player: p.name }));
    });

  return (
    <>
      <Card tight>
        <PlayerLine p={{ ...p, salary: 0 }} onClick={() => open({ kind: 'player', id: p.id })} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0 8px' }}>
          {p.team ? (
            <span className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Crest team={p.team} size={16} />
              {p.team.name}
            </span>
          ) : (
            <Pill tone="good">{t('pl.freeAgent')}</Pill>
          )}
          {r.academy ? (
            <Pill tone="good">{t('sc.academyTag')}</Pill>
          ) : (
            <span className="small muted">
              · {i.money(p.salaryDemand)} {t('sc.perSeason')}
            </span>
          )}
        </div>
      </Card>

      <Card title={t('sc.verdictTitle')}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <Pill tone={VERDICT_TONE[r.verdict]}>{t(`sc.v.${r.verdict}`)}</Pill>
          <div className="grow">
            <FitBar fit={r.fit} />
          </div>
          <span className="num" style={{ fontWeight: 700 }}>
            {r.fit}/100
          </span>
        </div>
        {r.reasons.length > 0 && (
          <>
            <div className="small" style={{ fontWeight: 600, marginTop: 4 }}>{t('sc.why')}</div>
            <ul style={{ margin: '4px 0 0', paddingLeft: 0, listStyle: 'none' }}>
              {r.reasons.map((x, k) => (
                <li key={k} style={{ padding: '3px 0' }}>
                  <span style={{ color: 'var(--good, #15803d)', fontWeight: 700 }}>✓</span> {reasonText(x, i)}
                </li>
              ))}
            </ul>
          </>
        )}
        {r.concerns.length > 0 && (
          <>
            <div className="small" style={{ fontWeight: 600, marginTop: 8 }}>{t('sc.risks')}</div>
            <ul style={{ margin: '4px 0 0', paddingLeft: 0, listStyle: 'none' }}>
              {r.concerns.map((x, k) => (
                <li key={k} style={{ padding: '3px 0' }}>
                  <span style={{ color: 'var(--warn, #b45309)', fontWeight: 700 }}>!</span> {concernText(x, i)}
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <Card title={t('sc.outlookTitle')}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Pill tone={r.outlook.kind === 'grow' ? 'good' : r.outlook.kind === 'decline' ? 'bad' : 'neutral'}>{t(`sc.out.${r.outlook.kind}`)}</Pill>
          {r.outlook.kind === 'grow' || r.outlook.kind === 'nearPeak' ? (
            <span className="num" style={{ fontWeight: 700 }}>
              OVR {p.ovr} → ~{p.ovr + r.outlook.gain}
            </span>
          ) : null}
        </div>
        <p style={{ marginBottom: 0 }}>
          {t(`sc.outText.${r.outlook.kind}`, { gain: r.outlook.gain, years: r.outlook.years, pot: r.potLo === r.potHi ? String(r.potLo) : `${r.potLo}–${r.potHi}` })}
          {r.outlook.pace ? ` ${t(`sc.pace.${r.outlook.pace}`)}` : ''}
        </p>
        {r.academy && <p className="small muted" style={{ marginBottom: 0 }}>{t('sc.academyNote')}</p>}
      </Card>

      <Card title={t('sc.priceTitle')}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span>{t('sc.worth')}</span>
          <span className="num" style={{ fontSize: 24, fontWeight: 700 }}>≈ {money(r.worth)}</span>
        </div>
        <div className="small muted" style={{ textAlign: 'right' }}>
          {t('sc.range', { lo: money(r.worthLo), hi: money(r.worthHi), err: Math.round(r.worthError * 100) })}
        </div>
        <div className="kv" style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '6px 12px', marginTop: 10 }}>
          <span className="muted">{t('sc.askingFee')}</span>
          <b className="num">{r.own ? '—' : p.humanOwned ? t('sc.person') : r.askingFee === null ? t('sc.notForSale') : r.askingFee === 0 ? t('mk.free') : money(r.askingFee)}</b>
          <span className="muted">{t('sc.marketValue')}</span>
          <b className="num">{money(p.marketValue)}</b>
          <span className="muted">{t('sc.salary')}</span>
          <b className="num">{r.academy ? t('sc.noWage') : money(r.salaryDemand)}</b>
          <span className="muted">POT</span>
          <b className="num">{r.potLo === r.potHi ? r.potLo : `${r.potLo}–${r.potHi}`}</b>
        </div>
        <p className="small muted" style={{ marginBottom: 0 }}>
          {t('sc.worthHint')}
        </p>
      </Card>

      <Card title={t('sc.groupsTitle')}>
        {r.groups.map((g) => (
          <div key={g.key} style={{ display: 'grid', gridTemplateColumns: '92px 1fr 52px', gap: 8, alignItems: 'center', padding: '4px 0' }}>
            <span className="small">{t(`pl.sk.${g.key}` as Key)}</span>
            <div className="bar" style={{ position: 'relative' }}>
              <div style={{ width: `${g.player}%`, background: g.player >= g.team ? 'var(--good, #15803d)' : 'var(--blue, #1D4ED8)' }} />
              <span style={{ position: 'absolute', left: `${g.team}%`, top: -2, bottom: -2, width: 2, background: 'var(--ink, #111)' }} />
            </div>
            <span className="num small" style={{ textAlign: 'right' }}>
              {g.player} <span className="muted">/ {g.team}</span>
            </span>
          </div>
        ))}
        <p className="small muted" style={{ marginBottom: 0 }}>{t('sc.groupsHint')}</p>
      </Card>

      <Card title={t('sc.character')}>
        {r.traits ? (
          <ul style={{ margin: 0, paddingLeft: 0, listStyle: 'none' }}>
            {r.traits
              .filter((x) => x.level !== 'mid')
              .map((x) => (
                <li key={x.key} style={{ padding: '3px 0' }}>
                  {t(`rp.${x.key}.${x.level}` as Key)}
                </li>
              ))}
            {r.traits.every((x) => x.level === 'mid') && <li className="muted">{t('rp.plain')}</li>}
          </ul>
        ) : (
          <p className="small muted" style={{ margin: 0 }}>{t('sc.characterUnknown', { need: r.traitSkillNeeded, skill: r.scout.skill })}</p>
        )}
      </Card>

      <Card title={t('sc.followTitle')}>
        {r.following ? (
          <p style={{ marginTop: 0 }}>
            {t('sc.followText', {
              days: r.following.days,
              ovr: `${r.following.ovrThen} → ${p.ovr}`,
              value: `${money(r.following.valueThen)} → ${money(p.marketValue)}`,
              worth: `${money(r.following.worthThen)} → ${money(r.worth)}`,
            })}
          </p>
        ) : (
          <p className="small muted" style={{ marginTop: 0 }}>{t('sc.followHint', { n: r.followCount, max: r.followMax })}</p>
        )}
        {!r.own && (
          <button className="btn full" style={{ width: '100%' }} onClick={() => void toggleFollow()}>
            {following ? t('sc.unfollow') : t('sc.follow')}
          </button>
        )}
      </Card>

      {!r.own && (
        <button
          className="btn primary big full"
          disabled={!canOffer}
          onClick={() => open({ kind: 'offer', playerId: p.id, fee: r.suggestedFee ?? undefined })}
        >
          {p.pendingOffer
            ? t('pl.offerPending')
            : p.onLoan
              ? t('pl.onLoanNoOffer')
              : !canOffer
                ? t('sc.notForSale')
                : r.suggestedFee
                  ? t('sc.offer', { fee: money(r.suggestedFee) })
                  : t('pl.offer')}
        </button>
      )}
    </>
  );
}
