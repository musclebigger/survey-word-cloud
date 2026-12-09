import type { EffectDefinition } from './types';
import { blocksEffect } from './blocks';

/**
 * All available field effects. To add one: create `effects/<name>/index.ts` exporting an
 * EffectDefinition, then list it here. The first entry is the default.
 */
export const effects: readonly EffectDefinition[] = [blocksEffect];

export const defaultEffect = effects[0];

export function getEffect(id: string | null | undefined): EffectDefinition {
  return effects.find((effect) => effect.id === id) ?? defaultEffect;
}
