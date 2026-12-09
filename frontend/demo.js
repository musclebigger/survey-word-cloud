'use strict';

const channel = location.protocol !== 'file:' ? new BroadcastChannel('word-rise-demo') : null;

for (const form of document.querySelectorAll('form[data-question]')) {
  const field = form.elements.namedItem('word');
  const note = form.parentElement.querySelector('[role="status"]');
  const index = Number(form.dataset.question);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const word = field.value.trim();
    if (!word) return;
    if (!channel) {
      note.textContent = 'Open the link in your browser to submit.';
      return;
    }
    channel.postMessage({ word, index });
    note.textContent = 'Submitted.';
    field.value = '';
    field.focus();
  });
}
