import { useState, type SubmitEvent } from 'react';
import { hostApi } from '../../lib/api';
import type { QuestionInput } from '../../lib/types';
import { urls } from '../../lib/urls';
import { blankQuestion, cleaned } from './components/questions';
import { QuestionsEditor } from './components/QuestionsEditor';
import { Link, navigate } from './router';
import { useAction } from './session';

/** A board is a title plus questions; each question carries its own effect. */
export function NewBoardPage({ eventId }: { eventId: string }) {
  const [title, setTitle] = useState('');
  const [questions, setQuestions] = useState<QuestionInput[]>(() => [blankQuestion()]);
  const create = useAction();

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (questions.some((question) => !question.effect_id)) {
      create.setNote('Choose an effect for every question.');
      return;
    }
    create.run(async () => {
      const board = await hostApi.createBoard(eventId, { title, questions: cleaned(questions) });
      navigate(urls.board(board.id));
    });
  }

  return (
    <>
      <div className="page-head">
        <div>
          <Link to={urls.event(eventId)} className="back">← Event</Link>
          <h1>New board</h1>
          <p className="muted">One QR code and one screen. Add questions of any type and choose how each is shown.</p>
        </div>
      </div>
      <form className="controls wide" onSubmit={submit}>
        <label htmlFor="board-title">Board title</label>
        <input id="board-title" maxLength={120} required value={title} onChange={(event) => setTitle(event.target.value)} />
        <QuestionsEditor value={questions} onChange={setQuestions} />
        {create.note && <p className="error" role="alert">{create.note}</p>}
        <div className="button-row">
          <button className="primary" disabled={create.busy}>Create board</button>
          <span className="hint inline">It starts as a draft; open it from the board page when you are ready.</span>
        </div>
      </form>
    </>
  );
}
