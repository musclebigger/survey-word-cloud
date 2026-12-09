import type { EffectDefinition, EffectSnapshot, FieldEffect } from '../types';
import './bars.css';

interface Row {
  element: HTMLDivElement;
  fill: HTMLDivElement;
  label: HTMLSpanElement;
  count: HTMLSpanElement;
  share: HTMLSpanElement;
}

/** One bar per option, ranked by count; rows slide to their new rank as votes come in. */
function mount(container: HTMLElement): FieldEffect {
  const list = document.createElement('div');
  list.className = 'fx-bars';
  list.setAttribute('role', 'list');
  list.setAttribute('aria-label', 'Answer counts');
  container.append(list);
  const rows = new Map<string, Row>();

  function row(key: string): Row {
    let existing = rows.get(key);
    if (existing) return existing;
    const element = document.createElement('div');
    element.className = 'bar-row';
    element.setAttribute('role', 'listitem');
    const track = document.createElement('div');
    track.className = 'bar-track';
    const fill = document.createElement('div');
    fill.className = 'bar-fill';
    const label = document.createElement('span');
    label.className = 'bar-label';
    const numbers = document.createElement('span');
    numbers.className = 'bar-numbers';
    const count = document.createElement('span');
    count.className = 'bar-count';
    const share = document.createElement('span');
    share.className = 'bar-share';
    numbers.append(count, share);
    track.append(fill, label);
    element.append(track, numbers);
    list.append(element);
    existing = { element, fill, label, count, share };
    rows.set(key, existing);
    return existing;
  }

  function render(snapshot: EffectSnapshot) {
    const items = snapshot.items;
    const top = Math.max(1, ...items.map((item) => item.count));
    const keys = new Set(items.map((item) => item.key));
    for (const [key, view] of rows) {
      if (!keys.has(key)) { view.element.remove(); rows.delete(key); }
    }
    list.style.setProperty('--rows', String(Math.max(items.length, 1)));
    items.forEach((item, rank) => {
      const view = row(item.key);
      view.element.style.setProperty('--rank', String(rank));
      view.element.classList.toggle('leader', rank === 0 && item.count > 0);
      view.fill.style.setProperty('--fill', (item.count / top) * 100 + '%');
      view.label.textContent = item.label;
      view.label.title = item.label;
      view.count.textContent = String(item.count);
      view.share.textContent = Math.round(item.share * 100) + '%';
      view.element.setAttribute('aria-label', `${item.label}: ${item.count} (${Math.round(item.share * 100)}%)`);
    });
  }

  return {
    render,
    destroy() { rows.clear(); },
  };
}

export const barsEffect: EffectDefinition = {
  id: 'bars',
  name: 'Ranked bars',
  description: 'One horizontal bar per answer with live counts and shares, re-ranked as votes arrive.',
  mount,
};
