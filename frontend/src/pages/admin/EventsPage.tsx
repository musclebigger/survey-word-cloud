import { useEffect, useState, type SubmitEvent } from 'react';
import { hostApi } from '../../lib/api';
import type { EventSummary } from '../../lib/types';
import { urls } from '../../lib/urls';
import { Link, navigate } from './router';
import { useAction } from './session';

export function EventsPage() {
  const [events, setEvents] = useState<EventSummary[] | null>(null);
  const [name, setName] = useState('');
  const load = useAction();
  const create = useAction();

  useEffect(() => {
    document.title = 'Events · Word Rise';
    load.run(async () => setEvents(await hostApi.events()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    create.run(async () => {
      const created = await hostApi.createEvent(name);
      navigate(urls.event(created.id));
    });
  }

  return (
    <div className="page-grid">
      <section>
        <div className="page-head"><div><p className="eyebrow">Host console</p><h1>Events</h1></div></div>
        {load.note && <p className="error" role="alert">{load.note}</p>}
        {events?.length === 0 && <p className="muted">No events yet. Create one to start adding boards.</p>}
        <ul className="event-list">
          {events?.map((event) => (
            <li key={event.id}>
              <Link to={urls.event(event.id)} className="event-row">
                <strong>{event.name}</strong>
                <span className="muted">{event.board_count} {event.board_count === 1 ? 'board' : 'boards'}{event.created_at ? ' · ' + new Date(event.created_at * 1000).toLocaleDateString() : ''}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <form className="controls" onSubmit={submit}>
        <h2>New event</h2>
        <label htmlFor="event-name">Event name</label>
        <input id="event-name" maxLength={120} required value={name} onChange={(event) => setName(event.target.value)} />
        {create.note && <p className="error" role="alert">{create.note}</p>}
        <button className="primary block" disabled={create.busy}>Create event</button>
      </form>
    </div>
  );
}
