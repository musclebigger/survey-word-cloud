import type { Bubble } from './layout';

const FONT = '"Segoe UI", system-ui, sans-serif';
const LEADER = '#ffe600';
const LEADER_TEXT = '#1a1a24';
const TEXT = '#f6f6fa';
const GHOST = 'rgba(196, 196, 205, 0.35)';
/** Fill of the faintest and of the strongest non-leading bubble. */
const DIM = [42, 42, 53];
const BRIGHT = [92, 92, 107];

function fill(tone: number) {
  const [r, g, b] = DIM.map((dim, i) => Math.round(dim + (BRIGHT[i] - dim) * tone));
  return `rgb(${r}, ${g}, ${b})`;
}

/** Shortens `text` with an ellipsis until it fits `maxWidth` at the current font. */
function fit(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(cut + '…').width > maxWidth) cut = cut.slice(0, -1);
  return cut + '…';
}

export function draw(ctx: CanvasRenderingContext2D, bubbles: readonly Bubble[], width: number, height: number, dpr: number) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Ghosts first, then small to large so the big answers sit on top.
  const order = [...bubbles].sort((a, b) => Number(b.ghost) - Number(a.ghost) || a.r - b.r);
  for (const bubble of order) {
    const radius = bubble.r * (1 + 0.18 * bubble.pulse);
    if (radius < 1) continue;
    ctx.beginPath();
    ctx.arc(bubble.x, bubble.y, radius, 0, Math.PI * 2);
    if (bubble.ghost) {
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = GHOST;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.fillStyle = bubble.leader ? LEADER : fill(bubble.tone);
      ctx.fill();
    }
    drawText(ctx, bubble, radius);
  }
}

function drawText(ctx: CanvasRenderingContext2D, bubble: Bubble, radius: number) {
  if (radius < 20) return;
  const size = Math.min(52, Math.max(11, radius * 0.34));
  const maxWidth = radius * 1.7;
  ctx.fillStyle = bubble.ghost ? GHOST : bubble.leader ? LEADER_TEXT : TEXT;
  ctx.font = `700 ${size}px ${FONT}`;
  if (radius < 46 || bubble.ghost) {
    ctx.fillText(fit(ctx, bubble.label, maxWidth), bubble.x, bubble.y);
    return;
  }
  ctx.fillText(fit(ctx, bubble.label, maxWidth), bubble.x, bubble.y - radius * 0.12);
  ctx.font = `600 ${Math.max(10, size * 0.55)}px ${FONT}`;
  ctx.globalAlpha = 0.8;
  ctx.fillText(`${bubble.count} · ${Math.round(bubble.share * 100)}%`, bubble.x, bubble.y + radius * 0.32);
  ctx.globalAlpha = 1;
}
