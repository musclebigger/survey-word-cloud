import { useRef } from 'react';
import { Brand } from '../../components/Brand';
import { Stage } from '../../components/Stage';
import { ApiError } from '../../lib/api';
import { useBoards } from '../../lib/useBoards';

const params = new URLSearchParams(location.search);

export function Projector() {
  const eventId = params.get('event');
  const effect = params.get('effect');
  const showHeader = params.get('host') === '1';
  const boardsRef = useRef<HTMLDivElement>(null);
  const live = useBoards(eventId);

  if (!eventId) {
    return (
      <div className="projector-notice">
        <h1>No event selected</h1>
        <p>Open this screen from the <a href="/admin">host console</a> with “Open projector screen”.</p>
      </div>
    );
  }

  const authError = live.error instanceof ApiError && live.error.status === 401;
  const notFound = live.error instanceof ApiError && live.error.status === 404;
  if (authError || notFound) {
    return (
      <div className="projector-notice">
        <h1>{authError ? 'Sign in required' : 'Event not found'}</h1>
        <p>{authError
          ? <>Sign in at the <a href={'/admin?event=' + encodeURIComponent(eventId)}>host console</a> in this browser, then reload.</>
          : 'Check the event link in the host console.'}</p>
      </div>
    );
  }

  const boards = (live.boards ?? []).filter((board) => board.question);
  const connection = live.status === 'reconnecting' ? 'Connection interrupted. Reconnecting…' : live.error ? 'Could not load results. Retrying…' : '';

  return (
    <>
      {showHeader && (
        <header className="top">
          <Brand />
          <div className="top-actions">
            <button
              className="icon-button" aria-label="Full screen" title="Full screen"
              onClick={() => boardsRef.current?.requestFullscreen().catch(() => {})}
            >⛶</button>
          </div>
        </header>
      )}
      <main className="projector">
        {live.boards === null ? (
          <div className="projector-notice"><p>Connecting…</p></div>
        ) : boards.length === 0 ? (
          <div className="projector-notice"><h1>Waiting for questions</h1><p>Publish questions in the host console.</p></div>
        ) : (
          <div className="boards" ref={boardsRef}>
            {boards.map((board) => (
              <Stage
                key={board.question!.id}
                prompt={board.question!.prompt}
                snapshot={board}
                effect={effect}
                resetKey={board.question!.id}
                status={connection || (board.question!.is_open ? '' : 'Collection closed')}
              />
            ))}
          </div>
        )}
      </main>
    </>
  );
}
