'use strict';
const heading = document.querySelector('#guest-question');
const note = document.querySelector('#guest-note');
const list = document.querySelector('#guest-questions');
const base = '/api/events/' + encodeURIComponent(location.pathname.split('/').at(-1));
const views = new Map();

function makeView(question, index) {
  const section = document.createElement('section');
  section.innerHTML = '<h2></h2><p role="status"></p><form><label>Enter a reason in a few words<input maxlength="40" required placeholder="Type in English"></label><button class="primary">Submit</button></form>';
  const title = section.querySelector('h2');
  title.textContent = question.prompt;
  const status = section.querySelector('p');
  const form = section.querySelector('form');
  form.setAttribute('aria-label', question.prompt);
  const input = form.querySelector('input');
  input.placeholder = index === 0 ? 'e.g. Specialized expertise' : 'e.g. Data ownership';
  const view = { section, status, form, sent: false };
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const keyword = input.value.trim();
    if (!keyword) return;
    const button = event.submitter;
    button.disabled = true;
    try {
      const response = await fetch(base + '/submissions', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question_id: question.id, keywords: [keyword] }),
      });
      const failure = !response.ok && await response.json().catch(() => null);
      if (response.ok || failure?.error === 'already_submitted') {
        view.sent = true;
        form.hidden = true;
        status.textContent = '✓ Submitted';
      } else {
        status.textContent = failure?.error === 'question_closed' ? 'Collection has closed.' : 'Could not submit. Try again.';
      }
    } catch {
      status.textContent = 'Connection interrupted. Try again.';
    } finally { button.disabled = false; }
  });
  return view;
}

async function refresh() {
  const response = await fetch(base + '/questions', { cache: 'no-store' });
  if (!response.ok) throw new Error('Check the invite link and try again.');
  const questions = await response.json();
  heading.textContent = questions.length ? 'Share your thoughts' : 'Waiting for questions';
  const active = new Set(questions.map(({ id }) => id));
  for (const [id, view] of views) {
    if (!active.has(id)) { view.section.remove(); views.delete(id); }
  }
  questions.forEach((question, index) => {
    if (!views.has(question.id)) {
      const view = makeView(question, index);
      views.set(question.id, view);
      list.append(view.section);
    }
    const view = views.get(question.id);
    // The server is the source of truth, so answers cleared by the host reopen the form.
    view.sent = question.submitted;
    view.form.hidden = view.sent || !question.is_open;
    if (view.sent) view.status.textContent = '✓ Submitted';
    else if (!question.is_open) view.status.textContent = 'Collection has closed.';
    else if (view.status.textContent === '✓ Submitted') view.status.textContent = '';
  });
}
async function join() {
  try {
    const response = await fetch(base + '/join', { method: 'POST' });
    if (!response.ok) throw new Error('Check the invite link and try again.');
    await refresh();
    setInterval(() => refresh().catch(() => {}), 3000);
  } catch (error) {
    heading.textContent = 'Could not join';
    note.textContent = error.message;
  }
}
join();
