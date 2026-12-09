import { useCallback, useEffect, useState } from 'react';
import { hostApi } from '../../lib/api';
import type { BoardDetail, QuestionInput, QuestionResults } from '../../lib/types';
import { urls } from '../../lib/urls';
import { exportResultsCsv } from './components/csv';
import { EffectCard } from './components/EffectCard';
import { InvitePanel } from './components/InvitePanel';
import { QUESTION_TYPE_LABELS } from './components/labels';
import { cleaned, compatibleEffects, toInputs } from './components/questions';
import { QuestionsEditor } from './components/QuestionsEditor';
import { ResultsList } from './components/ResultsList';
import { StatusBadge } from './components/StatusBadge';
import { Link, navigate } from './router';
import { useAction, useHostLive, useSession } from './session';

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
          <EffectPanel board={board} refresh={live.refresh} />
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
    await hostApi.updateBoard(board.id, { title });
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

/** Rebind the board to another effect that supports all of its questions. */
function EffectPanel({ board, refresh }: { board: BoardDetail; refresh: () => Promise<void> }) {
  const { effects, effect } = useSession();
  const action = useAction();
  const compatible = new Set(compatibleEffects(effects, board.questions).map((item) => item.id));
  const current = effect(board.effect_id);

  return (
    <section className="controls">
      <h2>Effect</h2>
      <p>How this board’s results are shown on its screen. You can switch to any effect that supports these questions.</p>
      <div className="effect-stack">
        {current && <EffectCard effect={current} selected />}
        {effects.filter((item) => item.id !== board.effect_id).map((item) => (
          <EffectCard
            key={item.id}
            effect={item}
            disabledReason={compatible.has(item.id) ? undefined : 'Does not support these questions'}
            onSelect={() => action.run(async () => {
              await hostApi.updateBoard(board.id, { effect_id: item.id });
              await refresh();
              return 'Effect changed.';
            })}
          />
        ))}
      </div>
      {action.note && <p role="status">{action.note}</p>}
    </section>
  );
}

/** Edit questions while the board has no answers; afterwards they are locked until cleared. */
function QuestionsPanel({ board, refresh }: { board: BoardDetail; refresh: () => Promise<void> }) {
  const { effect } = useSession();
  const boundEffect = effect(board.effect_id);
  const [draft, setDraft] = useState<QuestionInput[] | null>(null);
  const action = useAction();
  const locked = board.answer_count > 0;

  const save = () => draft && action.run(async () => {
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
        {!draft && !locked && boundEffect && <button className="outline small" onClick={() => setDraft(toInputs(board.questions))}>Edit</button>}
      </div>
      {draft && boundEffect ? (
        <form onSubmit={(event) => { event.preventDefault(); save(); }}>
          <QuestionsEditor effect={boundEffect} value={draft} onChange={setDraft} />
          <div className="button-row">
            <button className="primary" disabled={action.busy}>Save questions</button>
            <button type="button" className="quiet" onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </form>
      ) : (
        <ol className="question-list">
          {board.questions.map((question) => (
            <li key={question.id}>
              <span>{question.prompt}</span>
              <span className="chip">{QUESTION_TYPE_LABELS[question.type]}</span>
              {question.options.length > 0 && <span className="muted options">{question.options.map((option) => option.label).join(' · ')}</span>}
            </li>
          ))}
        </ol>
      )}
      {locked && <p className="hint">Questions are locked because this board has answers. Clear the answers to edit them.</p>}
      <div className="danger-zone">
        <button className="danger" onClick={clear} disabled={action.busy || board.answer_count === 0}>Clear all answers</button>
      </div>
      {action.note && <p role="status">{action.note}</p>}
    </section>
  );
}
