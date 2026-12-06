import { createContext, useContext, useEffect, useState } from 'react';
import type { GameApi } from '../game/client';

export type Overlay =
  | { kind: 'player'; id: string }
  | { kind: 'offer'; playerId: string; fee?: number; salary?: number; years?: number; loan?: boolean }
  | { kind: 'scoutReport'; playerId: string }
  | { kind: 'extend'; playerId: string; salary?: number; years?: number }
  | { kind: 'tactics' }
  | { kind: 'news' }
  | { kind: 'starter'; playerId: string }
  | { kind: 'staff'; role: string }
  | { kind: 'staffExtend'; staffId: string }
  | { kind: 'trainee'; id: string }
  | { kind: 'traineeHire' }
  | { kind: 'staffDeal'; staffId: string }
  | { kind: 'staffExchange' }
  | { kind: 'playerTraining'; playerId: string }
  | { kind: 'report'; id: string }
  | { kind: 'live'; id: string }
  | { kind: 'loan'; playerId: string }
  | { kind: 'loanOffer'; playerId: string }
  | { kind: 'page'; page: 'club' | 'staff' | 'training' | 'schedule' | 'youth' | 'opponent' | 'scout' | 'honours' | 'depth' | 'fame' | 'locker' };

export interface AppCtx {
  api: GameApi;
  /** Playing on the shared server (true) or offline in this browser (false). */
  online: boolean;
  /** Signed-in account (online only). */
  account: string | null;
  signOut: () => void;
  version: number;
  refresh: () => void;
  toast: (msg: string) => void;
  open: (o: Overlay) => void;
  close: () => void;
  goTab: (tab: Tab, section?: Section) => void;
  /** Run an action with a busy overlay, then refresh all screens. */
  act: <T>(fn: () => Promise<T>) => Promise<T>;
}

export type Tab = 'overview' | 'team' | 'market' | 'league' | 'club';

/** Sections inside each bottom tab (shown as a segmented switch at the top). */
export const SECTIONS = {
  overview: [],
  team: ['roster', 'plan', 'training', 'staff', 'youth', 'loans', 'contracts'],
  market: ['search', 'loanMarket', 'scout', 'offers'],
  league: ['table', 'games', 'honours'],
  club: ['club', 'kit', 'fame', 'settings'],
} as const satisfies Record<Tab, readonly string[]>;
export type Section = (typeof SECTIONS)[keyof typeof SECTIONS][number];

/** Pages that used to open on top now live as a section of a tab. */
export const PAGE_HOME: Partial<Record<string, [Tab, Section]>> = {
  club: ['club', 'club'],
  training: ['team', 'training'],
  staff: ['team', 'staff'],
  youth: ['team', 'youth'],
  opponent: ['team', 'plan'],
  scout: ['market', 'scout'],
  honours: ['league', 'honours'],
  fame: ['club', 'fame'],
  schedule: ['league', 'games'],
  contracts: ['team', 'contracts'],
};

/** True while a page is shown as a tab section: its own top bar is hidden. */
export const EmbeddedContext = createContext(false);

export const AppContext = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const c = useContext(AppContext);
  if (!c) throw new Error('no app context');
  return c;
}

/** Load data from the game service and reload it after every action. */
export function useData<T>(load: (api: GameApi) => Promise<T>, deps: unknown[] = []): T | null {
  const { api, version } = useApp();
  const [data, setData] = useState<T | null>(null);
  useEffect(() => {
    let live = true;
    load(api).then((d) => live && setData(d), (e) => console.error(e));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, version, ...deps]);
  return data;
}
