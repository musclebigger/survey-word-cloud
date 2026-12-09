'use strict';

const $ = (id) => document.getElementById(id);
const RECENT_KEY = 'word-rise-recent-events';
const PROBE_EVENT = '00000000-0000-0000-0000-000000000000';
let session = null;
let afterLogin = null;

async function api(path, body, method = body === undefined ? 'GET' : 'POST') {
  const options = { method };
  if (body !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(body);
  }
  const response = await fetch(path, options);
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    const error = new Error(describe(response.status, data?.error));
    error.status = response.status;
    throw error;
  }
  return response.status === 204 ? null : response.json();
}

function describe(status, code) {
  if (status === 502) return 'Backend is not reachable. Start the Rust backend and try again.';
  if (status === 401) return code === 'invalid_credentials' ? 'Wrong password.' : 'Sign in again to continue.';
  if (code === 'event_not_found' || status === 404) return 'This event could not be found.';
  if (code === 'invalid_text') return 'Each question needs 1–300 characters.';
  if (code === 'database_busy') return 'The server is busy. Try again in a moment.';
  return (code || 'request_failed').replaceAll('_', ' ') + ' (' + status + ')';
}

function show(view) {
  for (const id of ['login-view', 'event-view', 'dashboard-view']) $(id).hidden = id !== view;
  $('switch-event').hidden = view !== 'dashboard-view';
  $('mode').hidden = view !== 'dashboard-view';
}

function setMode(text, live) {
  $('mode').lastElementChild.textContent = text;
  $('mode').classList.toggle('offline', !live);
}

function handleAuth(error, retry) {
  if (error.status !== 401) return false;
  afterLogin = retry;
  closeSession();
  show('login-view');
  $('login-error').textContent = error.message;
  $('password').focus();
  return true;
}

// ---------- Recent events (no list endpoint on the backend, so keep them locally) ----------
function recentEvents() {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY)) || []; } catch { return []; }
}
function remember(id, name) {
  const list = recentEvents().filter((entry) => entry.id !== id);
  const previous = recentEvents().find((entry) => entry.id === id);
  list.unshift({ id, name: name || previous?.name || 'Untitled event', at: Date.now() });
  localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 12)));
}
function renderRecent() {
  const list = recentEvents();
  $('recent-wrap').hidden = !list.length;
  $('recent').replaceChildren(...list.map(({ id, name, at }) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    const title = document.createElement('span');
    title.textContent = name;
    const meta = document.createElement('small');
    meta.textContent = id + ' · ' + new Date(at).toLocaleString();
    button.append(title, meta);
    button.addEventListener('click', () => openEvent(id));
    item.append(button);
    return item;
  }));
}

// ---------- Entry ----------
async function start() {
  const id = new URLSearchParams(location.search).get('event');
  if (id) { openEvent(id); return; }
  try {
    await api('/api/host/events/' + PROBE_EVENT + '/boards');
  } catch (error) {
    if (handleAuth(error, start)) return;
  }
  showEventPicker();
}

function showEventPicker() {
  closeSession();
  history.replaceState(null, '', location.pathname);
  document.title = 'Host console · Word Rise';
  renderRecent();
  show('event-view');
}

