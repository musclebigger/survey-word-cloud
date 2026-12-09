import type { EffectDefinition, EffectSnapshot, FieldEffect, MountOptions } from '../types';
import { draw } from './draw';
import { step, targets, type Bubble } from './layout';
import './bubbles.css';

/** Physics steps used to reach a resting layout without animating it. */
const SETTLE_STEPS = 240;

function mount(container: HTMLElement, { still }: MountOptions): FieldEffect {
  const canvas = document.createElement('canvas');
  canvas.className = 'fx-bubbles';
  canvas.setAttribute('role', 'img');
  container.append(canvas);
  const context = canvas.getContext('2d');
  const calm = still || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const bubbles = new Map<string, Bubble>();
  let latest: EffectSnapshot = { submission_count: 0, items: [] };
  let width = 0;
  let height = 0;
  let dpr = 1;
  let frame = 0;

  function apply(snapshot: EffectSnapshot) {
    latest = snapshot;
    canvas.setAttribute('aria-label', snapshot.items
      .filter((item) => item.count > 0)
      .map((item) => `${item.label}: ${item.count}`)
      .join(', ') || 'No answers yet');
    if (!width || !height) return;

    const next = targets(snapshot.items, width, height);
    const keys = new Set(next.map((target) => target.key));
    for (const bubble of bubbles.values()) {
      if (!keys.has(bubble.key)) { bubble.leaving = true; bubble.targetR = 0; }
    }
    for (const target of next) {
      const existing = bubbles.get(target.key);
      if (existing) {
        if (!calm && target.count > existing.count) existing.pulse = 1;
        Object.assign(existing, target, { leaving: false });
      } else {
        // New answers float up from below the field.
        bubbles.set(target.key, {
          ...target,
          leaving: false,
          x: width / 2 + (Math.random() - 0.5) * width * 0.4,
          y: calm ? height / 2 + (Math.random() - 0.5) * height * 0.2 : height + target.targetR,
          vx: 0,
          vy: 0,
          r: calm ? target.targetR : 0,
          pulse: 0,
        });
      }
    }
    if (calm) settle();
  }

  /** Static mode: jump straight to the resting layout and draw it once. */
  function settle() {
    for (const [key, bubble] of bubbles) {
      if (bubble.leaving) bubbles.delete(key);
      else bubble.r = bubble.targetR;
    }
    const list = [...bubbles.values()];
    for (let i = 0; i < SETTLE_STEPS; i++) step(list, width, height, 0, false);
    paint();
  }

  function paint() {
    if (context) draw(context, [...bubbles.values()], width, height, dpr);
  }

  function tick(time: number) {
    const list = [...bubbles.values()];
    step(list, width, height, time, true);
    for (const bubble of list) {
      bubble.pulse *= 0.88;
      if (bubble.leaving && bubble.r < 0.5) bubbles.delete(bubble.key);
    }
    paint();
    frame = requestAnimationFrame(tick);
  }

  // Layout size (not the transformed size), so scaled-down previews render at full resolution.
  const observer = new ResizeObserver(() => {
    width = container.clientWidth;
    height = container.clientHeight;
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    apply(latest);
    if (calm) settle();
  });
  observer.observe(container);
  if (!calm) frame = requestAnimationFrame(tick);

  return {
    render: apply,
    destroy() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      bubbles.clear();
    },
  };
}

export const bubblesEffect: EffectDefinition = {
  id: 'bubbles',
  name: 'Bubble pool',
  description: 'Each answer is a bubble sized by its votes; bubbles jostle, swell on new votes and float in as answers arrive.',
  mount,
};
