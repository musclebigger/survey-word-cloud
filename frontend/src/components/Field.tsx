import { useEffect, useRef } from 'react';
import { getRenderer } from '../effects/registry';
import type { EffectSnapshot, FieldEffect } from '../effects/types';
import './field.css';

interface FieldProps {
  effectId: string;
  snapshot: EffectSnapshot;
  /** Changing this remounts the effect from scratch (e.g. the questions were replaced). */
  resetKey: string;
}

/** Hosts one field effect: mounts its renderer imperatively and forwards every snapshot to it. */
export function Field({ effectId, snapshot, resetKey }: FieldProps) {
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<FieldEffect | null>(null);
  const latest = useRef(snapshot);
  latest.current = snapshot;
  const renderer = getRenderer(effectId);

  useEffect(() => {
    const element = container.current;
    if (!element || !renderer) return;
    const mounted = renderer.mount(element);
    instance.current = mounted;
    mounted.render(latest.current);
    return () => {
      mounted.destroy();
      instance.current = null;
      element.replaceChildren();
    };
  }, [renderer, resetKey]);

  useEffect(() => {
    instance.current?.render(snapshot);
  }, [snapshot]);

  const empty = snapshot.submission_count === 0;
  return (
    <div className="field" data-effect={effectId}>
      <div className="field-layer" ref={container} />
      {!renderer && <div className="empty"><p>Effect “{effectId}” is not available in this version of the screen.</p></div>}
      {renderer && empty && <div className="empty"><p>Waiting for the first answer</p></div>}
    </div>
  );
}
