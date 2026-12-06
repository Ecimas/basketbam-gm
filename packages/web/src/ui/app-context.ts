import { createContext, useContext, useEffect, useState } from 'react';
import type { GameApi } from '../game/client';

export type Overlay =
  | { kind: 'player'; id: string }
  | { kind: 'offer'; playerId: string; fee?: number }
  | { kind: 'scoutReport'; playerId: string }
  | { kind: 'extend'; playerId: string }
  | { kind: 'tactics' }
  | { kind: 'starter'; playerId: string }
  | { kind: 'staff'; role: string }
  | { kind: 'playerTraining'; playerId: string }
  | { kind: 'report'; id: string }
  | { kind: 'page'; page: 'club' | 'training' | 'schedule' | 'youth' | 'opponent' | 'scout' | 'honours' | 'depth' };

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
  goTab: (tab: Tab) => void;
  /** Run an action with a busy overlay, then refresh all screens. */
  act: <T>(fn: () => Promise<T>) => Promise<T>;
}

export type Tab = 'overview' | 'roster' | 'market' | 'league' | 'more';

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
