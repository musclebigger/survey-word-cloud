import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { hostApi, isUnauthorized } from '../../lib/api';
import type { Effect } from '../../lib/types';
import { useLive, type Live } from '../../lib/useLive';
import { Login } from './Login';

interface Session {
  /** The backend effect catalog. */
  effects: readonly Effect[];
  effect: (id: string) => Effect | undefined;
  /** Call when a request came back 401: shows the sign-in form, then reloads the page content. */
  expired: () => void;
}

const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession outside SessionGate');
  return session;
}

/**
 * Signs the host in, loads the effect catalog once, and re-prompts whenever a request reports
 * an expired session. Children remount after signing in again so they refetch.
 */
export function SessionGate({ children }: { children: ReactNode }) {
  const [effects, setEffects] = useState<Effect[] | null>(null);
  const [state, setState] = useState<'checking' | 'signedIn' | 'signedOut'>('checking');
  const [epoch, setEpoch] = useState(0);

  const load = useCallback(async () => {
    try {
      setEffects(await hostApi.effects());
      setState('signedIn');
    } catch (error) {
      if (isUnauthorized(error)) setState('signedOut');
      else throw error;
    }
  }, []);

  useEffect(() => { load().catch(() => setState('signedOut')); }, [load]);

  const expired = useCallback(() => setState('signedOut'), []);
  const session = useMemo<Session | null>(() => effects && {
    effects,
    effect: (id) => effects.find((effect) => effect.id === id),
    expired,
  }, [effects, expired]);

  if (state === 'signedOut') {
    return <Login onSignedIn={async () => { await load(); setEpoch((value) => value + 1); }} />;
  }
  if (state === 'checking' || !session) return null;
  return <SessionContext.Provider value={session} key={epoch}>{children}</SessionContext.Provider>;
}

/** `useLive` for host data: an expired session sends the host back to sign-in. */
export function useHostLive<T>(load: () => Promise<T>, streamUrl: string): Live<T> {
  const live = useLive(load, streamUrl);
  const { expired } = useSession();
  useEffect(() => { if (isUnauthorized(live.error)) expired(); }, [live.error, expired]);
  return live;
}

/** Runs host actions with a busy flag and a status note; 401s go back to sign-in. */
export function useAction() {
  const { expired } = useSession();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const run = useCallback(async (action: () => Promise<string | void>) => {
    setBusy(true);
    setNote('');
    try {
      const message = await action();
      if (message) setNote(message);
    } catch (error) {
      if (isUnauthorized(error)) expired();
      else setNote((error as Error).message);
    } finally {
      setBusy(false);
    }
  }, [expired]);

  return { busy, note, setNote, run };
}
