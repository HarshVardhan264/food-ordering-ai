import { apiOrigin } from './config';

export type ReadinessStatus = 'connecting' | 'ready' | 'unavailable';

// One shared check per page load, including React Strict Mode remounts.
export function createReadinessCheck(origin = apiOrigin) {
  let status: ReadinessStatus = 'connecting';
  let running: Promise<void> | undefined;
  const listeners = new Set<() => void>();
  const update = (next: ReadinessStatus) => {
    status = next;
    listeners.forEach((listener) => listener());
  };

  async function attempt(): Promise<boolean> {
    const controller = new AbortController();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const expired = new Promise<never>((_, reject) => {
        timeout = setTimeout(() => { controller.abort(); reject(new Error('Readiness timeout')); }, 8000);
      });
      const response = await Promise.race([
        fetch(`${origin}/api/health/ready`, { signal: controller.signal, cache: 'no-store' }),
        expired,
      ]);
      if (!response.ok) return false;
      const body: unknown = await Promise.race([response.json(), expired]);
      return typeof body === 'object' && body !== null && 'status' in body && body.status === 'ready';
    } catch {
      return false;
    } finally {
      clearTimeout(timeout);
    }
  }

  function start(): Promise<void> {
    if (running) return running;
    update('connecting');
    running = (async () => {
      for (let index = 0; index < 3; index++) {
        if (await attempt()) { update('ready'); return; }
        if (index < 2) await new Promise<void>((resolve) => setTimeout(resolve, 1500 * 2 ** index));
      }
      update('unavailable');
    })().finally(() => { running = undefined; });
    return running;
  }

  let started = false;
  return {
    getSnapshot: () => status,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    startOnce: () => { if (!started) { started = true; void start(); } },
    retry: () => { if (status === 'unavailable') void start(); },
  };
}

export const readiness = createReadinessCheck();

