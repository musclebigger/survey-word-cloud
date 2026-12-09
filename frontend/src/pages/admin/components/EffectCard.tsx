import type { EffectDefinition } from '../../../effects/types';
import { EffectPreview, type PreviewSample } from './EffectPreview';

interface Props {
  effect: EffectDefinition;
  sample: PreviewSample;
  selected?: boolean;
  onSelect?: () => void;
}

/** An effect with a live preview of how the given question would look in it. */
export function EffectCard({ effect, sample, selected, onSelect }: Props) {
  return (
    <button
      type="button"
      className={'effect-card' + (selected ? ' selected' : '')}
      disabled={!onSelect}
      aria-pressed={selected}
      onClick={onSelect}
    >
      <EffectPreview effect={effect} sample={sample} />
      <strong>{effect.name}</strong>
      <span className="effect-description">{effect.description}</span>
    </button>
  );
}
