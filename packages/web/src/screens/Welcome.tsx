import { useState } from 'react';
import { useI18n, type Key, type Lang } from '../i18n';
import { useApp } from '../ui/app-context';
import { TopBar } from '../ui/components';
import type { StarterClub } from '../game/dto';

const COLORS = ['#1D4ED8', '#C2410C', '#15803D', '#7C3AED', '#B91C1C', '#0F766E', '#CA8A04', '#14181F'];

export function Welcome({ lang, setLang, onStarted }: { lang: Lang; setLang: (l: Lang) => void; onStarted: () => void }) {
  const { t, money, num, division } = useI18n();
  const { api, act, online, signOut } = useApp();
  const [step, setStep] = useState<'intro' | 'pick' | 'brand'>('intro');
  const [clubs, setClubs] = useState<StarterClub[]>([]);
  const [group, setGroup] = useState(0);
  const [club, setClub] = useState<StarterClub | null>(null);
  const [name, setName] = useState('');
  const [abbrev, setAbbrev] = useState('');
  const [color, setColor] = useState(COLORS[0]!);
  const [error, setError] = useState<string | null>(null);

  const langSwitch = (
    <div className="seg" style={{ width: 120 }}>
      {(['lt', 'en'] as const).map((l) => (
        <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );

  if (step === 'intro') {
    return (
      <div className="app plain">
        <TopBar title={t('appName')} right={langSwitch} />
        <main className="content">
          <section className="hero full" style={{ padding: 22 }}>
            <div className="num" style={{ fontSize: 34, fontWeight: 700, lineHeight: 1.05 }}>
              {t('welcome.title')}
            </div>
            <p style={{ opacity: 0.9, lineHeight: 1.5 }}>{t('welcome.lead')}</p>
            <button
              className="btn light big"
              style={{ width: '100%' }}
              onClick={() =>
                act(async () => {
                  const list = await api.starterClubs();
                  setClubs(list);
                  setStep('pick');
                })
              }
            >
              {t('welcome.new')}
            </button>
          </section>
          <p className="small muted full">{online ? t('welcome.noteOnline') : t('welcome.note')}</p>
          {online && (
            <button className="linkbtn full" onClick={signOut}>
              {t('more.signOut')}
            </button>
          )}
        </main>
      </div>
    );
  }

  const groups = [...new Set(clubs.map((c) => c.division.index))];
  const first = clubs[0];

  if (step === 'pick') {
    return (
      <div className="app plain">
        <TopBar title={t('pick.title')} sub={first ? division(first.division.tier, group) : ''} onBack={() => setStep('intro')} />
        <main className="content">
          <p className="muted full" style={{ margin: 0 }}>
            {t('pick.lead')}
          </p>
          <div className="chips full">
            {groups.map((g) => (
              <button key={g} className="chip" aria-pressed={g === group} onClick={() => setGroup(g)}>
                {first ? division(first.division.tier, g) : g}
              </button>
            ))}
          </div>
          <section className="card full" style={{ paddingTop: 4, paddingBottom: 4 }}>
            {clubs
              .filter((c) => c.division.index === group)
              .map((c) => (
                <button
                  key={c.id}
                  className="row"
                  onClick={() => {
                    setClub(c);
                    setName(c.name);
                    setAbbrev(
                      c.name
                        .replace(/[^A-Za-zĄČĘĖĮŠŲŪŽąčęėįšųūž]/g, '')
                        .slice(0, 3)
                        .toUpperCase(),
                    );
                    setStep('brand');
                  }}
                >
                  <div className="grow">
                    <div className="name">{c.name}</div>
                    <div className="small muted">
                      {t('pick.cash')} {money(c.cash)} · {t('pick.fans')} {num(c.fans)}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="num" style={{ fontSize: 22, fontWeight: 700 }}>
                      {num(c.strength, 1)}
                    </div>
                    <div className="small muted">{t('pick.strength')}</div>
                  </div>
                </button>
              ))}
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="app plain">
      <TopBar title={t('brand.title')} sub={club?.name} onBack={() => setStep('pick')} />
      <main className="content">
        <section className="card full" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <label className="field">
            {t('brand.name')}
            <input className="input" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="field">
            {t('brand.abbrev')}
            <input className="input" value={abbrev} maxLength={4} onChange={(e) => setAbbrev(e.target.value.toUpperCase())} />
          </label>
          <div className="field">
            {t('brand.color')}
            <div className="swatches">
              {COLORS.map((c) => (
                <button key={c} className="swatch" style={{ background: c }} aria-label={c} aria-pressed={c === color} onClick={() => setColor(c)} />
              ))}
            </div>
          </div>
          {error && <div className="bad small">{error}</div>}
          <button
            className="btn primary big"
            onClick={() =>
              club &&
              act(async () => {
                const r = await api.startGame(club.id, { name, abbrev: abbrev || name.slice(0, 3), color });
                if (r.ok) onStarted();
                else {
                  setError(r.reason === 'nameShort' ? t('brand.nameShort') : t(`reason.${r.reason}` as Key));
                  // Someone else took the club meanwhile: refresh the list.
                  if (r.reason === 'clubTaken') {
                    setClubs(await api.starterClubs());
                    setStep('pick');
                  }
                }
              })
            }
          >
            {t('brand.start')}
          </button>
        </section>
      </main>
    </div>
  );
}
