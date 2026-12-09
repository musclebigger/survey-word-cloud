import type { Effect, QuestionInput, QuestionType } from '../../../lib/types';
import { QUESTION_TYPE_LABELS } from './labels';
import { blankQuestion, hasEditableOptions, MAX_OPTIONS, MIN_OPTIONS, withType } from './questions';

interface Props {
  effect: Effect;
  value: QuestionInput[];
  onChange: (questions: QuestionInput[]) => void;
}

/** Edits a board's questions within what the bound effect allows (types and count). */
export function QuestionsEditor({ effect, value, onChange }: Props) {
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
              disabled={effect.supported_types.length === 1}
              onChange={(event) => update(index, withType(question, event.target.value as QuestionType))}
            >
              {effect.supported_types.map((type) => <option key={type} value={type}>{QUESTION_TYPE_LABELS[type]}</option>)}
            </select>
            <button type="button" className="quiet" onClick={() => remove(index)} disabled={value.length === 1} aria-label={`Remove question ${index + 1}`}>Remove</button>
          </div>
          <input
            aria-label={`Question ${index + 1} prompt`}
            placeholder="Question"
            maxLength={300}
            required
            value={question.prompt}
            onChange={(event) => update(index, { ...question, prompt: event.target.value })}
          />
          {question.type === 'true_false' && <p className="hint">Participants choose True or False.</p>}
          {hasEditableOptions(question.type) && (
            <OptionsEditor options={question.options} onChange={(options) => update(index, { ...question, options })} />
          )}
        </fieldset>
      ))}
      <button
        type="button"
        className="outline"
        disabled={value.length >= effect.max_questions}
        onClick={() => onChange([...value, blankQuestion(effect)])}
      >
        Add question
      </button>
      <span className="hint inline"> {value.length}/{effect.max_questions} for {effect.name}</span>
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
            maxLength={80}
            required
            value={option}
            onChange={(event) => onChange(options.map((old, i) => (i === index ? event.target.value : old)))}
          />
          <button type="button" className="quiet" aria-label={`Remove option ${index + 1}`}
            disabled={options.length <= MIN_OPTIONS} onClick={() => onChange(options.filter((_, i) => i !== index))}>×</button>
        </div>
      ))}
      <button type="button" className="quiet small" disabled={options.length >= MAX_OPTIONS} onClick={() => onChange([...options, ''])}>
        + Add option
      </button>
    </div>
  );
}
