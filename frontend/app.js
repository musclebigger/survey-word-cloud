'use strict';

// Projector screen. Without ?event= it runs the local demo fed by demo.html;
// with ?event=<id> it shows the live boards of that event (host must be signed in at admin.html).
const byId = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const liveEvent = params.get('event');
const demoCounts = [new Map(), new Map()];
const demoResponses = [0, 0];

function receiveDemo(word, index = 0) {
  const key = word.trim().toLowerCase();
  if (!key) return;
  const stage = stages[index];
  const counts = demoCounts[index];
  demoResponses[index] += 1;
  counts.set(key, (counts.get(key) || 0) + 1);
  const keywords = Array.from(counts, ([word, count]) => ({ word, count }));
  const previous = new Map(stage.ranking().map((entry, index) => [entry.word, index]));
  keywords.sort((a, b) => b.count - a.count || (previous.get(a.word) ?? Infinity) - (previous.get(b.word) ?? Infinity));
  stage.render({ submission_count: demoResponses[index], keywords });
}

byId('host-header').hidden = params.get('host') !== '1';
byId('fullscreen').addEventListener('click', async () => {
  try { await byId('boards').requestFullscreen(); }
  catch { stages[0].status('Full screen is unavailable in this browser'); }
});

function watchLive(eventId) {
  const base = '/api/host/events/' + encodeURIComponent(eventId);
  let questions = [];
  let pending = false;
  let dirty = false;

  function showStatus(text) { stages.forEach((stage) => stage.status(text)); }

  function display(results) {
    stages.forEach((stage, index) => {
      const result = results[index];
      if (questions[index]?.id !== result?.question?.id) stage.clear();
      stage.prompt(result?.question?.prompt ?? 'Waiting for a question');
      if (result) stage.render(result);
      if (result?.question && !result.question.is_open) stage.status('Collection closed');
    });
    questions = results.map((result) => result.question);
  }

  async function refresh() {
    dirty = true;
    if (pending) return;
    pending = true;
    try {
      while (dirty) {
        dirty = false;
        const response = await fetch(base + '/boards', { cache: 'no-store' });
        if (response.status === 401) { showStatus('Sign in at /admin.html in this browser, then reload.'); return; }
        if (response.status === 404) { showStatus('Event not found.'); return; }
        if (!response.ok) throw new Error();
        display(await response.json());
      }
    } catch {
      showStatus('Could not load results. Retrying…');
    } finally {
      pending = false;
    }
  }

  stages.forEach((stage) => { stage.clear(); stage.prompt('Connecting…'); });
  const source = new EventSource(base + '/updates');
  source.addEventListener('ready', refresh);
  source.addEventListener('changed', refresh);
  source.onerror = () => { showStatus('Connection interrupted. Reconnecting…'); refresh(); };
}

stages.forEach((stage) => stage.clear());
if (liveEvent) {
  watchLive(liveEvent);
} else if (location.protocol !== 'file:') {
  new BroadcastChannel('word-rise-demo').addEventListener('message', ({ data }) => {
    if (typeof data?.word === 'string' && data.word.trim().length <= 40 && [0, 1].includes(data.index)) receiveDemo(data.word, data.index);
  });
}
