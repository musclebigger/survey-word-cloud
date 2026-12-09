import { useEffect, useRef, useState } from 'react';
import { getEffect } from '../../../effects/registry';
import { EffectPicker } from './EffectPicker';
import { EffectPreview, type PreviewSample } from './EffectPreview';

interface Props {
  value: string;
  sample: PreviewSample;
  onChange: (effectId: string) => void;
  /** Accessible name of what the effect is for, e.g. "Question 2". */
  label: string;
}

/**
 * Compact effect field: shows the chosen effect as a still thumbnail and opens the effect
 * collection in a dialog, so animated previews run only while the host is choosing.
 */
export function EffectSelector({ value, sample, onChange, label }: Props) {
  const [open, setOpen] = useState(false);
  const effect = getEffect(value);

  return (
    <div className="effect-selector">
      <button type="button" className="effect-selector-button" onClick={() => setOpen(true)} aria-label={`${label} effect: ${effect?.name ?? 'none'}. Change`}>
        <span className="effect-thumb">{effect && <EffectPreview effect={effect} sample={sample} animated={false} />}</span>
        <span className="effect-selector-text">
          <span className="muted">Effect on the screen</span>
          <strong>{effect?.name ?? (value ? `Unavailable effect “${value}”` : 'Choose effect…')}</strong>
        </span>
        <span className="effect-selector-action">{effect ? 'Change' : 'Choose'}</span>
      </button>
      {open && (
        <EffectDialog
          title={`${label} · effect`}
          value={value}
          sample={sample}
          onChoose={(effectId) => { onChange(effectId); setOpen(false); }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

interface DialogProps {
  title: string;
  value: string;
  sample: PreviewSample;
  onChoose: (effectId: string) => void;
  onClose: () => void;
}

/** Modal collection of every effect, previewed live with the question being edited. */
function EffectDialog({ title, value, sample, onChoose, onClose }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="effect-dialog"
      aria-label={title}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="effect-dialog-head">
        <h2>{title}</h2>
        <button type="button" className="quiet" onClick={onClose}>Cancel</button>
      </div>
      <EffectPicker value={value} sample={sample} onChange={onChoose} />
    </dialog>
  );
}
