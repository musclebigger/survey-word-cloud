import type { CSSProperties } from 'react';
import type { Question, QuestionResults } from '../../../lib/types';
import { QUESTION_TYPE_LABELS } from './labels';

/** Host-side tally of every question (independent of the projector effect). */
export function ResultsList({ questions, results }: { questions: readonly Question[]; results: readonly QuestionResults[] }) {
  return (
    <div className="stat-cards">
      {questions.map((question, index) => {
        const result = results.find((entry) => entry.question_id === question.id);
        const items = result?.items ?? [];
        const total = result?.submission_count ?? 0;
        const top = Math.max(1, ...items.map((item) => item.count));
        return (
          <article className="stat-card" key={question.id}>
            <header>
              <h2>Q{index + 1}. {question.prompt}</h2>
              <span className="meta">{QUESTION_TYPE_LABELS[question.type]} · {total} {total === 1 ? 'response' : 'responses'}</span>
            </header>
            {items.length === 0 ? <p className="none">Waiting for the first answer.</p> : (
              <ol className="bars">
                {items.map((item, rank) => (
                  <li key={item.key} className={rank === 0 && item.count > 0 ? 'leader' : ''}>
                    <span className="rank">{rank + 1}</span>
                    <span className="bar" style={{ '--w': (item.count / top) * 100 + '%' } as CSSProperties}>
                      <span title={item.label}>{item.label}</span>
                    </span>
                    <span className="num"><strong>{item.count}</strong><small>{Math.round(item.share * 100)}%</small></span>
                  </li>
                ))}
              </ol>
            )}
          </article>
        );
      })}
    </div>
  );
}
