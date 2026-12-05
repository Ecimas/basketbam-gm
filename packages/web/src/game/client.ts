import type { GameService } from './service';

type Methods = {
  [K in keyof GameService as GameService[K] extends (...a: never[]) => unknown ? K : never]: GameService[K];
};
/** Every service method, made async (the call crosses into the worker). */
export type GameApi = {
  [K in keyof Methods]: Methods[K] extends (...a: infer A) => infer R ? (...a: A) => Promise<Awaited<R>> : never;
};

export function createGameApi(): GameApi {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  let next = 1;
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  worker.onmessage = (e: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
    const p = pending.get(e.data.id);
    if (!p) return;
    pending.delete(e.data.id);
    if (e.data.error) p.reject(new Error(e.data.error));
    else p.resolve(e.data.result);
  };
  return new Proxy({} as GameApi, {
    get(_t, method: string) {
      return (...args: unknown[]) =>
        new Promise((resolve, reject) => {
          const id = next++;
          pending.set(id, { resolve, reject });
          worker.postMessage({ id, method, args });
        });
    },
  });
}
