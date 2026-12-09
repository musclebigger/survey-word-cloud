import { useEffect, useMemo, useRef, useState, type CSSProperties, type SubmitEvent } from 'react';
import qrcode from 'qrcode-generator';
import { effects, getEffect } from '../../effects/registry';
import { ApiError, hostApi } from '../../lib/api';
import type { Board } from '../../lib/types';
import { useBoards } from '../../lib/useBoards';
import { recentEvents, saveEffect, savedEffect } from './recent';

interface DashboardProps {
  eventId: string;
  initialBoards: Board[];
  onAuthLost: () => void;
}

const STATUS_TEXT = { connecting: 'Connecting', live: 'Live', reconnecting: 'Reconnecting' } as const;

export function Dashboard({ eventId, initialBoards, onAuthLost }: DashboardProps) {
  const live = useBoards(eventId, initialBoards);
  const boards = live.boards ?? initialBoards;
  const name = recentEvents().find((entry) => entry.id === eventId)?.name ?? 'Event';
  const [effect, setEffect] = useState(() => getEffect(savedEffect()).id);

  useEffect(() => { document.title = name + ' · Host console'; }, [name]);
  useEffect(() => {
    if (live.error instanceof ApiError && live.error.status === 401) onAuthLost();
  }, [live.error, onAuthLost]);

  const projectorUrl = '/?event=' + encodeURIComponent(eventId) + '&effect=' + encodeURIComponent(effect);

  return (
    <main className="admin-main">
      <div className="admin-head">
        <div>
          <p className="eyebrow">Event</p>
          <h1>{name}</h1>
          <p className="event-id">
            <code>{eventId}</code>{' '}
            <span className={'mode' + (live.status === 'live' ? '' : ' offline')}><i />{STATUS_TEXT[live.status]}</span>
          </p>
        </div>
        <div className="admin-actions">
          <div className="effect-picker">
            <label htmlFor="effect">Effect</label>
            <select id="effect" value={effect} onChange={(event) => { setEffect(event.target.value); saveEffect(event.target.value); }}>
              {effects.map((item) => <option key={item.id} value={item.id} title={item.description}>{item.name}</option>)}
            </select>
          </div>
          <a className="button outline" href={projectorUrl} target="_blank" rel="noopener">Open projector screen</a>
          <button className="outline" onClick={() => exportCsv(eventId, boards)}>Export CSV</button>
        </div>
      </div>

      <div className="admin-grid">
        <aside className="admin-side">
          <InvitePanel eventId={eventId} />
          <QuestionsPanel eventId={eventId} boards={boards} refresh={live.refresh} onAuthLost={onAuthLost} />
        </aside>
        <Stats boards={boards} />
      </div>
    </main>
  );
}

function InvitePanel({ eventId }: { eventId: string }) {
  const url = location.origin + '/join/' + encodeURIComponent(eventId);
  const [note, setNote] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const qr = useMemo(() => {
    const code = qrcode(0, 'M');
    code.addData(url);
    code.make();
    return code;
  }, [url]);
  const localOnly = /^(127\.|localhost$)/.test(location.hostname);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setNote('Link copied.');
    } catch {
      input.current?.select();
      setNote('Press Ctrl+C to copy the selected link.');
    }
  }

  function download() {
    const link = document.createElement('a');
    link.href = qr.createDataURL(16, 32);
    link.download = 'word-rise-qr-' + eventId.slice(0, 8) + '.gif';
    link.click();
  }

  return (
    <section className="controls">
      <h2>Invite participants</h2>
      <img id="join-qr" src={qr.createDataURL(6, 16)} alt="QR code for the participant page" />
      <label htmlFor="join-url">Participant link</label>
      <input id="join-url" ref={input} readOnly value={url} />
      <div className="button-row">
        <button className="outline" onClick={copy}>Copy link</button>
        <button className="outline" onClick={download}>Download QR</button>
      </div>
      <a id="open-guest" href={url} target="_blank" rel="noopener">Open participant page ↗</a>
      {localOnly && <p>This link uses {location.hostname}, which phones cannot reach. Open this console through your LAN IP or public domain to get a scannable QR.</p>}
      {note && <p role="status">{note}</p>}
    </section>
  );
}

interface QuestionsPanelProps {
  eventId: string;
  boards: Board[];
  refresh: () => Promise<void>;
  onAuthLost: () => void;
}

