import type { EffectDefinition, EffectSnapshot, FieldEffect, MountOptions } from '../types';
import { draw, type SkyDot, type Star } from './draw';
import { seeded, targets } from './layout';
import './constellation.css';

/** Background stars per 100 000 px² of field. */
const SKY_DENSITY = 0.9;
/** How quickly stars travel to new positions (fraction of the remaining way per frame). */
const EASE = 0.06;

function makeSky(width: number, height: number): SkyDot[] {
  const random = seeded(Math.round(width) * 31 + Math.round(height));
  const count = Math.round((width * height * SKY_DENSITY) / 100_000) + 40;
  return Array.from({ length: count }, () => ({
    x: random() * width,
    y: random() * height,
    r: 0.4 + random() * 1.1,
    phase: random() * Math.PI * 2,
  }));
}

function mount(container: HTMLElement, { still }: MountOptions): FieldEffect {
  const canvas = document.createElement('canvas');
  canvas.className = 'fx-constellation';
  canvas.setAttribute('role', 'img');
  container.append(canvas);
  const context = canvas.getContext('2d');
  const calm = still || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stars = new Map<string, Star>();
  let sky: SkyDot[] = [];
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
    for (const star of stars.values()) {
      if (!keys.has(star.key)) star.leaving = true;
    }
    for (const target of next) {
      const existing = stars.get(target.key);
      if (existing) {
        if (!calm && target.count > existing.count) existing.flare = 1;
        Object.assign(existing, target, { leaving: false });
      } else {
        // New answers fade in a little further out and drift to their place.
        const fromX = width / 2 + (target.tx - width / 2) * 1.25;
        const fromY = height / 2 + (target.ty - height / 2) * 1.25;
        stars.set(target.key, {
          ...target,
          x: calm ? target.tx : fromX,
          y: calm ? target.ty : fromY,
          alpha: calm ? 1 : 0,
          leaving: false,
          flare: 0,
        });
      }
    }
    if (calm) {
      for (const [key, star] of stars) {
        if (star.leaving) stars.delete(key);
        else Object.assign(star, { x: star.tx, y: star.ty, alpha: 1 });
      }
      paint(0);
    }
  }

  function paint(time: number) {
    if (context) draw(context, [...stars.values()], sky, width, height, dpr, time);
  }

  function tick(time: number) {
    for (const [key, star] of stars) {
      star.x += (star.tx - star.x) * EASE;
      star.y += (star.ty - star.y) * EASE;
      star.alpha += ((star.leaving ? 0 : 1) - star.alpha) * 0.08;
      star.flare *= 0.94;
      if (star.leaving && star.alpha < 0.02) stars.delete(key);
    }
    paint(time);
    frame = requestAnimationFrame(tick);
  }

  // Layout size (not the transformed size), so scaled-down previews render at full resolution.
  const observer = new ResizeObserver(() => {
    width = container.clientWidth;
    height = container.clientHeight;
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    sky = makeSky(width, height);
    apply(latest);
  });
  observer.observe(container);
  if (!calm) frame = requestAnimationFrame(tick);

  return {
    render: apply,
    destroy() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      stars.clear();
    },
  };
}

export const constellationEffect: EffectDefinition = {
  id: 'constellation',
  name: 'Constellation',
  description: 'Answers are stars linked into a constellation; the most voted shines in the centre and stars drift inward as they gain votes.',
  mount,
};
