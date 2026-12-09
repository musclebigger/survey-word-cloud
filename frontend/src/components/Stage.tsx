import type { BoardSnapshot } from '../lib/types';
import { Field } from './Field';

interface StageProps {
  prompt: string;
  snapshot: BoardSnapshot;
  effect?: string | null;
  resetKey?: string | null;
  status?: string;
}

/** One projected board: question heading, response count, the effect field, and a word list. */
export function Stage({ prompt, snapshot, effect, resetKey, status }: StageProps) {
  const total = snapshot.submission_count;
  return (
    <section className="stage">
      <div className="stage-head">
        <h1>{prompt}</h1>
        <p className="stage-totals">{total} {total === 1 ? 'response' : 'responses'}</p>
      </div>
      <Field effect={effect} snapshot={snapshot} resetKey={resetKey} />
      {snapshot.keywords.length > 0 && (
        <details className="response-list">
          <summary>All submitted words</summary>
          <ul>
            {snapshot.keywords.map(({ word, count }) => (
              <li key={word}><span>{word}</span><strong>{count}</strong></li>
            ))}
          </ul>
        </details>
      )}
      {status && <footer className="stage-foot"><span role="status">{status}</span></footer>}
    </section>
  );
}
