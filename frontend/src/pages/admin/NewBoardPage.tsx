import { useState, type SubmitEvent } from 'react';
import { hostApi } from '../../lib/api';
import type { Effect, QuestionInput } from '../../lib/types';
import { urls } from '../../lib/urls';
import { EffectCard } from './components/EffectCard';
import { blankQuestion, cleaned } from './components/questions';
import { QuestionsEditor } from './components/QuestionsEditor';
import { Link, navigate } from './router';
import { useAction, useSession } from './session';

/** Step 1: pick an effect card. Step 2: title and questions of the types it supports. */
export function NewBoardPage({ eventId }: { eventId: string }) {
  const { effects } = useSession();
  const [effect, setEffect] = useState<Effect | null>(null);
  const [title, setTitle] = useState('');
  const [questions, setQuestions] = useState<QuestionInput[]>([]);
  const create = useAction();

  function choose(next: Effect) {
    setEffect(next);
    setQuestions([blankQuestion(next)]);
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!effect) return;
    create.run(async () => {
      const board = await hostApi.createBoard(eventId, { title, effect_id: effect.id, questions: cleaned(questions) });
      navigate(urls.board(board.id));
    });
  }

  return (
    <>
      <div className="page-head">
        <div>
          <Link to={urls.event(eventId)} className="back">← Event</Link>
          <h1>New board</h1>
          <p className="muted">Choose how results are shown, then add questions that effect supports.</p>
        </div>
      </div>
      <h2 className="section-title">1. Effect</h2>
      <div className="effect-grid">
        {effects.map((item) => (
          <EffectCard key={item.id} effect={item} selected={effect?.id === item.id} onSelect={() => choose(item)} />
        ))}
      </div>
      {effect && (
        <form className="controls wide" onSubmit={submit}>
          <h2>2. Questions for {effect.name}</h2>
          <label htmlFor="board-title">Board title</label>
          <input id="board-title" maxLength={120} required value={title} onChange={(event) => setTitle(event.target.value)} />
          <QuestionsEditor effect={effect} value={questions} onChange={setQuestions} />
          {create.note && <p className="error" role="alert">{create.note}</p>}
          <div className="button-row">
            <button className="primary" disabled={create.busy}>Create board</button>
            <span className="hint inline">It starts as a draft; open it from the board page when you are ready.</span>
          </div>
        </form>
      )}
    </>
  );
}