function QuestionsPanel({ eventId, boards, refresh, onAuthLost }: QuestionsPanelProps) {
  const questions = boards.map((board) => board.question);
  const livePrompts = questions.map((question) => question?.prompt ?? '');
  // Always edit two slots: the backend publishes question sets of exactly two.
  const [drafts, setDrafts] = useState(() => [livePrompts[0] ?? '', livePrompts[1] ?? '']);
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const questionKey = questions.map((question) => question?.id).join();

  // Follow newly published questions unless the host is in the middle of editing.
  useEffect(() => {
    if (!editing) setDrafts([livePrompts[0] ?? '', livePrompts[1] ?? '']);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [questionKey]);

  const anyOpen = questions.some((question) => question?.is_open);
  const responses = boards.reduce((sum, board) => sum + board.submission_count, 0);

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setNote('');
    try {
      setNote(await action());
      await refresh();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onAuthLost();
      else setNote((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function publish(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const prompts = drafts.map((draft) => draft.trim());
    if (prompts.some((prompt) => !prompt)) { setNote('Both questions are required.'); return; }
    if (anyOpen && prompts.every((prompt, index) => prompt === livePrompts[index])) { setNote('No changes to publish.'); return; }
    if (responses > 0 && !confirm('Publishing starts a new round. The board resets to 0 and participants can answer again. Previous answers stay saved but are no longer shown here. Continue?')) return;
    run(async () => {
      await hostApi.publish(eventId, prompts);
      setEditing(false);
      return 'Published.';
    });
  }

  function stop() {
    if (!confirm('Stop collecting answers for both questions? Results stay visible.')) return;
    run(async () => { await hostApi.close(eventId); return 'Collection stopped.'; });
  }

  function clearVotes() {
    const detail = responses ? ` (${responses} on the current board, plus any from earlier rounds)` : '';
    if (!confirm(`Delete ALL votes in this event${detail}? This cannot be undone. Export CSV first if you need the results.`)) return;
    run(async () => {
      const { removed } = await hostApi.clearVotes(eventId);
      return `Cleared ${removed} ${removed === 1 ? 'answer' : 'answers'}.`;
    });
  }

  return (
    <form className="controls" onSubmit={publish}>
      <h2>Questions</h2>
      {drafts.map((draft, index) => {
        const question = questions[index];
        return (
          <div key={index}>
            <label htmlFor={'q' + index}>
              Question {index + 1}{' '}
              <span className={'badge' + (question?.is_open ? ' open' : '')}>
                {!question ? 'not published' : question.is_open ? 'collecting' : 'closed'}
              </span>
            </label>
            <input id={'q' + index} maxLength={300} required value={draft}
              onChange={(event) => { setEditing(true); setDrafts(drafts.map((old, i) => (i === index ? event.target.value : old))); }} />
          </div>
        );
      })}
      <p className="hint">Publishing starts a fresh round: the board and counts reset. Earlier answers stay in the database.</p>
      <div className="button-row">
        <button className="primary" disabled={busy}>
          {!questions.length ? 'Publish' : anyOpen ? 'Publish changes' : 'Publish new round'}
        </button>
        <button className="outline" type="button" onClick={stop} disabled={busy || !anyOpen}>Stop collection</button>
      </div>
      <div className="danger-zone">
        <button className="danger" type="button" onClick={clearVotes} disabled={busy}>Clear all votes</button>
        <p className="hint">Deletes every answer in this event. Questions stay as they are, and participants can answer again.</p>
      </div>
      {note && <p role="status">{note}</p>}
    </form>
  );
}

function Stats({ boards }: { boards: Board[] }) {
  const total = boards.reduce((sum, board) => sum + board.submission_count, 0);
  const distinct = boards.reduce((sum, board) => sum + board.keywords.length, 0);
  const tiles: Array<[string, number]> = [
    ['Answers (all questions)', total],
    ...boards.map((board, index): [string, number] => ['Question ' + (index + 1), board.submission_count]),
    ['Distinct words', distinct],
  ];
  return (
    <section className="admin-stats">
      <div className="tiles">
        {tiles.map(([label, value]) => <div className="tile" key={label}><p>{label}</p><strong>{value}</strong></div>)}
      </div>
      <div className="stat-cards">
        {boards.length === 0 && <article className="stat-card"><p className="none">No questions published yet.</p></article>}
        {boards.map((board, index) => {
          const top = board.keywords[0]?.count ?? 1;
          return (
            <article className="stat-card" key={board.question?.id ?? index}>
              <header>
                <h2>Q{index + 1}. {board.question?.prompt}</h2>
                <span className="meta">{board.submission_count} {board.submission_count === 1 ? 'response' : 'responses'}</span>
              </header>
              {board.keywords.length === 0 ? <p className="none">Waiting for the first word.</p> : (
                <ol className="bars">
                  {board.keywords.map((keyword, rank) => (
                    <li key={keyword.word}>
                      <span className="rank">{rank + 1}</span>
                      <span className="bar" style={{ '--w': (keyword.count / top) * 100 + '%' } as CSSProperties}>
                        <span title={keyword.word}>{keyword.word}</span>
                      </span>
                      <span className="num"><strong>{keyword.count}</strong><small>{Math.round(keyword.share * 100)}%</small></span>
                    </li>
                  ))}
                </ol>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

function exportCsv(eventId: string, boards: Board[]) {
  const quote = (value: unknown) => '"' + String(value).replaceAll('"', '""') + '"';
  const rows: unknown[][] = [['question_no', 'question', 'status', 'rank', 'word', 'count', 'share', 'question_responses']];
  boards.forEach((board, index) => {
    const prompt = board.question?.prompt ?? '';
    const status = board.question?.is_open ? 'collecting' : 'closed';
    board.keywords.forEach((keyword, rank) => {
      rows.push([index + 1, prompt, status, rank + 1, keyword.word, keyword.count, keyword.share.toFixed(4), board.submission_count]);
    });
    if (!board.keywords.length) rows.push([index + 1, prompt, status, '', '', 0, '', board.submission_count]);
  });
  const csv = '﻿' + rows.map((row) => row.map(quote).join(',')).join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  link.download = 'word-rise-' + eventId.slice(0, 8) + '-' + new Date().toISOString().slice(0, 16).replace(':', '') + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
