import { useEffect, useRef } from 'react';
import type { FieldEffect } from '../effects/types';
import { getEffect } from '../effects/registry';
import type { BoardSnapshot } from '../lib/types';

interface FieldProps {
  /** Effect id from the registry; unknown ids fall back to the default effect. */
  effect?: string | null;
  snapshot: BoardSnapshot;
  /** Changing this remounts the effect from scratch (e.g. a new question was published). */
  resetKey?: string | null;
}

/** Hosts one field effect: mounts it imperatively and forwards every snapshot to it. */
export function Field({ effect, snapshot, resetKey }: FieldProps) {
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<FieldEffect | null>(null);
  const latest = useRef(snapshot);
  latest.current = snapshot;
  const definition = getEffect(effect);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const mounted = definition.mount(element);
    instance.current = mounted;
    mounted.render(latest.current);
    return () => {
      mounted.destroy();
      instance.current = null;
      element.replaceChildren();
    };
  }, [definition, resetKey]);

  useEffect(() => {
    instance.current?.render(snapshot);
  }, [snapshot]);

  return (
    <div className="field" data-effect={definition.id}>
      <div className="field-layer" ref={container} />
      {snapshot.keywords.length === 0 && (
        <div className="empty"><p>Waiting for the first word</p></div>
      )}
    </div>
  );
}
