import { useState, type SubmitEvent } from 'react';
import { hostApi } from '../../lib/api';

export function Login({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      await hostApi.login(password);
      setPassword('');
      await onSignedIn();
    } catch (failure) {
      setMessage((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="narrow">
      <form className="controls" onSubmit={submit}>
        <h2>Host sign in</h2>
        <label htmlFor="password">Host password</label>
        <input id="password" type="password" required autoComplete="current-password" autoFocus
          value={password} onChange={(event) => setPassword(event.target.value)} />
        {message && <p className="error" role="alert">{message}</p>}
        <button className="primary block" disabled={busy}>Sign in</button>
      </form>
    </section>
  );
}