$('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  $('login-error').textContent = '';
  try {
    await api('/api/host/login', { password: $('password').value });
    $('password').value = '';
    const next = afterLogin || start;
    afterLogin = null;
    next();
  } catch (error) {
    $('login-error').textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

$('create-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.submitter;
  const name = $('new-name').value.trim();
  const prompts = [$('new-q1').value.trim(), $('new-q2').value.trim()];
  $('create-error').textContent = '';
  if (!name || prompts.some((prompt) => !prompt)) { $('create-error').textContent = 'Fill in the name and both questions.'; return; }
  button.disabled = true;
  try {
    const created = await api('/api/host/events', { name });
    remember(created.id, name);
    await api('/api/host/events/' + created.id + '/question-set', { prompts });
    $('new-name').value = '';
    openEvent(created.id);
  } catch (error) {
    if (!handleAuth(error, () => show('event-view'))) $('create-error').textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

$('open-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const id = $('open-id').value.trim();
  if (id) openEvent(id, $('open-error'));
});

$('switch-event').addEventListener('click', showEventPicker);

// ---------- Dashboard ----------
async function openEvent(id, errorTarget) {
  if (errorTarget) errorTarget.textContent = '';
  let boards;
  try {
    boards = await api('/api/host/events/' + encodeURIComponent(id) + '/boards');
  } catch (error) {
    if (handleAuth(error, () => openEvent(id))) return;
    if (errorTarget) { errorTarget.textContent = error.message; return; }
    showEventPicker();
    $('open-id').value = id;
    $('open-error').textContent = error.message;
    return;
  }
  closeSession();
  remember(id);
  history.replaceState(null, '', '?event=' + encodeURIComponent(id));
  const name = recentEvents().find((entry) => entry.id === id)?.name || 'Event';
  $('event-name').textContent = name;
  document.title = name + ' · Host console';
  $('event-id').textContent = id;
  setupInvite(id);
  $('open-projector').href = './?event=' + encodeURIComponent(id);
  $('questions-note').textContent = '';
  show('dashboard-view');
  session = { id, base: '/api/host/events/' + encodeURIComponent(id), boards: [], pending: false, dirty: false, editing: false };
  render(boards, true);
  connect(session);
}

function closeSession() {
  session?.source?.close();
  session = null;
}

function connect(current) {
  const source = new EventSource(current.base + '/updates');
  current.source = source;
  setMode('Connecting', false);
  source.addEventListener('ready', () => { setMode('Live', true); refresh(current); });
  source.addEventListener('changed', () => refresh(current));
  source.onerror = () => {
    if (session !== current) return;
    setMode('Reconnecting', false);
    // EventSource retries on its own; if the host cookie expired, the retries keep failing with 401.
    api(current.base + '/boards').catch((error) => handleAuth(error, () => openEvent(current.id)));
  };
}

async function refresh(current) {
  current.dirty = true;
  if (current.pending) return;
  current.pending = true;
  try {
    while (session === current && current.dirty) {
      current.dirty = false;
      const boards = await api(current.base + '/boards');
      if (session === current) render(boards, false);
    }
  } catch (error) {
    if (session === current && !handleAuth(error, () => openEvent(current.id))) $('questions-note').textContent = error.message;
  } finally {
    current.pending = false;
  }
}

function render(boards, fillForm) {
  const previous = session.boards.map((board) => board.question?.id).join();
  session.boards = boards;
  const questions = boards.map((board) => board.question).filter(Boolean);
  const changed = previous !== questions.map((question) => question.id).join();
  if (fillForm || (changed && !session.editing)) {
    $('q1').value = questions[0]?.prompt ?? '';
    $('q2').value = questions[1]?.prompt ?? '';
  }
  ['q1-state', 'q2-state'].forEach((id, index) => {
    const question = questions[index];
    $(id).textContent = !question ? 'not published' : question.is_open ? 'collecting' : 'closed';
    $(id).classList.toggle('open', !!question?.is_open);
  });
  const anyOpen = questions.some((question) => question.is_open);
  $('stop').disabled = !anyOpen;
  $('publish').textContent = !questions.length ? 'Publish' : anyOpen ? 'Publish changes' : 'Publish new round';

  const total = boards.reduce((sum, board) => sum + board.submission_count, 0);
  const unique = boards.reduce((sum, board) => sum + board.keywords.length, 0);
  const tiles = [
    ['Answers (all questions)', total],
    ...boards.map((board, index) => ['Question ' + (index + 1), board.submission_count]),
    ['Distinct words', unique],
  ];
  $('tiles').replaceChildren(...tiles.map(([label, value]) => {
    const tile = document.createElement('div');
    tile.className = 'tile';
    tile.innerHTML = '<p></p><strong></strong>';
    tile.querySelector('p').textContent = label;
    tile.querySelector('strong').textContent = value;
    return tile;
  }));

  $('stat-cards').replaceChildren(...(boards.length ? boards : [{ question: null, submission_count: 0, keywords: [] }]).map((board, index) => {
    const card = document.createElement('article');
    card.className = 'stat-card';
    const head = document.createElement('header');
    const title = document.createElement('h2');
    title.textContent = board.question ? 'Q' + (index + 1) + '. ' + board.question.prompt : 'No questions published yet';
    const meta = document.createElement('span');
    meta.className = 'meta';
    meta.textContent = board.submission_count + (board.submission_count === 1 ? ' response' : ' responses');
    head.append(title, meta);
    card.append(head);
    if (!board.keywords.length) {
      const none = document.createElement('p');
      none.className = 'none';
      none.textContent = 'Waiting for the first word.';
      card.append(none);
      return card;
    }
    const top = board.keywords[0].count;
    const list = document.createElement('ol');
    list.className = 'bars';
    board.keywords.forEach((keyword, rank) => {
      const row = document.createElement('li');
      row.innerHTML = '<span class="rank"></span><span class="bar"><span></span></span><span class="num"><strong></strong><small></small></span>';
      row.querySelector('.rank').textContent = rank + 1;
      row.querySelector('.bar').style.setProperty('--w', (keyword.count / top * 100) + '%');
      row.querySelector('.bar span').textContent = keyword.word;
      row.querySelector('.bar span').title = keyword.word;
      row.querySelector('.num strong').textContent = keyword.count;
      row.querySelector('.num small').textContent = Math.round(keyword.share * 100) + '%';
      list.append(row);
    });
    card.append(list);
    return card;
  }));
}

// ---------- Questions ----------
for (const id of ['q1', 'q2']) {
  $(id).addEventListener('input', () => { if (session) session.editing = true; });
}

$('questions-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const current = session;
  const prompts = [$('q1').value.trim(), $('q2').value.trim()];
  if (prompts.some((prompt) => !prompt)) { $('questions-note').textContent = 'Both questions are required.'; return; }
  const live = current.boards.map((board) => board.question?.prompt ?? '');
  const anyOpen = current.boards.some((board) => board.question?.is_open);
  const responses = current.boards.reduce((sum, board) => sum + board.submission_count, 0);
  if (anyOpen && prompts[0] === live[0] && prompts[1] === live[1]) {
    $('questions-note').textContent = 'No changes to publish.';
    return;
  }
  if (responses > 0 && !confirm('Publishing starts a new round. The board resets to 0 and participants can answer again. Previous answers stay saved but are no longer shown here. Continue?')) return;
  const button = event.submitter;
  button.disabled = true;
  $('questions-note').textContent = '';
  try {
    await api(current.base + '/question-set', { prompts });
    current.editing = false;
    $('questions-note').textContent = 'Published.';
    await refresh(current);
  } catch (error) {
    if (!handleAuth(error, () => openEvent(current.id))) $('questions-note').textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

$('stop').addEventListener('click', async () => {
  const current = session;
  if (!confirm('Stop collecting answers for both questions? Results stay visible.')) return;
  $('stop').disabled = true;
  try {
    await api(current.base + '/question-set/close', undefined, 'POST');
    $('questions-note').textContent = 'Collection stopped.';
  } catch (error) {
    $('stop').disabled = false;
    if (!handleAuth(error, () => openEvent(current.id))) $('questions-note').textContent = error.message;
  }
});

$('clear-votes').addEventListener('click', async () => {
  const current = session;
  const total = current.boards.reduce((sum, board) => sum + board.submission_count, 0);
  if (!confirm('Delete ALL votes in this event' + (total ? ' (' + total + ' on the current board, plus any from earlier rounds)' : '') + '? This cannot be undone. Export CSV first if you need the results.')) return;
  const button = $('clear-votes');
  button.disabled = true;
  try {
    const result = await api(current.base + '/submissions/clear', undefined, 'POST');
    $('questions-note').textContent = 'Cleared ' + result.removed + (result.removed === 1 ? ' answer.' : ' answers.');
  } catch (error) {
    if (!handleAuth(error, () => openEvent(current.id))) $('questions-note').textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

// ---------- Invite / QR ----------
function setupInvite(id) {
  const url = location.origin + '/join/' + encodeURIComponent(id);
  $('join-url').value = url;
  $('open-guest').href = url;
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  $('join-qr').src = qr.createDataURL(6, 16);
  $('join-qr').dataset.url = url;
  $('invite-note').textContent = /^(127\.|localhost$)/.test(location.hostname)
    ? 'This link uses ' + location.hostname + ', which phones cannot reach. Open this console through your LAN IP or public domain to get a scannable QR.'
    : '';
}

$('copy-link').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('join-url').value);
    $('invite-note').textContent = 'Link copied.';
  } catch {
    $('join-url').select();
    $('invite-note').textContent = 'Press Ctrl+C to copy the selected link.';
  }
});

$('download-qr').addEventListener('click', () => {
  const qr = qrcode(0, 'M');
  qr.addData($('join-url').value);
  qr.make();
  const link = document.createElement('a');
  link.href = qr.createDataURL(16, 32);
  link.download = 'word-rise-qr-' + session.id.slice(0, 8) + '.gif';
  link.click();
});

// ---------- Export ----------
$('export-csv').addEventListener('click', () => {
  const quote = (value) => '"' + String(value).replaceAll('"', '""') + '"';
  const rows = [['question_no', 'question', 'status', 'rank', 'word', 'count', 'share', 'question_responses']];
  session.boards.forEach((board, index) => {
    const status = board.question?.is_open ? 'collecting' : 'closed';
    board.keywords.forEach((keyword, rank) => {
      rows.push([index + 1, board.question?.prompt ?? '', status, rank + 1, keyword.word, keyword.count, keyword.share.toFixed(4), board.submission_count]);
    });
    if (!board.keywords.length) rows.push([index + 1, board.question?.prompt ?? '', status, '', '', 0, '', board.submission_count]);
  });
  const csv = '﻿' + rows.map((row) => row.map(quote).join(',')).join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  link.download = 'word-rise-' + session.id.slice(0, 8) + '-' + new Date().toISOString().slice(0, 16).replace(':', '') + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

start();
