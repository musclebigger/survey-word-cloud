import type { EffectSnapshot } from '../effects/types';
import { Field } from './Field';
import './stage.css';

interface StageProps {
  prompt: string;
  effectId: string;
  snapshot: EffectSnapshot;
  resetKey: string;
  status?: string;
}

/** One projected question: heading, answer count, the effect field, and the full answer list. */
export function Stage({ prompt, effectId, snapshot, resetKey, status }: StageProps) {
  const total = snapshot.submission_count;
  const answered = snapshot.items.filter((item) => item.count > 0);
  return (
    <section className="stage">
      <div className="stage-head">
        <h1>{prompt}</h1>
        <p className="stage-totals">{total} {total === 1 ? 'response' : 'responses'}</p>
      </div>
      <Field effectId={effectId} snapshot={snapshot} resetKey={resetKey} />
      {answered.length > 0 && (
        <details className="response-list">
          <summary>All answers</summary>
          <ul>
            {answered.map((item) => (
              <li key={item.key}><span>{item.label}</span><strong>{item.count}</strong></li>
            ))}
          </ul>
        </details>
      )}
      {status && <footer className="stage-foot"><span role="status">{status}</span></footer>}
    </section>
  );
}
