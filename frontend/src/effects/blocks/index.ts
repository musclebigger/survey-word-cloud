import type { EffectDefinition, EffectItem, EffectSnapshot, FieldEffect } from '../types';
import './blocks.css';

/** [x %, y %, width %, intensity] for ranks 1–6. */
const SLOTS: ReadonlyArray<readonly [number, number, number, number]> = [
  [50, 43, 83, 1],
  [29, 23, 55, 0.78],
  [73, 14, 47, 0.68],
  [73, 66, 45, 0.59],
  [26, 69, 44, 0.52],
  [51, 86, 43, 0.46],
];

interface WordView {
  element: HTMLDivElement;
  ink: HTMLSpanElement;
  votes: HTMLSpanElement;
  motion?: Animation;
}

function mount(container: HTMLElement): FieldEffect {
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const texture = document.createElement('div');
  texture.className = 'perspective-type';
  texture.setAttribute('aria-hidden', 'true');
  const blocks = document.createElement('div');
  blocks.className = 'fx-blocks';
  blocks.setAttribute('role', 'list');
  blocks.setAttribute('aria-label', 'Word ranking');
  container.append(texture, blocks);

  const views = new Map<string, WordView>();
  let ranking: readonly EffectItem[] = [];
  let previousTexture = '';

  function render(snapshot: EffectSnapshot) {
    const phrase = snapshot.items.filter((item) => item.count > 0).slice(0, 4).map((item) => item.label).join('   ');
    if (phrase !== previousTexture) {
      previousTexture = phrase;
      texture.replaceChildren(...(phrase ? Array.from({ length: 17 }, () => {
        const row = document.createElement('div');
        row.textContent = (phrase + '   ').repeat(8);
        return row;
      }) : []));
    }

    const previousRanks = new Map(ranking.map((entry, index) => [entry.key, index]));
    ranking = snapshot.items.filter((item) => item.count > 0).slice(0, SLOTS.length);
    const active = new Set(ranking.map((entry) => entry.key));
    for (const [key, view] of views) {
      if (active.has(key)) continue;
      view.motion?.cancel();
      view.element.remove();
      views.delete(key);
    }

    const additions: WordView[] = [];
    ranking.forEach((entry, index) => {
      let view = views.get(entry.key);
      if (!view) {
        const element = document.createElement('div');
        element.className = 'word-block';
        element.setAttribute('role', 'listitem');
        const label = document.createElement('span');
        label.className = 'word-label';
        label.textContent = entry.label;
        label.title = entry.label;
        const votes = document.createElement('span');
        votes.className = 'word-votes';
        const ink = document.createElement('span');
        ink.className = 'word-ink';
        ink.append(label, votes);
        element.append(ink);
        blocks.append(element);
        view = { element, ink, votes };
        views.set(entry.key, view);
        additions.push(view);
      }
      view.votes.textContent = String(entry.count);
      view.element.setAttribute('aria-label', `Rank ${index + 1}, ${entry.label}, ${entry.count} answers`);
      view.element.classList.toggle('leader', index === 0);
      const [x, y, width, intensity] = SLOTS[index];
      const size = Math.max(0.56, Math.sqrt(entry.count / ranking[0].count));
      const style = view.element.style;
      style.setProperty('--x', x + '%');
      style.setProperty('--y', y + '%');
      style.setProperty('--width', width + '%');
      style.setProperty('--size', String(size * intensity));
      style.setProperty('--tone', 100 * intensity + '%');

      const oldRank = previousRanks.get(entry.key);
      if (oldRank === undefined || oldRank === index || reduceMotion.matches) return;
      const rising = oldRank > index;
      const current = view;
      current.motion?.cancel();
      current.element.classList.toggle('rising', rising);
      current.motion = current.ink.animate([
        { transform: 'scale(1)', opacity: 1 },
        { transform: rising ? 'scale(1.09)' : 'scale(.96)', opacity: rising ? 1 : 0.73, offset: 0.52 },
        { transform: 'scale(1)', opacity: 1 },
      ], { duration: 650, easing: 'ease-in-out' });
      current.motion.onfinish = () => current.element.classList.remove('rising');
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

  return {
    render,
    destroy() {
      for (const view of views.values()) view.motion?.cancel();
      views.clear();
    },
  };
}

export const blocksEffect: EffectDefinition = {
  id: 'blocks',
  name: '3D perspective field',
  description: 'Top six answers as tilted 3D blocks; the leader is highlighted and rank changes animate.',
  mount,
};
