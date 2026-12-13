/** Reuse only a recent successful health probe, never credentials or a session. */
export function createBackendReadinessProbe() {
  let readyUntil = 0;
  let pending: Promise<boolean> | undefined;

  return (signal: AbortSignal): Promise<boolean> => {
    if (signal.aborted) return Promise.resolve(false);
    if (Date.now() < readyUntil) return Promise.resolve(true);
    if (pending) return pending;
    pending = (async () => {
      try {
        const response = await fetch('/api/auth/health', {
          method: 'GET',
          cache: 'no-store',
          signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
        });
        const payload = response.ok ? await response.json() : null;
        const ready = !signal.aborted && payload?.ready === true;
        if (ready) readyUntil = Date.now() + 30000;
        return ready;
      } catch {
        return false;
      } finally {
        pending = undefined;
      }
    })();
    return pending;
  };
}
