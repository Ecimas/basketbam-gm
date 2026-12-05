import { useState } from 'react';
import { useI18n, type Key, type Lang } from '../i18n';
import { TopBar } from '../ui/components';
import { getAuth } from '../game/online';

/** Sign in or sign up for the online league. */
export function LoginScreen({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  const { t } = useI18n();
  const auth = getAuth();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'bad' | 'good'; text: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const r = mode === 'in' ? await auth.signIn(email, password) : await auth.signUp(email, password);
      if (!r.ok) {
        const key = `auth.err.${r.message}` as Key;
        setMsg({ tone: 'bad', text: t(key) === key ? t('auth.failed', { msg: r.message }) : t(key) });
      }
      else if (r.needsConfirm) {
        setMsg({ tone: 'good', text: t('auth.checkEmail', { email: email.trim() }) });
        setMode('in');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app plain">
      <TopBar
        title={t('appName')}
        right={
          <div className="seg" style={{ width: 120 }}>
            {(['lt', 'en'] as const).map((l) => (
              <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)}>
                {l.toUpperCase()}
              </button>
            ))}
          </div>
        }
      />
      <main className="content">
        <section className="hero full" style={{ padding: 22 }}>
          <div className="num" style={{ fontSize: 30, fontWeight: 700, lineHeight: 1.05 }}>
            {t('welcome.title')}
          </div>
          <p style={{ opacity: 0.9, lineHeight: 1.5, marginBottom: 0 }}>{t('auth.lead')}</p>
        </section>
        <form className="card full" style={{ display: 'flex', flexDirection: 'column', gap: 14 }} onSubmit={submit}>
          <label className="field">
            {auth.kind === 'email' ? t('auth.email') : auth.kind === 'dev' ? t('auth.devName') : t('auth.name')}
            <input
              className="input"
              type={auth.kind === 'email' ? 'email' : 'text'}
              autoComplete={auth.kind === 'email' ? 'email' : 'username'}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          {auth.kind !== 'dev' && (
            <label className="field">
              {auth.kind === 'email' ? t('auth.password') : t('auth.passwordShort')}
              <input
                className="input"
                type="password"
                autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
                required
                minLength={auth.kind === 'email' ? 8 : 6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          )}
          {msg && <div className={`${msg.tone} small`}>{msg.text}</div>}
          <button className="btn primary big" type="submit" disabled={busy}>
            {mode === 'in' ? t('auth.signIn') : t('auth.signUp')}
          </button>
          {auth.kind !== 'dev' && (
            <button type="button" className="linkbtn" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
              {mode === 'in' ? t('auth.toSignUp') : t('auth.toSignIn')}
            </button>
          )}
        </form>
      </main>
    </div>
  );
}
