import type { EffectRenderer } from './types';
import { barsEffect } from './bars';
import { blocksEffect } from './blocks';

/**
 * Renderers by effect id. To add an effect: add it to the backend catalog
 * (backend/src/domain/effect.rs), create `effects/<id>/index.ts` exporting an EffectRenderer,
 * and list it here.
 */
const renderers: ReadonlyMap<string, EffectRenderer> = new Map(
  [blocksEffect, barsEffect].map((renderer) => [renderer.id, renderer]),
);

export function getRenderer(effectId: string): EffectRenderer | undefined {
  return renderers.get(effectId);
}
