import { useState } from 'react';
import { useI18n, type Lang } from '../i18n';
import { useApp } from '../ui/app-context';
import { Card, TopBar } from '../ui/components';

export function MoreScreen({ lang, setLang, onReset }: { lang: Lang; setLang: (l: Lang) => void; onReset: () => void }) {
  const { t } = useI18n();
  const { api, act, toast, online, account, signOut, open } = useApp();
  const [confirm, setConfirm] = useState(false);

  const sim = (days: number) =>
    act(async () => {
      let n = 0;
      for (let i = 0; i < days; i++) {
        const r = await api.playDay();
        n++;
        if (r.seasonEnded) break;
      }
      toast(`+${n}`);
    });

  const simSeason = () =>
    act(async () => {
      for (let i = 0; i < 200; i++) {
        const r = await api.playDay();
        if (!r.played) break;
      }
    });

  return (
    <>
      <TopBar title={t('tab.more')} />
      <main className="content">
        <Card title={t('more.club')} tight>
          <button className="row" onClick={() => open({ kind: 'page', page: 'club' })}>
            <div className="grow">
              <div className="name">{t('club.title')}</div>
              <div className="small muted">{t('more.clubHint')}</div>
            </div>
            <span className="chev">›</span>
          </button>
          <button className="row" onClick={() => open({ kind: 'page', page: 'training' })}>
            <div className="grow">
              <div className="name">{t('tr.title')}</div>
              <div className="small muted">{t('more.trainingHint')}</div>
            </div>
            <span className="chev">›</span>
          </button>
          <button className="row" onClick={() => open({ kind: 'page', page: 'scout' })}>
            <div className="grow">
              <div className="name">{t('sc.title')}</div>
              <div className="small muted">{t('more.scoutHint')}</div>
            </div>
            <span className="chev">›</span>
          </button>
          <button className="row" onClick={() => open({ kind: 'page', page: 'youth' })}>
            <div className="grow">
              <div className="name">{t('yt.title')}</div>
              <div className="small muted">{t('more.youthHint')}</div>
            </div>
            <span className="chev">›</span>
          </button>
          <button className="row" onClick={() => open({ kind: 'page', page: 'honours' })}>
            <div className="grow">
              <div className="name">{t('hn.title')}</div>
              <div className="small muted">{t('more.honoursHint')}</div>
            </div>
            <span className="chev">›</span>
          </button>
          <button className="row" onClick={() => open({ kind: 'page', page: 'schedule' })}>
            <div className="grow">
              <div className="name">{t('sch.title')}</div>
              <div className="small muted">{t('more.scheduleHint')}</div>
            </div>
            <span className="chev">›</span>
          </button>
        </Card>
        <Card title={t('more.language')}>
          <div className="seg">
            {(['lt', 'en'] as const).map((l) => (
              <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)}>
                {l === 'lt' ? 'Lietuvių' : 'English'}
              </button>
            ))}
          </div>
        </Card>
        {online && (
          <Card title={t('more.account')}>
            <p className="small muted" style={{ marginTop: 0 }}>
              {t('more.signedInAs', { who: account ?? '' })}
            </p>
            <button className="btn" style={{ width: '100%' }} onClick={signOut}>
              {t('more.signOut')}
            </button>
          </Card>
        )}
        {!online && (
          <Card title={t('more.sim')}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button className="btn" onClick={() => sim(7)}>
                {t('more.simWeek')}
              </button>
              <button className="btn" onClick={simSeason}>
                {t('more.simSeason')}
              </button>
            </div>
          </Card>
        )}
        <Card title={t('more.about')}>
          <p className="small muted" style={{ margin: 0 }}>
            {online ? t('more.aboutOnline') : t('more.aboutText')}
          </p>
        </Card>
        <Card>
          {!confirm ? (
            <button className="btn danger" style={{ width: '100%' }} onClick={() => setConfirm(true)}>
              {online ? t('more.leave') : t('more.reset')}
            </button>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div>{online ? t('more.leaveConfirm') : t('more.resetConfirm')}</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn" style={{ flex: 1 }} onClick={() => setConfirm(false)}>
                  {t('cancel')}
                </button>
                <button
                  className="btn primary"
                  style={{ flex: 1, background: '#b91c1c', borderColor: '#b91c1c' }}
                  onClick={() =>
                    act(async () => {
                      await api.resetGame();
                      onReset();
                    })
                  }
                >
                  {online ? t('more.leaveYes') : t('more.resetYes')}
                </button>
              </div>
            </div>
          )}
        </Card>
      </main>
    </>
  );
}
