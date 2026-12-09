'use strict';

function createStage(root) {
  const find = (name) => root.querySelector('[data-stage="' + name + '"]');
  const blocks = find('blocks');
  const texture = document.createElement('div');
  texture.className = 'perspective-type';
  texture.setAttribute('aria-hidden', 'true');
  blocks.before(texture);
  let previousTexture = '';
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const wordBlocks = new Map();
  let ranking = [];
  const slots = [
[50, 43, 83, 1],
[29, 23, 55, .78],
[73, 14, 47, .68],
[73, 66, 45, .59],
[26, 69, 44, .52],
[51, 86, 43, .46],
  ];

  function renderStage(snapshot) {
    const total = snapshot.submission_count;
    find('totals').textContent = total + (total === 1 ? ' response' : ' responses');
    const responses = find('responses');
    responses.hidden = !snapshot.keywords.length;
    responses.querySelector('ul').replaceChildren(...snapshot.keywords.map(({ word, count }) => {
      const row = document.createElement('li');
      const label = document.createElement('span');
      const number = document.createElement('strong');
      label.textContent = word;
      number.textContent = count;
      row.append(label, number);
      return row;
    }));
    const phrase = snapshot.keywords.slice(0, 4).map(({ word }) => word).join('   ');
    if (phrase !== previousTexture) {
      previousTexture = phrase;
      texture.replaceChildren(...(phrase ? Array.from({ length: 17 }, () => {
        const row = document.createElement('div');
        row.textContent = (phrase + '   ').repeat(8);
        return row;
      }) : []));
    }
    find('empty').hidden = snapshot.keywords.length > 0;
    find('stage-status').textContent = '';
    const previousRanks = new Map(ranking.map((entry, index) => [entry.word, index]));
    ranking = snapshot.keywords.slice(0, 6);
    const active = new Set(ranking.map((entry) => entry.word));
    for (const [word, view] of wordBlocks) {
      if (active.has(word)) continue;
      view.element.remove();
      wordBlocks.delete(word);
    }
    const additions = [];
    ranking.forEach((entry, index) => {
      let view = wordBlocks.get(entry.word);
      if (!view) {
        const element = document.createElement('div');
        element.className = 'word-block';
        element.dataset.word = entry.word;
        element.setAttribute('role', 'listitem');
        const label = document.createElement('span');
        label.className = 'word-label';
        label.textContent = entry.word;
        label.title = entry.word;
        const ink = document.createElement('span');
        ink.className = 'word-ink';
        const votes = document.createElement('span');
        votes.className = 'word-votes';
        ink.append(label, votes);
        element.append(ink);
        blocks.append(element);
        view = { element, ink, votes };
        wordBlocks.set(entry.word, view);
        additions.push(view);
      }
      view.votes.textContent = entry.count;
      view.element.dataset.rank = index + 1;
      view.element.setAttribute('aria-label', 'Rank ' + (index + 1) + ', ' + entry.word + ', ' + entry.count + ' submissions');
      view.element.classList.toggle('leader', index === 0);
      const [x, y, width, intensity] = slots[index];
      const size = Math.max(.56, Math.sqrt(entry.count / ranking[0].count));
      const style = view.element.style;
      style.setProperty('--x', x + '%');
      style.setProperty('--y', y + '%');
      style.setProperty('--width', width + '%');
      style.setProperty('--size', String(size * intensity));
      style.setProperty('--tone', String(100 * intensity) + '%');
      const oldRank = previousRanks.get(entry.word);
      if (oldRank === undefined || oldRank === index || reduceMotion.matches) return;
      const rising = oldRank > index;
      view.motion?.cancel();
      view.element.classList.toggle('rising', rising);
      view.motion = view.ink.animate([
        { transform: 'scale(1)', opacity: 1 },
        { transform: rising ? 'scale(1.09)' : 'scale(.96)', opacity: rising ? 1 : .73, offset: .52 },
        { transform: 'scale(1)', opacity: 1 },
      ], { duration: 650, easing: 'ease-in-out' });
      view.motion.onfinish = () => view.element.classList.remove('rising');
    });
    if (!reduceMotion.matches) {
      for (const view of additions) {
        view.motion = view.ink.animate([
          { transform: 'translate(18px, 15px) scale(.9)', opacity: 0 },
          { transform: 'translate(0, 0) scale(1)', opacity: 1 },
        ], { duration: 560, easing: 'cubic-bezier(.2,.75,.28,1)' });
      }
    }
  }
  function clearStage() {
    renderStage({ submission_count: 0, keywords: [] });
  }
  return {
    render: renderStage,
    clear: clearStage,
    ranking: () => ranking,
    prompt: (value) => { find('question').textContent = value; },
    status: (value) => { find('stage-status').textContent = value; },
  };
}

const stages = Array.from(document.querySelectorAll('.stage'), createStage);