import { effects } from '../../../effects/registry';
import type { PreviewSample } from './EffectPreview';
import { EffectCard } from './EffectCard';

interface Props {
  value: string;
  sample: PreviewSample;
  onChange: (effectId: string) => void;
  disabled?: boolean;
}

/** Every effect, previewed with the question being configured. Any pairing is allowed. */
export function EffectPicker({ value, sample, onChange, disabled }: Props) {
  return (
    <div className="effect-picker" role="group" aria-label="Effect">
      {effects.map((effect) => (
        <EffectCard
          key={effect.id}
          effect={effect}
          sample={sample}
          selected={effect.id === value}
          onSelect={disabled ? undefined : () => onChange(effect.id)}
        />
      ))}
    </div>
  );
}
