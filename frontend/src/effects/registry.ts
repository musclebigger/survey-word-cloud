import type { EffectDefinition } from './types';
import { barsEffect } from './bars';
import { blocksEffect } from './blocks';
import { bubblesEffect } from './bubbles';
import { constellationEffect } from './constellation';
import { letterpressEffect } from './letterpress';

/**
 * All effects the admin can bind to a question. To add one, create `effects/<id>/index.ts`
 * exporting an EffectDefinition and list it here; nothing else changes.
 */
export const effects: readonly EffectDefinition[] = [blocksEffect, barsEffect, bubblesEffect, constellationEffect, letterpressEffect];

const byId: ReadonlyMap<string, EffectDefinition> = new Map(effects.map((effect) => [effect.id, effect]));

/** Undefined for ids stored by the backend that this frontend no longer provides. */
export function getEffect(id: string): EffectDefinition | undefined {
  return byId.get(id);
}
