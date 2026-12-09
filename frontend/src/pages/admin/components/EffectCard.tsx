import { getRenderer } from '../../../effects/registry';
import type { Effect } from '../../../lib/types';
import { EffectPreview } from './EffectPreview';
import { QUESTION_TYPE_LABELS } from './labels';

interface Props {
  effect: Effect;
  selected?: boolean;
  disabledReason?: string;
  onSelect?: () => void;
}

/** A catalog entry: what the effect shows and which question types it can be bound to. */
export function EffectCard({ effect, selected, disabledReason, onSelect }: Props) {
  const missingRenderer = !getRenderer(effect.id);
  const reason = disabledReason ?? (missingRenderer ? 'Not available in this version of the screen' : undefined);
  return (
    <button
      type="button"
      className={'effect-card' + (selected ? ' selected' : '')}
      disabled={!onSelect || !!reason}
      aria-pressed={selected}
      onClick={onSelect}
    >
      {!missingRenderer && <EffectPreview effect={effect} />}
      <strong>{effect.name}</strong>
      <span className="effect-description">{effect.description}</span>
      <span className="chips">
        {effect.supported_types.map((type) => <span className="chip" key={type}>{QUESTION_TYPE_LABELS[type]}</span>)}
        <span className="chip quiet-chip">up to {effect.max_questions} {effect.max_questions === 1 ? 'question' : 'questions'}</span>
      </span>
      {reason && <span className="effect-reason">{reason}</span>}
    </button>
  );
}
