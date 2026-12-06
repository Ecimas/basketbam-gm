import { useI18n, type Key } from '../i18n';
import { useApp } from '../ui/app-context';
import type { PressDto } from '../game/dto';

const TONE_ICON: Record<string, string> = { support: '🤝', pressure: '💪', calm: '🧘', provoke: '🔥' };

function signed(d: number): string {
  return `${d > 0 ? '+' : ''}${Math.round(d * 10) / 10}`;
}

function EffectChips({ q }: { q: PressDto['questions'][number] }) {
  const { t, money } = useI18n();
  const e = q.effect;
  if (!e) return null;
  const chips: [string, 'good' | 'bad' | 'neutral'][] = [];
  if (e.player) chips.push([t('pr.eff.player', { player: q.player.split(' ').slice(-1)[0] ?? '', d: signed(e.player) }), e.player > 0 ? 'good' : 'bad']);
  if (e.team) chips.push([t('pr.eff.team', { d: signed(e.team) }), e.team > 0 ? 'good' : 'bad']);
  if (e.fans) chips.push([t('pr.eff.fans', { d: signed(e.fans) }), e.fans > 0 ? 'good' : 'bad']);
  if (e.fired) chips.push([t('pr.eff.fired'), 'bad']);
  if (e.fine) chips.push([t('pr.eff.fine', { money: money(e.fine) }), 'bad']);
  if (chips.length === 0) chips.push([t('pr.eff.none'), 'neutral']);
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
      {chips.map(([text, tone], i) => (
        <span key={i} className={`pill ${tone}`}>{text}</span>
      ))}
    </div>
  );
}

/** Press conference on the Today screen: one question at a time, answers in different tones. */
export function PressCard({ press }: { press: PressDto }) {
  const { t } = useI18n();
  const { api, act, toast } = useApp();
  const n = press.questions.length;
  const idx = press.questions.findIndex((q) => !q.answer);
  const q = idx >= 0 ? press.questions[idx] : undefined;
  const params = { player: q?.player ?? '', opp: press.opponent };
  const answer = (tone: string) =>
    act(async () => {
      const r = await api.pressAnswer(q!.id, tone);
      if (!r.ok) toast(t(`reason.${r.reason}` as Key));
    });
  const answered = press.questions.filter((x) => x.answer);
  return (
    <section className="card full pr-card">
      <div className="pr-head">
        <span className="pr-mic">🎤</span>
        <div className="grow">
          <h2>{t('pr.title')}</h2>
          <div className="small muted">{press.opponent ? t('pr.sub', { opp: press.opponent }) : t('pr.subNoOpp')}</div>
        </div>
        {n > 1 && <span className="pill neutral">{t('pr.qOf', { i: Math.min(n, idx + 1 || n), n })}</span>}
      </div>
      {answered.map((x) => (
        <div key={x.id} className="pr-done">
          <div className="small muted">{t(`pr.q.${x.topic}` as Key, { player: x.player, opp: press.opponent })}</div>
          <div className="pr-quote">{t(`pr.a.${x.topic}.${x.answer}` as Key, { player: x.player })}</div>
          <EffectChips q={x} />
        </div>
      ))}
      {q && (
        <>
          <div className="pr-q">{t(`pr.q.${q.topic}` as Key, params)}</div>
          <div className="pr-answers">
            {q.tones.map((tone) => (
              <button key={tone} className="btn pr-ans" onClick={() => answer(tone)}>
                <span className="pr-tone">
                  {TONE_ICON[tone]} {t(`pr.tone.${tone}` as Key)}
                </span>
                <span className="pr-line">{t(`pr.a.${q.topic}.${tone}` as Key, params)}</span>
                <small>{t(`pr.h.${q.topic}.${tone}` as Key, params)}</small>
              </button>
            ))}
          </div>
          <button className="linkbtn" onClick={() => act(() => api.pressSkip())}>
            {t('pr.skip')}
          </button>
          {answered.length === 0 && <p className="small muted" style={{ margin: 0 }}>{t('pr.optional')}</p>}
        </>
      )}
    </section>
  );
}
