import { useCallback, useEffect, useRef, useState } from 'react';

export type LiveStatus = 'connecting' | 'live' | 'reconnecting';

export interface Live<T> {
  data: T | null;
  status: LiveStatus;
  error: Error | null;
  /** Reload now (e.g. after an action). Overlapping calls are coalesced. */
  refresh: () => Promise<void>;
}

/**
 * Keeps `load()` fresh: loads once, then reloads on every SSE `changed` event from `streamUrl`.
 * A burst of events causes at most one request in flight plus one follow-up.
 * `load` must be stable for a given resource (memoise it on its ids).
 */
export function useLive<T>(load: () => Promise<T>, streamUrl: string): Live<T> {
  const [data, setData] = useState<T | null>(null);
  const [status, setStatus] = useState<LiveStatus>('connecting');
  const [error, setError] = useState<Error | null>(null);
  const run = useRef({ alive: true, pending: false, dirty: false });

  const refresh = useCallback(async () => {
    const current = run.current;
    current.dirty = true;
    if (current.pending) return;
    current.pending = true;
    try {
      while (current.alive && current.dirty) {
        current.dirty = false;
        const next = await load();
        if (current.alive) { setData(next); setError(null); }
      }
    } catch (failure) {
      if (current.alive) setError(failure as Error);
    } finally {
      current.pending = false;
    }
  }, [load]);

  useEffect(() => {
    const current = { alive: true, pending: false, dirty: false };
    run.current = current;
    setData(null);
    setStatus('connecting');
    refresh();
    const source = new EventSource(streamUrl);
    source.addEventListener('ready', () => setStatus('live'));
    source.addEventListener('changed', () => { refresh(); });
    source.onerror = () => {
      setStatus('reconnecting');
      refresh();
    };
    return () => { current.alive = false; source.close(); };
  }, [streamUrl, refresh]);

  return { data, status, error, refresh };
}
