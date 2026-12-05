import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { I18nContext, initialLang, makeI18n, type Key, type Lang } from './i18n';
import { createGameApi } from './game/client';
import { AppContext, type AppCtx, type Overlay, type Tab } from './ui/app-context';
import { Icons } from './ui/icons';
import { Welcome } from './screens/Welcome';
import { OverviewScreen } from './screens/Overview';
import { RosterScreen } from './screens/Roster';
import { MarketScreen } from './screens/Market';
import { LeagueScreen } from './screens/League';
import { MoreScreen } from './screens/More';
import { PlayerScreen } from './screens/Player';
import { OfferSheet } from './screens/OfferSheet';
import { ExtendSheet } from './screens/ExtendSheet';
import { TacticsSheet } from './screens/TacticsSheet';

const TABS: { id: Tab; key: Key; icon: keyof typeof Icons }[] = [
  { id: 'overview', key: 'tab.overview', icon: 'home' },
  { id: 'roster', key: 'tab.roster', icon: 'roster' },
  { id: 'market', key: 'tab.market', icon: 'market' },
  { id: 'league', key: 'tab.league', icon: 'league' },
  { id: 'more', key: 'tab.more', icon: 'more' },
];

export function App() {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const i18n = useMemo(() => makeI18n(lang), [lang]);
  const api = useMemo(() => createGameApi(), []);
  const [hasGame, setHasGame] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [overlays, setOverlays] = useState<Overlay[]>([]);
  const [version, setVersion] = useState(0);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [badge, setBadge] = useState(0);
  const toastTimer = useRef<number>(0);

  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem('lang', lang);
  }, [lang]);

  useEffect(() => {
    api.hasSave().then(setHasGame, () => setHasGame(false));
  }, [api]);

  useEffect(() => {
    if (!hasGame) return;
    api.overview().then((o) => setBadge(o.decisions.length), () => undefined);
  }, [api, hasGame, version]);

  // Android back button / browser back closes the top overlay.
  useEffect(() => {
    const onPop = () => setOverlays((o) => o.slice(0, -1));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(null), 3200);
  }, []);

  const ctx: AppCtx = useMemo(
    () => ({
      api,
      version,
      refresh: () => setVersion((v) => v + 1),
      toast,
      open: (o) => {
        history.pushState({ overlay: true }, '');
        setOverlays((s) => [...s, o]);
      },
      close: () => history.back(),
      goTab: (t) => {
        // Drop any open overlays from history, then switch.
        const n = overlays.length;
        if (n > 0) history.go(-n);
        setTab(t);
        window.scrollTo(0, 0);
      },
      act: async (fn) => {
        setBusy(true);
        try {
          return await fn();
        } finally {
          setBusy(false);
          setVersion((v) => v + 1);
        }
      },
    }),
    [api, version, toast, overlays.length],
  );

  const setLang = (l: Lang) => setLangState(l);

  let body;
  if (hasGame === null) body = <div className="center muted">{i18n.t('loading')}</div>;
  else if (!hasGame)
    body = (
      <Welcome
        lang={lang}
        setLang={setLang}
        onStarted={() => {
          setHasGame(true);
          setTab('overview');
          setVersion((v) => v + 1);
        }}
      />
    );

  const top = overlays.filter((o) => o.kind === 'player').at(-1);
  const sheet = overlays.at(-1);

  return (
    <I18nContext.Provider value={i18n}>
      <AppContext.Provider value={ctx}>
        {body ?? (
          <div className="app">
            <div className="main-col">
              {top ? (
                <PlayerScreen key={top.id} id={top.id} />
              ) : tab === 'overview' ? (
                <OverviewScreen />
              ) : tab === 'roster' ? (
                <RosterScreen />
              ) : tab === 'market' ? (
                <MarketScreen />
              ) : tab === 'league' ? (
                <LeagueScreen />
              ) : (
                <MoreScreen
                  lang={lang}
                  setLang={setLang}
                  onReset={() => {
                    setHasGame(false);
                    setOverlays([]);
                  }}
                />
              )}
            </div>
            <nav className="tabbar" aria-label={i18n.lang === 'lt' ? 'Pagrindinis meniu' : 'Main menu'}>
              {TABS.map((x) => {
                const Icon = Icons[x.icon];
                return (
                  <button key={x.id} className="tab" aria-current={tab === x.id && !top ? 'page' : undefined} onClick={() => ctx.goTab(x.id)}>
                    <Icon />
                    {i18n.t(x.key)}
                    {x.id === 'overview' && badge > 0 && <span className="badge-dot">{badge}</span>}
                  </button>
                );
              })}
            </nav>
          </div>
        )}
        {sheet?.kind === 'offer' && <OfferSheet playerId={sheet.playerId} />}
        {sheet?.kind === 'extend' && <ExtendSheet playerId={sheet.playerId} />}
        {sheet?.kind === 'tactics' && <TacticsSheet />}
        {toastMsg && (
          <div className="toast" role="status">
            {toastMsg}
          </div>
        )}
        {busy && <div className="busy">{i18n.t('working')}</div>}
      </AppContext.Provider>
    </I18nContext.Provider>
  );
}
