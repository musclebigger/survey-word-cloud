import { useState, type SubmitEvent } from 'react';
import { ApiError, guestApi } from '../../lib/api';
import type { AnswerInput, GuestQuestion } from '../../lib/types';

interface Props {
  boardId: string;
  open: boolean;
  question: GuestQuestion;
  onAnswered: () => Promise<void>;
}

/** One question: the input matches the question type; status comes from the server. */
export function QuestionCard({ boardId, open, question, onAnswered }: Props) {
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const multiple = question.type === 'multiple_choice';

  const status = question.submitted ? '✓ Submitted' : !open ? 'Collection has closed.' : message;
  const showForm = open && !question.submitted;

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const answer: AnswerInput = question.type === 'open_text'
      ? { question_id: question.id, text: text.trim() }
      : { question_id: question.id, option_ids: picked };
    if ('text' in answer ? !answer.text : !answer.option_ids.length) return;
    setBusy(true);
    setMessage('');
    try {
      await guestApi.submit(boardId, answer);
    } catch (error) {
      if (!(error instanceof ApiError && error.code === 'already_submitted')) {
        setMessage(error instanceof ApiError ? error.message : 'Connection interrupted. Try again.');
      }
    } finally {
      setBusy(false);
      onAnswered().catch(() => {});
    }
  }

  function toggle(optionId: string) {
    setPicked((current) => multiple
      ? (current.includes(optionId) ? current.filter((id) => id !== optionId) : [...current, optionId])
      : [optionId]);
  }

  return (
    <section className="controls">
      <h2>{question.prompt}</h2>
      {status && <p role="status">{status}</p>}
      {showForm && (
        <form onSubmit={submit} aria-label={question.prompt}>
          {question.type === 'open_text' ? (
            <label>
              Your answer, in a few words
              <input value={text} onChange={(event) => setText(event.target.value)} maxLength={40} required />
            </label>
          ) : (
            <fieldset className="choices">
              <legend>{multiple ? 'Pick all that apply' : 'Pick one'}</legend>
              {question.options.map((option) => (
                <label key={option.id} className={'choice' + (picked.includes(option.id) ? ' picked' : '')}>
                  <input
                    type={multiple ? 'checkbox' : 'radio'}
                    name={question.id}
                    checked={picked.includes(option.id)}
                    onChange={() => toggle(option.id)}
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </fieldset>
          )}
          <button className="primary" disabled={busy || (question.type !== 'open_text' && picked.length === 0)}>Submit</button>
        </form>
      )}
    </section>
  );
}
