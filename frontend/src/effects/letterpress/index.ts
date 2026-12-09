import type { EffectDefinition, EffectSnapshot, FieldEffect, MountOptions } from '../types';
import './letterpress.css';

const SLOTS = [
  [50, 43, 79, 1],
  [29, 23, 46, .70],
  [72, 64, 43, .69],
  [28, 66, 43, .65],
  [75, 18, 37, .62],
  [53, 83, 64, .60],
  [25, 9, 34, .43],
  [50, 10, 20, .40],
  [25, 54, 34, .47],
  [76, 52, 34, .46],
  [23, 91, 32, .42],
  [80, 90, 31, .44],
] as const;

interface Imprint {
  element: HTMLDivElement;
  word: HTMLSpanElement;
  foil: HTMLSpanElement;
  number: HTMLSpanElement;
  previousNumber: HTMLSpanElement;
  slot: number;
  count: number;
}

function makeImprint(slot: number): Imprint {
  const element = document.createElement('div');
  element.className = 'lp-imprint';
  element.setAttribute('role', 'listitem');
  const type = document.createElement('span');
  type.className = 'lp-type';
  const word = document.createElement('span');
  word.className = 'lp-word';
  const foil = document.createElement('span');
  foil.className = 'lp-foil';
  type.append(word, foil);

  const counter = document.createElement('span');
  counter.className = 'lp-counter';
  const number = document.createElement('span');
  const previousNumber = document.createElement('span');
  previousNumber.className = 'lp-previous';
  counter.append(number, previousNumber);
  element.append(type, counter);
  type.setAttribute('aria-hidden', 'true');
  counter.setAttribute('aria-hidden', 'true');

  const [x, y, width, scale] = SLOTS[slot];
  element.style.setProperty('--x', x + '%');
  element.style.setProperty('--y', y + '%');
  element.style.setProperty('--column', width + '%');
  element.style.setProperty('--scale', String(scale));
  return { element, word, foil, number, previousNumber, slot, count: 0 };
}

function replay(target: HTMLElement, frames: Keyframe[], duration: number) {
  for (const animation of target.getAnimations()) animation.cancel();
  target.animate(frames, { duration, easing: 'cubic-bezier(.21,.77,.28,1)' });
}

function mount(container: HTMLElement, { still }: MountOptions): FieldEffect {
  const sheet = document.createElement('div');
  sheet.className = 'lp-sheet';
  sheet.setAttribute('role', 'list');
  sheet.setAttribute('aria-label', 'Submitted words');
  container.append(sheet);

  const impressions = new Map<string, Imprint>();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let leader: string | undefined;

  function render(snapshot: EffectSnapshot) {
    const items = snapshot.items.filter(({ count }) => count > 0);
    const first = items[0];
    const incumbent = items.find(({ key }) => key === leader);
    const nextLeader = incumbent?.count === first?.count ? incumbent?.key : first?.key;
    const animate = !still && !reducedMotion.matches;
    const active = new Map(items.map((item) => [item.key, item]));
    for (const [key, imprint] of impressions) {
      if (active.has(key)) continue;
      imprint.element.remove();
      impressions.delete(key);
    }

    const preferred = active.get(nextLeader ?? '');
    const incoming = preferred ? [preferred, ...items.filter(({ key }) => key !== preferred.key)] : items;
    if (preferred && !impressions.has(preferred.key) && impressions.size === SLOTS.length) {
      const [key, imprint] = [...impressions].reduce((lowest, current) =>
        active.get(current[0])!.count < active.get(lowest[0])!.count ? current : lowest,
      );
      imprint.element.remove();
      impressions.delete(key);
    }

    const occupied = new Set([...impressions.values()].map(({ slot }) => slot));
    for (const item of incoming) {
      let imprint = impressions.get(item.key);
      const isNew = !imprint;
      if (!imprint) {
        const slot = SLOTS.findIndex((_, index) => !occupied.has(index));
        if (slot === -1) continue;
        imprint = makeImprint(slot);
        occupied.add(slot);
        impressions.set(item.key, imprint);
        sheet.append(imprint.element);
      }
      if (imprint.word.textContent !== item.label) {
        imprint.word.textContent = item.label;
        imprint.foil.textContent = item.label;
        imprint.element.title = item.label;
        const lengthScale = Math.min(1, 20 / Math.max(1, Array.from(item.label).length));
        imprint.element.style.setProperty('--length-scale', String(lengthScale));
      }
      const isLeader = item.key === nextLeader;
      imprint.element.classList.toggle('lp-lead', isLeader);
      const previous = imprint.count;
      if (previous !== item.count) {
        imprint.count = item.count;
        imprint.element.setAttribute('aria-label', item.label + ', ' + item.count.toLocaleString() + ' votes');
        imprint.number.textContent = item.count.toLocaleString();
        imprint.element.style.setProperty('--weight', String(510 + 330 * (1 - Math.exp(-item.count / 6))));
      }

      if (animate && isNew) {
        replay(imprint.element, [
          { clipPath: 'inset(-22% 100% -22% 0)', opacity: .38, filter: 'brightness(1.9)' },
          { clipPath: 'inset(-22% -8% -22% -8%)', opacity: 1, filter: 'brightness(1)' },
        ], 520);
      } else if (animate && item.count > previous) {
        replay(imprint.word, [
          { transform: 'scale(1)', filter: 'brightness(1)' },
          { transform: 'scale(1.043, .965)', filter: 'brightness(1.65)', offset: .21 },
          { transform: 'scale(1)', filter: 'brightness(1)' },
        ], 440);
        imprint.previousNumber.textContent = previous.toLocaleString();
        replay(imprint.previousNumber, [
          { transform: 'translateY(0)', opacity: 1 },
          { transform: 'translateY(-75%)', opacity: 0 },
        ], 240);
        replay(imprint.number, [
          { transform: 'translateY(65%)', opacity: 0 },
          { transform: 'translateY(0)', opacity: 1 },
        ], 290);
      }
      if (animate && isLeader && leader !== nextLeader) {
        replay(imprint.foil, [
          { clipPath: 'inset(-20% 100% -20% 0)' },
          { clipPath: 'inset(-20% -8% -20% -8%)' },
        ], 580);
      }
    }
    leader = nextLeader;
  }

  return {
    render,
    destroy() {
      for (const animation of sheet.getAnimations({ subtree: true })) animation.cancel();
      impressions.clear();
      sheet.remove();
    },
  };
}

export const letterpressEffect: EffectDefinition = {
  id: 'letterpress',
  name: 'Letterpress',
  description: 'Answers leave ink impressions in place. Repeat votes deepen the type and gold ink marks the lead.',
  mount,
};
