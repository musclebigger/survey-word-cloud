import type { EffectItem } from '../types';

/** One answer on screen. Position and radius ease toward their targets every frame. */
export interface Bubble {
  key: string;
  label: string;
  count: number;
  share: number;
  /** 0..1, relative to the leader's count; drives the fill tone. */
  tone: number;
  leader: boolean;
  /** A choice option nobody picked yet: drawn as a dashed outline. */
  ghost: boolean;
  /** Shrinking away because the answer left the top of the ranking. */
  leaving: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  targetR: number;
  /** 1 right after a new vote, decays to 0; drawn as a brief swell. */
  pulse: number;
}

export type BubbleTarget = Pick<Bubble, 'key' | 'label' | 'count' | 'share' | 'tone' | 'leader' | 'ghost' | 'targetR'>;

/** Open text can produce dozens of answers; only the largest are drawn. */
export const MAX_BUBBLES = 30;
/** Zero-count options are shown (as ghosts) only for short option lists. */
const MAX_GHOSTS_FOR = 10;
/** Share of the field area covered by bubbles. */
const FILL = 0.46;
const GAP = 4;

/**
 * Target size of every bubble: area proportional to count (so sizes do not exaggerate
 * differences), scaled so the whole set covers a fixed share of the field.
 */
export function targets(items: readonly EffectItem[], width: number, height: number): BubbleTarget[] {
  const shortSide = Math.min(width, height);
  const minR = Math.min(28, Math.max(12, shortSide * 0.045));
  const maxR = shortSide * 0.42;
  const answered = items.filter((item) => item.count > 0).slice(0, MAX_BUBBLES);
  const ghosts = items.length <= MAX_GHOSTS_FOR ? items.filter((item) => item.count === 0) : [];
  const total = answered.reduce((sum, item) => sum + item.count, 0);
  const top = answered[0]?.count ?? 0;
  const area = FILL * width * height;

  const live = answered.map((item, index): BubbleTarget => ({
    key: item.key,
    label: item.label,
    count: item.count,
    share: item.share,
    tone: top ? item.count / top : 0,
    leader: index === 0,
    ghost: false,
    targetR: Math.min(maxR, Math.max(minR, Math.sqrt((area * item.count) / total / Math.PI))),
  }));
  const empty = ghosts.map((item): BubbleTarget => ({
    key: item.key,
    label: item.label,
    count: 0,
    share: 0,
    tone: 0,
    leader: false,
    ghost: true,
    targetR: minR * (total ? 1.4 : 2.2),
  }));
  return [...live, ...empty];
}

/**
 * One physics step: ease radii, pull everything toward the centre, add a gentle drift, then
 * push overlapping bubbles apart (position-based, heavier bubbles move less) and keep them in.
 */
export function step(bubbles: Bubble[], width: number, height: number, time: number, ambient: boolean) {
  const cx = width / 2;
  const cy = height / 2;
  bubbles.forEach((bubble, index) => {
    bubble.r += (bubble.targetR - bubble.r) * 0.14;
    bubble.vx += (cx - bubble.x) * 0.0018 * (height / width);
    bubble.vy += (cy - bubble.y) * 0.0018;
    if (ambient) {
      bubble.vx += Math.sin(time * 0.0006 + index * 1.9) * 0.018;
      bubble.vy += Math.cos(time * 0.0005 + index * 2.3) * 0.018;
    }
    bubble.vx *= 0.86;
    bubble.vy *= 0.86;
    bubble.x += bubble.vx;
    bubble.y += bubble.vy;
  });
  for (let pass = 0; pass < 3; pass++) separate(bubbles);
  contain(bubbles, width, height);
}

function separate(bubbles: Bubble[]) {
  for (let i = 0; i < bubbles.length; i++) {
    for (let j = i + 1; j < bubbles.length; j++) {
      const a = bubbles[i];
      const b = bubbles[j];
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let distance = Math.hypot(dx, dy);
      if (distance === 0) {
        dx = Math.random() - 0.5;
        dy = Math.random() - 0.5;
        distance = Math.hypot(dx, dy);
      }
      const overlap = a.r + b.r + GAP - distance;
      if (overlap <= 0) continue;
      const nx = dx / distance;
      const ny = dy / distance;
      const weightA = (b.r * b.r) / (a.r * a.r + b.r * b.r);
      a.x -= nx * overlap * weightA;
      a.y -= ny * overlap * weightA;
      b.x += nx * overlap * (1 - weightA);
      b.y += ny * overlap * (1 - weightA);
    }
  }
}

function contain(bubbles: Bubble[], width: number, height: number) {
  for (const bubble of bubbles) {
    const r = Math.min(bubble.r, width / 2, height / 2);
    bubble.x = Math.min(width - r - GAP, Math.max(r + GAP, bubble.x));
    bubble.y = Math.min(height - r - GAP, Math.max(r + GAP, bubble.y));
  }
}
