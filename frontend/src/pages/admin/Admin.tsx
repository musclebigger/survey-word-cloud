import { useCallback, useEffect, useState, type SubmitEvent } from 'react';
import { Brand } from '../../components/Brand';
import { ApiError, hostApi } from '../../lib/api';
import type { Board } from '../../lib/types';
import { Dashboard } from './Dashboard';
import { recentEvents, rememberEvent } from './recent';

type View =
  | { kind: 'checking' }
  | { kind: 'login'; then: () => void; error?: string }
  | { kind: 'picker'; openError?: string; openId?: string }
  | { kind: 'dashboard'; eventId: string; boards: Board[] };

function setEventInUrl(id: string | null) {
  history.replaceState(null, '', id ? '?event=' + encodeURIComponent(id) : location.pathname);
}

export function Admin() {
  const [view, setView] = useState<View>({ kind: 'checking' });

  const showPicker = useCallback((openError?: string, openId?: string) => {
    setEventInUrl(null);
    document.title = 'Host console · Word Rise';
    setView({ kind: 'picker', openError, openId });
  }, []);

  const openEvent = useCallback(async (id: string): Promise<string | null> => {
    try {
      const boards = await hostApi.boards(id);
      rememberEvent(id);
      setEventInUrl(id);
      setView({ kind: 'dashboard', eventId: id, boards });
      return null;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setView({ kind: 'login', then: () => openEvent(id), error: error.message });
        return null;
      }
      return (error as Error).message;
    }
  }, []);

  const start = useCallback(async () => {
    const id = new URLSearchParams(location.search).get('event');
    if (id) {
      const error = await openEvent(id);
      if (error) showPicker(error, id);
      return;
    }
    if (await hostApi.isSignedIn()) showPicker();
    else setView({ kind: 'login', then: () => start() });
  }, [openEvent, showPicker]);

  useEffect(() => { start(); }, [start]);

  const authLost = useCallback((eventId: string) => {
    setView({ kind: 'login', then: () => openEvent(eventId), error: 'Sign in again to continue.' });
  }, [openEvent]);

  return (
    <>
      <header className="top">
        <Brand><span className="admin-tag">Host console</span></Brand>
        <div className="top-actions">
          {view.kind === 'dashboard' && <button className="quiet" onClick={() => showPicker()}>Switch event</button>}
        </div>
      </header>
      {view.kind === 'login' && <Login error={view.error} onSignedIn={view.then} />}
      {view.kind === 'picker' && (
        <EventPicker openError={view.openError} openId={view.openId} onOpen={openEvent}
          onCreated={(id, boards) => { setEventInUrl(id); setView({ kind: 'dashboard', eventId: id, boards }); }}
          onAuthLost={() => setView({ kind: 'login', then: () => showPicker(), error: 'Sign in again to continue.' })} />
      )}
      {view.kind === 'dashboard' && (
        <Dashboard key={view.eventId} eventId={view.eventId} initialBoards={view.boards} onAuthLost={() => authLost(view.eventId)} />
      )}
    </>
  );
}

function Login({ error, onSignedIn }: { error?: string; onSignedIn: () => void }) {
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState(error ?? '');
  const [busy, setBusy] = useState(false);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      await hostApi.login(password);
      setPassword('');
      onSignedIn();
    } catch (failure) {
      setMessage((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="admin-narrow">
      <form className="controls" onSubmit={submit}>
        <h2>Host sign in</h2>
        <label htmlFor="password">Host password</label>
        <input id="password" type="password" required autoComplete="current-password" autoFocus
          value={password} onChange={(event) => setPassword(event.target.value)} />
        {message && <p className="error" role="alert">{message}</p>}
        <button className="primary" disabled={busy}>Sign in</button>
      </form>
    </section>
  );
}

interface PickerProps {
  openError?: string;
  openId?: string;
  onOpen: (id: string) => Promise<string | null>;
  onCreated: (id: string, boards: Board[]) => void;
  onAuthLost: () => void;
}

function EventPicker({ openError, openId, onOpen, onCreated, onAuthLost }: PickerProps) {
  const [name, setName] = useState('');
  const [prompts, setPrompts] = useState(['', '']);
  const [createError, setCreateError] = useState('');
  const [creating, setCreating] = useState(false);
  const [id, setId] = useState(openId ?? '');
  const [openMessage, setOpenMessage] = useState(openError ?? '');
  const recent = recentEvents();

  async function create(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = prompts.map((prompt) => prompt.trim());
    if (!name.trim() || cleaned.some((prompt) => !prompt)) { setCreateError('Fill in the name and both questions.'); return; }
    setCreating(true);
    setCreateError('');
    try {
      const created = await hostApi.createEvent(name.trim());
      rememberEvent(created.id, name.trim());
      await hostApi.publish(created.id, cleaned);
      onCreated(created.id, await hostApi.boards(created.id));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onAuthLost();
      else setCreateError((error as Error).message);
    } finally {
      setCreating(false);
    }
  }

  async function open(target: string) {
    setOpenMessage('');
    const error = await onOpen(target.trim());
    if (error) setOpenMessage(error);
  }

  return (
    <section className="admin-narrow">
      <form className="controls" onSubmit={create}>
        <h2>New event</h2>
        <label htmlFor="new-name">Event name</label>
        <input id="new-name" maxLength={120} required value={name} onChange={(event) => setName(event.target.value)} />
        {prompts.map((prompt, index) => (
          <div key={index}>
            <label htmlFor={'new-q' + index}>Question {index + 1}</label>
            <input id={'new-q' + index} maxLength={300} required value={prompt}
              onChange={(event) => setPrompts(prompts.map((old, i) => (i === index ? event.target.value : old)))} />
          </div>
        ))}
        {createError && <p className="error" role="alert">{createError}</p>}
        <button className="primary" disabled={creating}>Create and publish</button>
      </form>
      <form className="controls" onSubmit={(event) => { event.preventDefault(); open(id); }}>
        <h2>Open an existing event</h2>
        <label htmlFor="open-id">Event ID</label>
        <div className="input-row">
          <input id="open-id" required spellCheck={false} value={id} onChange={(event) => setId(event.target.value)}
            placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" />
          <button className="outline">Open</button>
        </div>
        {openMessage && <p className="error" role="alert">{openMessage}</p>}
        {recent.length > 0 && (
          <>
            <label>Recent on this browser</label>
            <ul className="recent">
              {recent.map((entry) => (
                <li key={entry.id}>
                  <button type="button" onClick={() => open(entry.id)}>
                    <span>{entry.name}</span>
                    <small>{entry.id} · {new Date(entry.at).toLocaleString()}</small>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </form>
    </section>
  );
}
