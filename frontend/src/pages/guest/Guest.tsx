import { useCallback, useEffect, useState, type SubmitEvent } from 'react';
import { Brand } from '../../components/Brand';
import { ApiError, guestApi } from '../../lib/api';
import type { GuestQuestion } from '../../lib/types';

const eventId = decodeURIComponent(location.pathname.split('/').at(-1) ?? '');

export function Guest() {
  const [questions, setQuestions] = useState<GuestQuestion[] | null>(null);
  const [fatal, setFatal] = useState('');

  const refresh = useCallback(async () => {
    setQuestions(await guestApi.questions(eventId));
  }, []);

  useEffect(() => {
    let timer: number | undefined;
    (async () => {
      try {
        await guestApi.join(eventId);
        await refresh();
        timer = window.setInterval(() => { refresh().catch(() => {}); }, 3000);
      } catch {
        setFatal('Check the invite link and try again.');
      }
    })();
    return () => window.clearInterval(timer);
  }, [refresh]);

  const heading = fatal ? 'Could not join' : questions === null ? 'Joining…' : questions.length ? 'Share your thoughts' : 'Waiting for questions';

  return (
    <div className="guest-wrap">
      <Brand />
      <h1>{heading}</h1>
      {fatal && <p className="guest-note" role="status">{fatal}</p>}
      <div className="guest-questions">
        {questions?.map((question) => (
          <QuestionCard key={question.id} question={question} onSubmitted={refresh} />
        ))}
      </div>
    </div>
  );
}

function QuestionCard({ question, onSubmitted }: { question: GuestQuestion; onSubmitted: () => Promise<void> }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  // The server is the source of truth: if the host clears votes, `submitted` turns false again.
  const showForm = !question.submitted && question.is_open;
  const status = question.submitted ? '✓ Submitted' : !question.is_open ? 'Collection has closed.' : message;

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const keyword = value.trim();
    if (!keyword) return;
    setBusy(true);
    setMessage('');
    try {
      await guestApi.submit(eventId, question.id, keyword);
      setValue('');
    } catch (error) {
      if (!(error instanceof ApiError && error.code === 'already_submitted')) {
        setMessage(error instanceof ApiError ? error.message : 'Connection interrupted. Try again.');
      }
    } finally {
      setBusy(false);
      onSubmitted().catch(() => {});
    }
  }

  return (
    <section className="controls">
      <h2>{question.prompt}</h2>
      {status && <p role="status">{status}</p>}
      {showForm && (
        <form onSubmit={submit} aria-label={question.prompt}>
          <label>
            Your answer, in a few words
            <input value={value} onChange={(event) => setValue(event.target.value)} maxLength={40} required />
          </label>
          <button className="primary" disabled={busy}>Submit</button>
        </form>
      )}
    </section>
  );
}
