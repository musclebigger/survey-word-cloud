import type { QuestionInput, QuestionType } from '../../../lib/types';
import { EffectSelector } from './EffectSelector';
import { QUESTION_TYPE_LABELS } from './labels';
import { blankQuestion, hasEditableOptions, MAX_OPTION, MAX_OPTIONS, MAX_PROMPT, MAX_QUESTIONS, MIN_OPTIONS, QUESTION_TYPES, withType } from './questions';

interface Props {
  value: QuestionInput[];
  onChange: (questions: QuestionInput[]) => void;
}

/** Edits a board's questions. Each question has content (type, prompt, options) and an effect. */
export function QuestionsEditor({ value, onChange }: Props) {
  const update = (index: number, question: QuestionInput) => onChange(value.map((old, i) => (i === index ? question : old)));
  const remove = (index: number) => onChange(value.filter((_, i) => i !== index));

  return (
    <div className="questions-editor">
      {value.map((question, index) => (
        <fieldset className="question-editor" key={index}>
          <legend>Question {index + 1}</legend>
          <div className="question-row">
            <select
              aria-label={`Question ${index + 1} type`}
              value={question.type}
              onChange={(event) => update(index, withType(question, event.target.value as QuestionType))}
            >
              {QUESTION_TYPES.map((type) => <option key={type} value={type}>{QUESTION_TYPE_LABELS[type]}</option>)}
            </select>
            <button type="button" className="quiet" onClick={() => remove(index)} disabled={value.length === 1} aria-label={`Remove question ${index + 1}`}>Remove</button>
          </div>
          <input
            aria-label={`Question ${index + 1} prompt`}
            placeholder="Question"
            required
            value={question.prompt}
            aria-invalid={length(question.prompt) > MAX_PROMPT}
            onChange={(event) => update(index, { ...question, prompt: event.target.value })}
          />
          <LengthWarning value={question.prompt} max={MAX_PROMPT} />
          {question.type === 'true_false' && <p className="hint">Participants choose True or False.</p>}
          {hasEditableOptions(question.type) && (
            <OptionsEditor options={question.options} onChange={(options) => update(index, { ...question, options })} />
          )}
          <EffectSelector
            label={`Question ${index + 1}`}
            value={question.effect_id}
            sample={question}
            onChange={(effect_id) => update(index, { ...question, effect_id })}
          />
        </fieldset>
      ))}
      <button type="button" className="outline" disabled={value.length >= MAX_QUESTIONS} onClick={() => onChange([...value, blankQuestion()])}>
        Add question
      </button>
      <span className="hint inline"> {value.length}/{MAX_QUESTIONS}</span>
    </div>
  );
}

function OptionsEditor({ options, onChange }: { options: string[]; onChange: (options: string[]) => void }) {
  return (
    <div className="options-editor">
      {options.map((option, index) => (
        <div className="input-row" key={index}>
          <input
            aria-label={`Option ${index + 1}`}
            placeholder={`Option ${index + 1}`}
            required
            value={option}
            aria-invalid={length(option) > MAX_OPTION}
            onChange={(event) => onChange(options.map((old, i) => (i === index ? event.target.value : old)))}
          />
          <button type="button" className="quiet" aria-label={`Remove option ${index + 1}`}
            disabled={options.length <= MIN_OPTIONS} onClick={() => onChange(options.filter((_, i) => i !== index))}>×</button>
          <LengthWarning value={option} max={MAX_OPTION} />
        </div>
      ))}
      <button type="button" className="quiet small" disabled={options.length >= MAX_OPTIONS} onClick={() => onChange([...options, ''])}>
        + Add option
      </button>
    </div>
  );
}

const length = (value: string) => [...value.trim()].length;

/** Shown instead of silently truncating: the host sees how much to shorten. */
function LengthWarning({ value, max }: { value: string; max: number }) {
  const count = length(value);
  if (count <= max) return null;
  return <p className="length-warning" role="alert">Too long: {count}/{max} characters.</p>;
}
