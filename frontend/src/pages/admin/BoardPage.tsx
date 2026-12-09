import { useCallback, useEffect, useState } from 'react';
import { hostApi } from '../../lib/api';
import type { BoardDetail, QuestionInput, QuestionResults } from '../../lib/types';
import { urls } from '../../lib/urls';
import { exportResultsCsv } from './components/csv';
import { InvitePanel } from './components/InvitePanel';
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
        <p className="muted">Version {board.version} · {board.answer_count} {board.answer_count === 1 ? 'answer' : 'answers'}</p>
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

const sameQuestions = (a: QuestionInput[], b: QuestionInput[]) => JSON.stringify(cleaned(a)) === JSON.stringify(cleaned(b));

/**
 * The questions are always editable as a draft. Publishing turns the draft into the board's next
 * version: the screen, participants and results switch to it, while earlier versions and their
 * answers stay stored. Nothing changes for participants until the host publishes.
 */
function QuestionsPanel({ board, refresh }: { board: BoardDetail; refresh: () => Promise<void> }) {
  const published = toInputs(board.questions);
  const [draft, setDraft] = useState<QuestionInput[]>(published);
  const [baseVersion, setBaseVersion] = useState(board.version);
  const action = useAction();
  const changed = !sameQuestions(draft, published);

  // Follow a version published elsewhere (another tab), unless there are unpublished edits.
  useEffect(() => {
    if (board.version !== baseVersion && !changed) {
      setDraft(toInputs(board.questions));
      setBaseVersion(board.version);
    }
  }, [board.version, board.questions, baseVersion, changed]);

  const publish = () => action.run(async () => {
    if (draft.some((question) => !question.effect_id)) return 'Choose an effect for every question.';
    const next = board.version + 1;
    if (!confirm(`Publish version ${next}? The screen and results start again from zero and participants answer the new questions. Answers to version ${board.version} stay stored.`)) return;
    const updated = await hostApi.publish(board.id, cleaned(draft));
    setDraft(toInputs(updated.questions));
    setBaseVersion(updated.version);
    await refresh();
    return `Version ${updated.version} published.`;
  });
  const discard = () => setDraft(published);
  const clear = () => confirm(`Delete all ${board.answer_count} answers to version ${board.version}? This cannot be undone. Export CSV first if you need them.`)
    && action.run(async () => {
      const { removed } = await hostApi.clearAnswers(board.id);
      await refresh();
      return `Cleared ${removed} ${removed === 1 ? 'answer' : 'answers'}.`;
    });

  return (
    <section className="controls">
      <div className="panel-head">
        <h2>Questions</h2>
        <span className={'badge' + (changed ? ' draft-changed' : '')}>{changed ? 'unpublished changes' : `version ${board.version}`}</span>
      </div>
      <form onSubmit={(event) => { event.preventDefault(); publish(); }}>
        <QuestionsEditor value={draft} onChange={setDraft} />
        <div className="button-row publish-row">
          <button className="primary" disabled={action.busy || !changed}>Publish</button>
          <button type="button" className="quiet" onClick={discard} disabled={action.busy || !changed}>Discard changes</button>
          <span className="hint inline">{changed ? 'Participants and the screen still see the published version.' : 'Edit the questions or effects, then publish them as a new version.'}</span>
        </div>
      </form>
      <div className="danger-zone">
        <button className="danger" onClick={clear} disabled={action.busy || board.answer_count === 0}>Clear answers to this version</button>
      </div>
      {action.note && <p role="status">{action.note}</p>}
    </section>
  );
}
