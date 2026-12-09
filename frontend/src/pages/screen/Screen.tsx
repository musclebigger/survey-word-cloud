import { useCallback, useRef, type ReactNode } from 'react';
import { Stage } from '../../components/Stage';
import { ApiError, hostApi, isUnauthorized } from '../../lib/api';
import type { BoardDetail, QuestionResults } from '../../lib/types';
import { useLive } from '../../lib/useLive';
import { lastSegment, urls } from '../../lib/urls';

const boardId = lastSegment();

interface ScreenData {
  board: BoardDetail;
  results: QuestionResults[];
}

const EMPTY = { submission_count: 0, items: [] };

/** Projector screen for one board: one stage per question, rendered with the board's effect. */
export function Screen() {
  const boardsRef = useRef<HTMLDivElement>(null);
  const load = useCallback(async (): Promise<ScreenData> => {
    const [board, results] = await Promise.all([hostApi.board(boardId), hostApi.results(boardId)]);
    return { board, results };
  }, []);
  const live = useLive(load, hostApi.boardUpdatesUrl(boardId));

  if (isUnauthorized(live.error)) {
    return (
      <Notice title="Sign in required">
        Sign in at the <a href={urls.board(boardId)}>host console</a> in this browser, then reload.
      </Notice>
    );
  }
  if (live.error instanceof ApiError && live.error.status === 404) {
    return <Notice title="Board not found">Check the screen link in the host console.</Notice>;
  }
  if (!live.data) return <Notice title="Connecting…" />;

  const { board, results } = live.data;
  const boardStatus = live.status === 'reconnecting' ? 'Connection interrupted. Reconnecting…'
    : board.status === 'draft' ? 'Not collecting yet'
    : board.status === 'closed' ? 'Collection closed' : '';
  const resultOf = (questionId: string) => results.find((result) => result.question_id === questionId) ?? EMPTY;

  return (
    <main className="screen">
      <button
        className="icon-button fullscreen" aria-label="Full screen" title="Full screen"
        onClick={() => boardsRef.current?.requestFullscreen().catch(() => {})}
      >⛶</button>
      <div className="boards" ref={boardsRef}>
        {board.questions.map((question) => (
          <Stage
            key={question.id}
            prompt={question.prompt}
            effectId={question.effect_id}
            snapshot={resultOf(question.id)}
            resetKey={question.id}
            status={boardStatus || (resultOf(question.id).submission_count === 0 ? 'Waiting for the first answer' : '')}
          />
        ))}
      </div>
    </main>
  );
}

function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="screen-notice">
      <h1>{title}</h1>
      {children && <p>{children}</p>}
    </div>
  );
}
