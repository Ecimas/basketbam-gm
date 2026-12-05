/// <reference lib="webworker" />
import { GameService } from './service';
import { indexedDbStorage } from './storage';

/** Runs the game off the main thread so the UI stays smooth on phones. */
const service = new GameService(indexedDbStorage);
let queue: Promise<unknown> = Promise.resolve();

self.onmessage = (e: MessageEvent<{ id: number; method: string; args: unknown[] }>) => {
  const { id, method, args } = e.data;
  // One call at a time, in order: no two actions change the world at once.
  queue = queue.then(async () => {
    try {
      const fn = (service as unknown as Record<string, (...a: unknown[]) => unknown>)[method];
      if (typeof fn !== 'function') throw new Error(`unknown method ${method}`);
      const result = await fn.apply(service, args);
      self.postMessage({ id, result });
    } catch (err) {
      self.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
    }
  });
};
