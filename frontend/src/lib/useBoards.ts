import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, hostApi } from './api';
import type { Board } from './types';

export type LiveStatus = 'connecting' | 'live' | 'reconnecting';

export interface LiveBoards {
  boards: Board[] | null;
  status: LiveStatus;
  error: ApiError | Error | null;
  refresh: () => Promise<void>;
}

/**
 * Live results for one event: listens to the host SSE stream and refetches /boards on every
 * `changed` event. Overlapping refreshes are coalesced so a burst of votes causes at most one
 * request in flight plus one follow-up.
 */
export function useBoards(eventId: string | null, initial: Board[] | null = null): LiveBoards {
  const [boards, setBoards] = useState<Board[] | null>(initial);
  const [status, setStatus] = useState<LiveStatus>('connecting');
  const [error, setError] = useState<ApiError | Error | null>(null);
  const state = useRef({ pending: false, dirty: false, alive: true });

  const refresh = useCallback(async () => {
    if (!eventId) return;
    const current = state.current;
    current.dirty = true;
    if (current.pending) return;
    current.pending = true;
    try {
      while (current.alive && current.dirty) {
        current.dirty = false;
        const next = await hostApi.boards(eventId);
        if (current.alive) { setBoards(next); setError(null); }
      }
    } catch (failure) {
      if (current.alive) setError(failure as Error);
    } finally {
      current.pending = false;
    }
  }, [eventId]);

  useEffect(() => {
    if (!eventId) return;
    const current = { pending: false, dirty: false, alive: true };
    state.current = current;
    setStatus('connecting');
    const source = new EventSource(hostApi.updatesUrl(eventId));
    source.addEventListener('ready', () => { setStatus('live'); refresh(); });
    source.addEventListener('changed', () => { refresh(); });
    source.onerror = () => {
      setStatus('reconnecting');
      // EventSource retries by itself; a refetch surfaces a 401 if the host session expired.
      refresh();
    };
    return () => { current.alive = false; source.close(); };
  }, [eventId, refresh]);

  return { boards, status, error, refresh };
}
