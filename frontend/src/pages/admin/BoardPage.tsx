import { useCallback, useEffect, useState } from 'react';
import { hostApi } from '../../lib/api';
import { getEffect } from '../../effects/registry';
import type { BoardDetail, Question, QuestionInput, QuestionResults } from '../../lib/types';
import { urls } from '../../lib/urls';
import { exportResultsCsv } from './components/csv';
import { EffectPicker } from './components/EffectPicker';
import { InvitePanel } from './components/InvitePanel';
import { QUESTION_TYPE_LABELS } from './components/labels';
import { cleaned, toInputs } from './components/questions';
import { QuestionsEditor } from './components/QuestionsEditor';
import { ResultsList } from './components/ResultsList';
import { StatusBadge } from './components/StatusBadge';
import { Link, navigate } from './router';
import { useAction, useHostLive } from './session';

interface BoardData {
  board: BoardDetail;
  results: QuestionResults[];
}

export function BoardPage({ boardId }: { boardId: string }) {
  const load = useCallback(async (): Promise<BoardData> => {
    const [board, results] = await Promise.all([hostApi.board(boardId), hostApi.results(boardId)]);
    return { board, results };
  }, [boardId]);
  const live = useHostLive(load, hostApi.boardUpdatesUrl(boardId));

  useEffect(() => { if (live.data) document.title = live.data.board.title + ' · Word Rise'; }, [live.data]);

  if (!live.data) return <p className="muted">{live.error ? live.error.message : 'Loading…'}</p>;
  const { board, results } = live.data;

  return (
    <>
      <BoardHeader board={board} results={results} refresh={live.refresh} />
      <div className="admin-grid">
        <aside className="admin-side">
          <InvitePanel boardId={board.id} title={board.title} />
        </aside>
        <section className="admin-stats">
          <QuestionsPanel board={board} refresh={live.refresh} />
          <ResultsList questions={board.questions} results={results} />
        </section>
      </div>
    </>
  );
}

function BoardHeader({ board, results, refresh }: { board: BoardDetail; results: QuestionResults[]; refresh: () => Promise<void> }) {
  const [title, setTitle] = useState(board.title);
  const action = useAction();
  useEffect(() => setTitle(board.title), [board.title]);

  const rename = () => title.trim() !== board.title && action.run(async () => {
    await hostApi.renameBoard(board.id, title);
    await refresh();
  });
  const toggle = () => action.run(async () => {
    await (board.status === 'open' ? hostApi.closeBoard(board.id) : hostApi.openBoard(board.id));
    await refresh();
  });
  const remove = () => confirm(`Delete “${board.title}” with its questions and ${board.answer_count} answers? This cannot be undone.`)
    && action.run(async () => {
      await hostApi.deleteBoard(board.id);
      navigate(urls.event(board.event_id));
    });

  return (
    <div className="page-head">
      <div className="grow">
        <Link to={urls.event(board.event_id)} className="back">← Event</Link>
        <div className="title-row">
          <input className="title-input" aria-label="Board title" value={title} maxLength={120}
            onChange={(event) => setTitle(event.target.value)} onBlur={rename}
            onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
          <StatusBadge status={board.status} />
        </div>
        <p className="muted">{board.answer_count} {board.answer_count === 1 ? 'answer' : 'answers'}</p>
        {action.note && <p className="error" role="alert">{action.note}</p>}
      </div>
      <div className="button-row">
        <button className={board.status === 'open' ? 'outline' : 'primary'} onClick={toggle} disabled={action.busy}>
          {board.status === 'open' ? 'Stop collecting' : board.status === 'draft' ? 'Start collecting' : 'Reopen'}
        </button>
        <a className="button outline" href={urls.screen(board.id)} target="_blank" rel="noopener">Open screen ↗</a>
        <button className="outline" onClick={() => exportResultsCsv(board, results)}>Export CSV</button>
        <button className="danger" onClick={remove} disabled={action.busy}>Delete</button>
      </div>
    </div>
  );
}

/**
 * Question content can be edited while the board has no answers; afterwards it is locked until
 * the answers are cleared. Each question's effect can be changed at any time.
 */
function QuestionsPanel({ board, refresh }: { board: BoardDetail; refresh: () => Promise<void> }) {
  const [draft, setDraft] = useState<QuestionInput[] | null>(null);
  const action = useAction();
  const locked = board.answer_count > 0;

  const save = () => draft && action.run(async () => {
    if (draft.some((question) => !question.effect_id)) return 'Choose an effect for every question.';
    await hostApi.replaceQuestions(board.id, cleaned(draft));
    setDraft(null);
    await refresh();
    return 'Questions saved.';
  });
  const clear = () => confirm(`Delete all ${board.answer_count} answers on this board? This cannot be undone. Export CSV first if you need them.`)
    && action.run(async () => {
      const { removed } = await hostApi.clearAnswers(board.id);
      await refresh();
      return `Cleared ${removed} ${removed === 1 ? 'answer' : 'answers'}.`;
    });

  return (
    <section className="controls">
      <div className="panel-head">
        <h2>Questions</h2>
        {!draft && !locked && <button className="outline small" onClick={() => setDraft(toInputs(board.questions))}>Edit questions</button>}
      </div>
      {draft ? (
        <form onSubmit={(event) => { event.preventDefault(); save(); }}>
          <QuestionsEditor value={draft} onChange={setDraft} />
          <div className="button-row">
            <button className="primary" disabled={action.busy}>Save questions</button>
            <button type="button" className="quiet" onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </form>
      ) : (
        <ol className="question-list">
          {board.questions.map((question) => (
            <QuestionRow key={question.id} boardId={board.id} question={question} refresh={refresh} />
          ))}
        </ol>
      )}
      {locked && <p className="hint">Question content is locked because this board has answers. Clear the answers to edit it; effects can still be changed.</p>}
      <div className="danger-zone">
        <button className="danger" onClick={clear} disabled={action.busy || board.answer_count === 0}>Clear all answers</button>
      </div>
      {action.note && <p role="status">{action.note}</p>}
    </section>
  );
}

/** One question with its current effect; the effect can be switched at any time. */
function QuestionRow({ boardId, question, refresh }: { boardId: string; question: Question; refresh: () => Promise<void> }) {
  const [picking, setPicking] = useState(false);
  const action = useAction();
  const effectName = getEffect(question.effect_id)?.name ?? `Unavailable effect “${question.effect_id}”`;
  const sample = { type: question.type, options: question.options.map((option) => option.label) };

  const choose = (effectId: string) => action.run(async () => {
    await hostApi.setQuestionEffect(boardId, question.id, effectId);
    setPicking(false);
    await refresh();
  });

  return (
    <li>
      <span>{question.prompt}</span>
      <span className="chip">{QUESTION_TYPE_LABELS[question.type]}</span>
      {question.options.length > 0 && <span className="muted options">{question.options.map((option) => option.label).join(' · ')}</span>}
      <div className="question-effect">
        <span className="muted">Effect: <strong>{effectName}</strong></span>
        <button className="quiet small" onClick={() => setPicking(!picking)}>{picking ? 'Close' : 'Change effect'}</button>
      </div>
      {picking && <EffectPicker value={question.effect_id} sample={sample} onChange={choose} disabled={action.busy} />}
      {action.note && <p className="error" role="alert">{action.note}</p>}
    </li>
  );
}
