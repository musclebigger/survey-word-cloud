import { useCallback, useEffect } from 'react';
import { hostApi } from '../../lib/api';
import type { BoardSummary } from '../../lib/types';
import { absolute, urls } from '../../lib/urls';
import { QrCode } from './components/QrCode';
import { StatusBadge } from './components/StatusBadge';
import { Link, navigate } from './router';
import { useAction, useHostLive, useSession } from './session';

/** All boards of one event, each with its own effect, QR and screen. */
export function EventPage({ eventId }: { eventId: string }) {
  const load = useCallback(() => hostApi.event(eventId), [eventId]);
  const live = useHostLive(load, hostApi.eventUpdatesUrl(eventId));
  const event = live.data;
  const action = useAction();

  useEffect(() => { if (event) document.title = event.name + ' · Word Rise'; }, [event]);

  if (!event) return <p className="muted">{live.error ? live.error.message : 'Loading…'}</p>;

  return (
    <>
      <div className="page-head">
        <div>
          <Link to={urls.events()} className="back">← Events</Link>
          <h1>{event.name}</h1>
          <p className="muted">{event.boards.length} {event.boards.length === 1 ? 'board' : 'boards'} · each board has its own effect, QR code and screen</p>
        </div>
        <div className="button-row">
          <Link to={urls.newBoard(eventId)} className="button primary">New board</Link>
          <button className="danger" disabled={action.busy} onClick={() => {
            const answers = event.boards.reduce((sum, board) => sum + board.answer_count, 0);
            if (!confirm(`Delete “${event.name}” with its ${event.boards.length} boards and ${answers} answers? This cannot be undone.`)) return;
            action.run(async () => {
              await hostApi.deleteEvent(eventId);
              navigate(urls.events());
            });
          }}>Delete event</button>
        </div>
      </div>
      {action.note && <p className="error" role="alert">{action.note}</p>}
      {event.boards.length === 0 ? (
        <div className="empty-state">
          <p>No boards yet.</p>
          <p className="muted">A board binds an effect (how results are shown) to the questions it supports.</p>
          <Link to={urls.newBoard(eventId)} className="button outline">Create the first board</Link>
        </div>
      ) : (
        <div className="board-grid">
          {event.boards.map((board) => <BoardCard key={board.id} board={board} />)}
        </div>
      )}
    </>
  );
}

function BoardCard({ board }: { board: BoardSummary }) {
  const { effect } = useSession();
  return (
    <article className="board-card">
      <QrCode value={absolute(urls.join(board.id))} size={3} className="qr-thumb" />
      <div className="board-card-body">
        <div className="board-card-title">
          <h2>{board.title}</h2>
          <StatusBadge status={board.status} />
        </div>
        <p className="muted">{effect(board.effect_id)?.name ?? board.effect_id}</p>
        <p className="muted">
          {board.question_count} {board.question_count === 1 ? 'question' : 'questions'} · {board.answer_count} {board.answer_count === 1 ? 'answer' : 'answers'}
        </p>
        <div className="button-row">
          <Link to={urls.board(board.id)} className="button outline">Manage</Link>
          <a className="button quiet" href={urls.screen(board.id)} target="_blank" rel="noopener">Screen ↗</a>
        </div>
      </div>
    </article>
  );
}
