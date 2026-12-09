/**
 * Field effects render one question's live results inside a stage.
 *
 * What an effect is called, which question types it supports and how many questions it can show
 * is defined by the backend catalog (GET /api/host/effects). The frontend only provides the
 * renderer for each effect id, registered in `registry.ts`.
 *
 * Renderers are framework-free on purpose (DOM, Canvas, WebGL…): React owns the page and the
 * stage shell; the renderer owns everything inside its container.
 */

export interface EffectItem {
  key: string;
  label: string;
  count: number;
  /** count / submission_count */
  share: number;
}

export interface EffectSnapshot {
  submission_count: number;
  /** Highest count first. Choice questions include zero-count options. */
  items: readonly EffectItem[];
}

export interface FieldEffect {
  /** Called with every new snapshot (initial render included). Must be idempotent. */
  render(snapshot: EffectSnapshot): void;
  /** Stop animations and release resources. The host empties the container afterwards. */
  destroy(): void;
}

export interface EffectRenderer {
  /** Must match an effect id in the backend catalog. */
  id: string;
  /** Create the effect inside `container` (absolutely positioned, fills the field). */
  mount(container: HTMLElement): FieldEffect;
}
