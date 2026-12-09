import { spanningTree, type StarTarget } from './layout';

/** A star as drawn: its target plus animated position, opacity and flare. */
export interface Star extends StarTarget {
  x: number;
  y: number;
  /** 0..1 fade; stars fade in when they appear and out when they leave. */
  alpha: number;
  leaving: boolean;
  /** 1 right after a new vote, decays to 0; drawn as an expanding ring. */
  flare: number;
}

export interface SkyDot {
  x: number;
  y: number;
  r: number;
  phase: number;
}

const FONT = '"Segoe UI", system-ui, sans-serif';
const LEADER = [255, 230, 0];
const STAR = [223, 230, 255];

const rgba = ([r, g, b]: number[], alpha: number) => `rgba(${r}, ${g}, ${b}, ${alpha})`;

export function draw(
  ctx: CanvasRenderingContext2D,
  stars: readonly Star[],
  sky: readonly SkyDot[],
  width: number,
  height: number,
  dpr: number,
  time: number,
) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  drawSky(ctx, sky, time);

  const visible = stars.filter((star) => star.alpha > 0.02);
  const lit = visible.filter((star) => !star.ghost);
  drawEdges(ctx, lit);
  // Faint stars first so bright ones and their labels end up on top.
  for (const star of [...visible].sort((a, b) => a.tone - b.tone)) drawStar(ctx, star, time);
}

function drawSky(ctx: CanvasRenderingContext2D, sky: readonly SkyDot[], time: number) {
  for (const dot of sky) {
    const twinkle = 0.35 + 0.25 * Math.sin(time * 0.0012 + dot.phase);
    ctx.fillStyle = rgba(STAR, twinkle * 0.5);
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawEdges(ctx: CanvasRenderingContext2D, stars: readonly Star[]) {
  ctx.lineWidth = 1;
  for (const [i, j] of spanningTree(stars)) {
    const a = stars[i];
    const b = stars[j];
    const toLeader = a.leader || b.leader;
    ctx.strokeStyle = rgba(toLeader ? LEADER : STAR, (toLeader ? 0.3 : 0.16) * Math.min(a.alpha, b.alpha));
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
}

function drawStar(ctx: CanvasRenderingContext2D, star: Star, time: number) {
  const color = star.leader ? LEADER : STAR;
  const core = star.ghost ? 3 : 2.5 + 7.5 * Math.sqrt(star.tone) + (star.leader ? 2 : 0);
  const shimmer = star.ghost ? 1 : 0.9 + 0.1 * Math.sin(time * 0.003 + star.tx);

  if (star.ghost) {
    ctx.strokeStyle = rgba(STAR, 0.3 * star.alpha);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(star.x, star.y, core, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    const glow = core * (4 + 3 * star.tone);
    const gradient = ctx.createRadialGradient(star.x, star.y, 0, star.x, star.y, glow);
    gradient.addColorStop(0, rgba(color, 0.55 * star.alpha * shimmer));
    gradient.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(star.x, star.y, glow, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rgba(star.leader ? LEADER : [255, 255, 255], star.alpha);
    ctx.beginPath();
    ctx.arc(star.x, star.y, core, 0, Math.PI * 2);
    ctx.fill();
  }

  if (star.flare > 0.02) {
    ctx.strokeStyle = rgba(color, star.flare * 0.8);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(star.x, star.y, core + (1 - star.flare) * 46, 0, Math.PI * 2);
    ctx.stroke();
  }

  drawLabel(ctx, star, core);
}

function drawLabel(ctx: CanvasRenderingContext2D, star: Star, core: number) {
  const size = star.leader ? 34 : star.ghost ? 12 : 12 + 16 * Math.sqrt(star.tone);
  const opacity = star.ghost ? 0.35 : 0.55 + 0.45 * star.tone;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.font = `${star.leader ? 750 : 650} ${size}px ${FONT}`;
  ctx.fillStyle = rgba(star.leader ? LEADER : [246, 246, 250], opacity * star.alpha);
  const labelY = star.y + core + 8;
  ctx.fillText(fit(ctx, star.label, 260), star.x, labelY);
  if (star.ghost) return;
  ctx.font = `600 ${Math.max(10, size * 0.5)}px ${FONT}`;
  ctx.fillStyle = rgba([196, 196, 205], 0.8 * star.alpha);
  ctx.fillText(`${star.count} · ${Math.round(star.share * 100)}%`, star.x, labelY + size * 1.08);
}

/** Shortens `text` with an ellipsis until it fits `maxWidth` at the current font. */
function fit(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(cut + '…').width > maxWidth) cut = cut.slice(0, -1);
  return cut + '…';
}
