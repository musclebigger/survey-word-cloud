import { Brand } from '../../components/Brand';
import { urls } from '../../lib/urls';
import { BoardPage } from './BoardPage';
import { EventPage } from './EventPage';
import { EventsPage } from './EventsPage';
import { NewBoardPage } from './NewBoardPage';
import { Link, useRoute } from './router';
import { SessionGate } from './session';

export function Admin() {
  const route = useRoute();
  return (
    <>
      <header className="top">
        <Link to={urls.events()} className="brand-link"><Brand><span className="admin-tag">Host console</span></Brand></Link>
      </header>
      <SessionGate>
        <main className="admin-main">
          {route.page === 'events' && <EventsPage />}
          {route.page === 'event' && <EventPage key={route.eventId} eventId={route.eventId} />}
          {route.page === 'newBoard' && <NewBoardPage key={route.eventId} eventId={route.eventId} />}
          {route.page === 'board' && <BoardPage key={route.boardId} boardId={route.boardId} />}
          {route.page === 'notFound' && <p className="muted">Page not found. <Link to={urls.events()}>Back to events</Link></p>}
        </main>
      </SessionGate>
    </>
  );
}
