import { useEffect, useMemo, useRef, useState } from 'react';
import { Field } from '../../../components/Field';
import type { EffectDefinition, EffectSnapshot } from '../../../effects/types';
import type { QuestionType } from '../../../lib/types';

/** What the preview simulates: the question being edited, so the host sees this exact pairing. */
export interface PreviewSample {
  type: QuestionType;
  /** The host's own option labels for choice questions (blank ones are ignored). */
  options: readonly string[];
}

/**
 * Live demo of an effect: runs its real renderer on simulated votes. Placeholder labels exist
 * only here and are never sent to the API.
 */
const PLACEHOLDERS = {
  text: ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta'],
  choice: ['Option A', 'Option B', 'Option C', 'Option D'],
  trueFalse: ['True', 'False'],
};
/** The preview renders at projector-like size and is scaled down to the card. */
const STAGE = { width: 640, height: 400 };
const TICK_MS = 900;
const RESET_AT = 60;

function sampleLabels({ type, options }: PreviewSample): string[] {
  if (type === 'open_text') return PLACEHOLDERS.text;
  if (type === 'true_false') return PLACEHOLDERS.trueFalse;
  const own = [...new Set(options.map((option) => option.trim()).filter(Boolean))];
  return own.length >= 2 ? own : PLACEHOLDERS.choice;
}

function initialCounts(size: number) {
  return Array.from({ length: size }, (_, index) => size - index);
}

/** Adds one vote, biased so rankings change now and then; restarts once the demo grows large. */
function vote(counts: number[]) {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total >= RESET_AT) return initialCounts(counts.length);
  const weights = counts.map((_, index) => 1 + Math.random() * (counts.length - index));
  let pick = Math.random() * weights.reduce((sum, weight) => sum + weight, 0);
  const found = weights.findIndex((weight) => (pick -= weight) <= 0);
  const index = found === -1 ? weights.length - 1 : found;
  return counts.map((count, i) => (i === index ? count + 1 : count));
}

function snapshotOf(labels: readonly string[], counts: readonly number[]): EffectSnapshot {
  const total = counts.reduce((sum, count) => sum + count, 0);
  const items = labels
    .map((label, index) => ({ key: label, label, count: counts[index] ?? 0, share: total ? (counts[index] ?? 0) / total : 0 }))
    .sort((a, b) => b.count - a.count);
  return { submission_count: total, items };
}

interface Props {
  effect: EffectDefinition;
  sample: PreviewSample;
  /** Static previews (thumbnails) show one frame and run no timer. */
  animated?: boolean;
}

export function EffectPreview({ effect, sample, animated = true }: Props) {
  const labels = sampleLabels(sample);
  const labelKey = labels.join('\n');
  const [counts, setCounts] = useState(() => initialCounts(labels.length));
  const [scale, setScale] = useState(0);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => { setCounts(initialCounts(labels.length)); }, [labelKey, labels.length]);

  useEffect(() => {
    if (!animated || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => setCounts(vote), TICK_MS);
    return () => window.clearInterval(timer);
  }, [animated]);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / STAGE.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const snapshot = useMemo(() => snapshotOf(labels, counts), [labelKey, counts]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="effect-preview" ref={box} aria-hidden="true">
      {scale > 0 && (
        <div className="effect-preview-stage" style={{ width: STAGE.width, height: STAGE.height, transform: `scale(${scale})` }}>
          <Field effectId={effect.id} snapshot={snapshot} resetKey={labelKey} still={!animated} />
        </div>
      )}
    </div>
  );
}
