/**
 * Effects present one question's live results. They are self-contained presentation plugins:
 * each lives in `effects/<id>/` with its name, description and renderer, and is listed in
 * `registry.ts`. The backend only stores which effect id a question uses.
 *
 * Effects are independent of the question type: every type produces the same snapshot shape,
 * so any effect can be bound to any question. An effect must cope with any number of items
 * (two for true/false, dozens for open text) and with zero-count items (choice questions).
 *
 * Renderers are framework-free on purpose (DOM, Canvas, WebGL…): React owns the page and the
 * stage shell; the renderer owns everything inside its container.
 */

export interface EffectItem {
  key: string;
  label: string;
  count: number;
  /** count / submission_count (multiple choice shares can sum to more than 1) */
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

export interface MountOptions {
  /**
   * Render without idle or ambient animation (thumbnails). Effects should also stay still when
   * the user prefers reduced motion. Effects that only animate on data changes may ignore it.
   */
  still: boolean;
}

export interface EffectDefinition {
  /** Stored per question; lowercase letters, digits, '-' and '_' (validated by the backend). */
  id: string;
  name: string;
  description: string;
  /** Create the effect inside `container` (absolutely positioned, fills the field). */
  mount(container: HTMLElement, options: MountOptions): FieldEffect;
}
