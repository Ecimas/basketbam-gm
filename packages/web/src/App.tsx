import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { KitPage } from './screens/Kit';
import { I18nContext, initialLang, makeI18n, type Key, type Lang } from './i18n';
import { createGameApi, type GameApi } from './game/client';
import { ONLINE, ServerError, createRemoteApi, getAuth, type Account } from './game/online';
import { AppContext, EmbeddedContext, PAGE_HOME, SECTIONS, type AppCtx, type Overlay, type Section, type Tab } from './ui/app-context';
import { Icons } from './ui/icons';
import { Welcome } from './screens/Welcome';
import { LoginScreen } from './screens/Login';
import { NewsSheet, OverviewScreen } from './screens/Overview';
import { Sheet } from './ui/components';
import { RosterScreen } from './screens/Roster';
import { MarketScreen } from './screens/Market';
import { LeagueScreen } from './screens/League';
import { MoreScreen } from './screens/More';
import { PlayerScreen } from './screens/Player';
import { OfferSheet } from './screens/OfferSheet';
import { NegotiationsPage } from './screens/Negotiations';
import { ContractsPage } from './screens/Contracts';
import { LoanMarketPage, LoanOfferSheet, LoanReportPage, LoansPage } from './screens/Loans';
import { ExtendSheet } from './screens/ExtendSheet';
import { TraineeHireSheet, TraineeSheet } from './screens/StaffAcademy';
import { StaffDealSheet, StaffExchangeSheet } from './screens/StaffMarket';
import { TacticsSheet } from './screens/TacticsSheet';
import { StarterSheet } from './screens/StarterSheet';
import { LiveScreen } from './screens/Live';
import { ReportScreen, SchedulePage } from './screens/Matches';
import { ClubScreen } from './screens/Club';
import { YouthPage } from './screens/Youth';
import { OpponentPage } from './screens/Opponent';
import { ScoutPage, ScoutReportPage } from './screens/Scout';
import { FamePage } from './screens/Fame';
import { LockerPage } from './screens/Locker';
import { HonoursPage } from './screens/Honours';
import { DepthPage } from './screens/Depth';
import { PlayerTrainingSheet, StaffExtendSheet, StaffPage, StaffSheet, TrainingScreen } from './screens/Training';

const TABS: { id: Tab; key: Key; icon: keyof typeof Icons }[] = [
  { id: 'overview', key: 'tab.overview', icon: 'home' },
  { id: 'team', key: 'tab.team', icon: 'roster' },
  { id: 'market', key: 'tab.market', icon: 'market' },
  { id: 'league', key: 'tab.league', icon: 'league' },
  { id: 'club', key: 'tab.club', icon: 'club' },
];

/** Icons for sections in the "More" grid. */
const SEC_ICON: Partial<Record<Section, string>> = {
  roster: '🏀', plan: '🎯', training: '🏋️', staff: '🧑‍🏫', youth: '🎓', loans: '🔁', contracts: '✍️',
  search: '🔎', loanMarket: '🤝', scout: '🔭', offers: '📨', table: '📊', games: '📅', honours: '🏆', club: '🏟️', kit: '👕', settings: '⚙️',
};

const FIRST: Record<Tab, Section | null> = { overview: null, team: 'roster', market: 'search', league: 'table', club: 'club' };

