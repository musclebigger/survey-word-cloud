import type { EffectItem } from '../types';

/** Placement and look of one answer; the renderer eases the drawn star toward it. */
export interface StarTarget {
  key: string;
  label: string;
  count: number;
  share: number;
  /** 0..1, relative to the leader's count; drives size, brightness and distance. */
  tone: number;
  leader: boolean;
  /** A choice option nobody picked yet: drawn as a hollow, dim star on the outer ring. */
  ghost: boolean;
  tx: number;
  ty: number;
}

/** Open text can produce dozens of answers; only the brightest become stars. */
export const MAX_STARS = 24;
/** Zero-count options are shown (as ghosts) only for short option lists. */
const MAX_GHOSTS_FOR = 10;
const RELAX_PASSES = 60;

/** Stable direction for an answer (FNV-1a hash of its key), so stars never jump around. */
export function angleOf(key: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return ((hash >>> 0) / 0x100000000) * Math.PI * 2;
}

/**
 * Where every star sits: the leader in the centre, others on their own bearing at a distance
 * that shrinks as their votes grow, then nudged apart so labels do not collide.
 */
export function targets(items: readonly EffectItem[], width: number, height: number): StarTarget[] {
  const cx = width / 2;
  const cy = height / 2;
  const rx = width * 0.42;
  const ry = height * 0.4;
  const answered = items.filter((item) => item.count > 0).slice(0, MAX_STARS);
  const ghosts = items.length <= MAX_GHOSTS_FOR ? items.filter((item) => item.count === 0) : [];
  const top = answered[0]?.count ?? 0;

  const place = (item: EffectItem, index: number, ghost: boolean): StarTarget => {
    const tone = ghost || !top ? 0 : item.count / top;
    const leader = !ghost && index === 0;
    const distance = leader ? 0 : ghost ? 0.96 : 0.24 + 0.7 * (1 - Math.sqrt(tone));
    const angle = angleOf(item.key);
    return {
      key: item.key,
      label: item.label,
      count: item.count,
      share: item.share,
      tone,
      leader,
      ghost,
      tx: cx + Math.cos(angle) * distance * rx,
      ty: cy + Math.sin(angle) * distance * ry,
    };
  };
  const stars = [
    ...answered.map((item, index) => place(item, index, false)),
    ...ghosts.map((item, index) => place(item, index, true)),
  ];
  relax(stars, width, height);
  return stars;
}

/**
 * Pushes stars apart until labels have room; the leader stays fixed in the centre. Labels are
 * wide and short, so the required gap is larger horizontally than vertically (elliptic).
 */
function relax(stars: StarTarget[], width: number, height: number) {
  const unit = Math.min(width, height);
  const gapX = unit * 0.24;
  const gapY = unit * 0.12;
  const margin = unit * 0.06;
  for (let pass = 0; pass < RELAX_PASSES; pass++) {
    for (let i = 0; i < stars.length; i++) {
      for (let j = i + 1; j < stars.length; j++) {
        const a = stars[i];
        const b = stars[j];
        let dx = (b.tx - a.tx) / gapX;
        let dy = (b.ty - a.ty) / gapY;
        let distance = Math.hypot(dx, dy);
        if (distance >= 1) continue;
        if (distance === 0) {
          dx = Math.cos(angleOf(b.key));
          dy = Math.sin(angleOf(b.key));
          distance = 1e-3;
        }
        const push = (1 - distance) / Math.max(distance, 1e-3);
        const moveA = a.leader ? 0 : b.leader ? 1 : 0.5;
        a.tx -= dx * push * moveA * gapX * 0.5;
        a.ty -= dy * push * moveA * gapY * 0.5;
        b.tx += dx * push * (1 - moveA) * gapX * 0.5;
        b.ty += dy * push * (1 - moveA) * gapY * 0.5;
      }
    }
    for (const star of stars) {
      star.tx = Math.min(width - margin * 2, Math.max(margin * 2, star.tx));
      star.ty = Math.min(height - margin * 2, Math.max(margin, star.ty));
    }
  }
}

/** Edges of a minimum spanning tree over the given points (Prim, O(n²); n ≤ MAX_STARS). */
export function spanningTree(points: ReadonlyArray<{ x: number; y: number }>): Array<[number, number]> {
  if (points.length < 2) return [];
  const inTree = new Array<boolean>(points.length).fill(false);
  const best = new Array<number>(points.length).fill(Infinity);
  const parent = new Array<number>(points.length).fill(-1);
  const edges: Array<[number, number]> = [];
  best[0] = 0;
  for (let added = 0; added < points.length; added++) {
    let next = -1;
    for (let i = 0; i < points.length; i++) {
      if (!inTree[i] && (next === -1 || best[i] < best[next])) next = i;
    }
    inTree[next] = true;
    if (parent[next] !== -1) edges.push([parent[next], next]);
    for (let i = 0; i < points.length; i++) {
      if (inTree[i]) continue;
      const distance = Math.hypot(points[i].x - points[next].x, points[i].y - points[next].y);
      if (distance < best[i]) {
        best[i] = distance;
        parent[i] = next;
      }
    }
  }
  return edges;
}

/** Deterministic pseudo-random generator, so the background sky is the same on every render. */
export function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}
