import type { BoardSnapshot } from '../lib/types';

/**
 * A live instance of a field effect, mounted into the projection area of one stage.
 *
 * Effects are framework-free on purpose (DOM, Canvas, WebGL…): React owns the page and the stage
 * shell; the effect owns everything inside its container element.
 */
export interface FieldEffect {
  /** Called with every new snapshot (initial render included). Must be idempotent. */
  render(snapshot: BoardSnapshot): void;
  /** Stop animations and release resources. The host empties the container afterwards. */
  destroy(): void;
}

export interface EffectDefinition {
  /** Stable id used in URLs (`?effect=<id>`) and settings. */
  id: string;
  /** Human-readable name shown in the admin picker. */
  name: string;
  description?: string;
  /** Create the effect inside `container` (absolutely positioned, fills the field). */
  mount(container: HTMLElement): FieldEffect;
}
