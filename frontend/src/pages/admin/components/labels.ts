import type { BoardStatus, QuestionType } from '../../../lib/types';

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  open_text: 'Open text',
  single_choice: 'Single choice',
  multiple_choice: 'Multiple choice',
  true_false: 'True / false',
};

export const STATUS_LABELS: Record<BoardStatus, string> = {
  draft: 'draft',
  open: 'collecting',
  closed: 'closed',
};
