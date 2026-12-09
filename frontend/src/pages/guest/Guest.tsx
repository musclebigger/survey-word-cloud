import { useCallback, useEffect, useState } from 'react';
import { Brand } from '../../components/Brand';
import { guestApi } from '../../lib/api';
import type { GuestBoard } from '../../lib/types';
import { lastSegment } from '../../lib/urls';
import { QuestionCard } from './QuestionCard';

const boardId = lastSegment();
const POLL_MS = 3000;

export function Guest() {
  const [board, setBoard] = useState<GuestBoard | null>(null);
  const [fatal, setFatal] = useState('');

  const refresh = useCallback(async () => {
    setBoard(await guestApi.board(boardId));
  }, []);

  useEffect(() => {
    let timer: number | undefined;
    guestApi.join(boardId)
      .then((joined) => {
        setBoard(joined);
        timer = window.setInterval(() => { refresh().catch(() => {}); }, POLL_MS);
      })
      .catch(() => setFatal('Check the invite link and try again.'));
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => { if (board) document.title = board.title + ' · Word Rise'; }, [board]);

  return (
    <div className="guest-wrap">
      <Brand />
      <h1>{fatal ? 'Could not join' : board?.title ?? 'Joining…'}</h1>
      {fatal && <p className="guest-note" role="status">{fatal}</p>}
      {board?.status === 'draft' && <p className="guest-note" role="status">This board has not started yet. It will open here automatically.</p>}
      {board && board.status !== 'draft' && (
        <div className="guest-questions">
          {board.questions.map((question) => (
            <QuestionCard key={question.id} boardId={board.id} open={board.status === 'open'} question={question} onAnswered={refresh} />
          ))}
        </div>
      )}
    </div>
  );
}