export function App() {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const i18n = useMemo(() => makeI18n(lang), [lang]);
  // Online: undefined = still checking the sign-in, null = signed out.
  const [account, setAccount] = useState<Account | null | undefined>(ONLINE ? undefined : null);
  useEffect(() => {
    if (!ONLINE) return;
    const auth = getAuth();
    const load = () => auth.current().then((acc) => setAccount((prev) => (prev && acc && prev.label === acc.label ? prev : acc)));
    load();
    return auth.onChange(load);
  }, []);
  const api = useMemo<GameApi | null>(() => {
    if (!ONLINE) return createGameApi();
    return account ? createRemoteApi(account, () => void getAuth().signOut()) : null;
  }, [account]);
  const [hasGame, setHasGame] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [sections, setSections] = useState<Record<Tab, Section | null>>(FIRST);
  const segRef = useRef<HTMLDivElement>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  // A long section switch scrolls sideways: keep the chosen section in view.
  useEffect(() => {
    const b = segRef.current?.querySelector<HTMLElement>('button[aria-pressed="true"]');
    const bar = segRef.current;
    if (b && bar && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = b.offsetLeft - (bar.clientWidth - b.offsetWidth) / 2;
  }, [tab, sections]);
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
    setHasGame(null);
    api?.hasSave().then(setHasGame, () => setHasGame(false));
  }, [api]);

  useEffect(() => {
    if (!hasGame || !api) return;
    api.overview().then(
      (o) => setBadge(o.decisions.length),
      () => undefined,
    );
  }, [api, hasGame, version]);

  // Online the server plays game days on its own: reload the screens when a new day is in.
  useEffect(() => {
    if (!ONLINE || !api || !hasGame) return;
    let lastDay: number | null = null;
    const check = () =>
      api.serverInfo().then(
        (info) => {
          if (lastDay !== null && info.day !== lastDay) setVersion((v) => v + 1);
          lastDay = info.day;
        },
        () => undefined,
      );
    check();
    const timer = window.setInterval(check, 60_000);
    const onVisible = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [api, hasGame]);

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
      api: api as GameApi,
      online: ONLINE,
      account: account?.label ?? null,
      signOut: () => void getAuth().signOut(),
      version,
      refresh: () => setVersion((v) => v + 1),
      toast,
      open: (o) => {
        const home = o.kind === 'page' ? PAGE_HOME[o.page] : undefined;
        if (home) {
          // This page now lives inside a tab: switch there instead of stacking it on top.
          const n = overlays.length;
          if (n > 0) history.go(-n);
          setTab(home[0]);
          setSections((s) => ({ ...s, [home[0]]: home[1] }));
          window.scrollTo(0, 0);
          return;
        }
        history.pushState({ overlay: true }, '');
        setOverlays((s) => [...s, o]);
      },
      close: () => history.back(),
      goTab: (t, section) => {
        // Drop any open overlays from history, then switch.
        const n = overlays.length;
        if (n > 0) history.go(-n);
        setTab(t);
        if (section) setSections((s) => ({ ...s, [t]: section }));
        window.scrollTo(0, 0);
      },
      act: async (fn) => {
        setBusy(true);
        try {
          return await fn();
        } catch (e) {
          // Server and network problems become a short message instead of a dead button.
          const code = e instanceof ServerError ? e.code : 'network';
          const key = `reason.${code}` as Key;
          toast(i18n.t(key) === key ? i18n.t('auth.failed', { msg: code }) : i18n.t(key));
          return undefined as never;
        } finally {
          setBusy(false);
          setVersion((v) => v + 1);
        }
      },
    }),
    [api, account, version, toast, overlays.length, i18n],
  );

  const setLang = (l: Lang) => setLangState(l);
  const goSection = (sec: Section) => {
    setSections((x) => ({ ...x, [tab]: sec }));
    setMoreOpen(false);
    window.scrollTo(0, 0);
  };

  let body;
  if (ONLINE && account === null) body = <LoginScreen lang={lang} setLang={setLang} />;
  else if (hasGame === null || !api) body = <div className="center muted">{i18n.t('loading')}</div>;
  else if (!hasGame)
    body = (
      <Welcome
        lang={lang}
        setLang={setLang}
        onStarted={() => {
          setHasGame(true);
          setTab('overview');
          setSections(FIRST);
          setVersion((v) => v + 1);
        }}
      />
    );

  const top = overlays.filter((o) => o.kind === 'player' || o.kind === 'report' || o.kind === 'live' || o.kind === 'page' || o.kind === 'scoutReport' || o.kind === 'loan').at(-1);
  const sheet = overlays.at(-1);

  return (
    <I18nContext.Provider value={i18n}>
      <AppContext.Provider value={ctx}>
        {body ?? (
          <div className="app">
            <div className="main-col">
              {top?.kind === 'player' ? (
                <PlayerScreen key={top.id} id={top.id} />
              ) : top?.kind === 'loan' ? (
                <LoanReportPage key={top.playerId} playerId={top.playerId} />
              ) : top?.kind === 'scoutReport' ? (
                <ScoutReportPage key={top.playerId} playerId={top.playerId} />
              ) : top?.kind === 'report' ? (
                <ReportScreen key={top.id} id={top.id} />
              ) : top?.kind === 'live' ? (
                <LiveScreen key={top.id} id={top.id} />
              ) : top?.kind === 'page' ? (
                top.page === 'locker' ? <LockerPage /> : <DepthPage />
              ) : tab === 'overview' ? (
                <OverviewScreen />
              ) : (
                <>
                  <div className="tabhead">
                  <header className="topbar">
                    <div className="grow">
                      <div className="title">{i18n.t(`tab.${tab}` as Key)}</div>
                    </div>
                  </header>
                  <div className="secbar">
                    {(() => {
                      // At most 4 buttons: the first 3 sections, then "More" for the rest (opens a tile grid).
                      const all = SECTIONS[tab] as readonly Section[];
                      const cur = sections[tab];
                      const many = all.length > 4;
                      const shown = many ? all.slice(0, 3) : all;
                      const hiddenCur = many && cur && !shown.includes(cur) ? cur : null;
                      const go = goSection;
                      return (
                        <div ref={segRef} className="seg" role="tablist">
                          {shown.map((sec) => (
                            <button key={sec} role="tab" aria-pressed={cur === sec} aria-selected={cur === sec} onClick={() => go(sec)}>
                              {i18n.t(`sec.${sec}` as Key)}
                            </button>
                          ))}
                          {many && (
                            <button aria-pressed={hiddenCur !== null} aria-haspopup="dialog" onClick={() => setMoreOpen(true)}>
                              {hiddenCur ? `${SEC_ICON[hiddenCur] ?? ''} ${i18n.t(`sec.${hiddenCur}` as Key)}` : i18n.t('sec.more')} ▾
                            </button>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                  </div>
                  <EmbeddedContext.Provider value={true}>
                    {(() => {
                      switch (sections[tab]) {
                        case 'roster': return <RosterScreen />;
                        case 'plan': return <OpponentPage />;
                        case 'training': return <TrainingScreen />;
                        case 'staff': return <StaffPage />;
                        case 'youth': return <YouthPage />;
                        case 'loans': return <LoansPage />;
                        case 'contracts': return <ContractsPage />;
                        case 'loanMarket': return <LoanMarketPage />;
                        case 'search': return <MarketScreen />;
                        case 'scout': return <ScoutPage />;
                        case 'offers': return <NegotiationsPage />;
                        case 'table': return <LeagueScreen />;
                        case 'games': return <SchedulePage />;
                        case 'honours': return <HonoursPage />;
                        case 'club': return <ClubScreen />;
                        case 'fame': return <FamePage />;
                        case 'kit': return <KitPage />;
                        default:
                          return (
                            <MoreScreen
                              lang={lang}
                              setLang={setLang}
                              onReset={() => {
                                setHasGame(false);
                                setOverlays([]);
                              }}
                            />
                          );
                      }
                    })()}
                  </EmbeddedContext.Provider>
                </>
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
        {sheet?.kind === 'offer' && <OfferSheet playerId={sheet.playerId} fee={sheet.fee} salary={sheet.salary} years={sheet.years} loan={sheet.loan} />}
        {sheet?.kind === 'extend' && <ExtendSheet playerId={sheet.playerId} salary={sheet.salary} years={sheet.years} />}
        {sheet?.kind === 'loanOffer' && <LoanOfferSheet playerId={sheet.playerId} />}
        {sheet?.kind === 'tactics' && <TacticsSheet />}
        {sheet?.kind === 'news' && <NewsSheet />}
                          {moreOpen && tab !== 'overview' && (
                            <Sheet onClose={() => setMoreOpen(false)} label={i18n.t(`tab.${tab}` as Key)}>
                              <div className="card-head">
                                <h2>{i18n.t(`tab.${tab}` as Key)}</h2>
                                <button className="linkbtn" onClick={() => setMoreOpen(false)}>
                                  {i18n.t('close')}
                                </button>
                              </div>
                              <div className="sec-grid">
                                {(SECTIONS[tab] as readonly Section[]).map((sec) => (
                                  <button key={sec} className="sec-tile" aria-pressed={sections[tab] === sec} onClick={() => goSection(sec)}>
                                    <span className="ic" aria-hidden="true">{SEC_ICON[sec] ?? '•'}</span>
                                    {i18n.t(`sec.${sec}` as Key)}
                                  </button>
                                ))}
                              </div>
                            </Sheet>
                          )}
        {sheet?.kind === 'starter' && <StarterSheet playerId={sheet.playerId} />}
        {sheet?.kind === 'staff' && <StaffSheet role={sheet.role} />}
        {sheet?.kind === 'staffExtend' && <StaffExtendSheet staffId={sheet.staffId} />}
        {sheet?.kind === 'trainee' && <TraineeSheet id={sheet.id} />}
        {sheet?.kind === 'traineeHire' && <TraineeHireSheet />}
        {sheet?.kind === 'staffDeal' && <StaffDealSheet staffId={sheet.staffId} />}
        {sheet?.kind === 'staffExchange' && <StaffExchangeSheet />}
        {sheet?.kind === 'playerTraining' && <PlayerTrainingSheet playerId={sheet.playerId} />}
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
