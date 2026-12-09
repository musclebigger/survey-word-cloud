/** API shapes. Mirrors backend/README.md; the backend is the source of truth. */

export type QuestionType = 'open_text' | 'single_choice' | 'multiple_choice' | 'true_false';
export type BoardStatus = 'draft' | 'open' | 'closed';

export interface Event {
  id: string;
  name: string;
  created_at: number;
}

export interface EventSummary extends Event {
  board_count: number;
}

export interface Board {
  id: string;
  event_id: string;
  title: string;
  status: BoardStatus;
  /** Published version of the questions; publishing creates the next one. */
  version: number;
  created_at: number;
}

export interface BoardSummary extends Board {
  question_count: number;
  answer_count: number;
}

export interface EventDetail extends Event {
  boards: BoardSummary[];
}

export interface QuestionOption {
  id: string;
  label: string;
}

export interface Question {
  id: string;
  position: number;
  prompt: string;
  type: QuestionType;
  options: QuestionOption[];
  /** Presentation on the screen; any effect works with any question type. */
  effect_id: string;
}

export interface BoardDetail extends Board {
  answer_count: number;
  questions: Question[];
}

/** A question as sent by the host when creating or replacing questions. */
export interface QuestionInput {
  prompt: string;
  type: QuestionType;
  options: string[];
  effect_id: string;
}

export interface ResultItem {
  key: string;
  label: string;
  count: number;
  share: number;
}

export interface QuestionResults {
  question_id: string;
  submission_count: number;
  /** Highest count first. Choice questions include zero-count options. */
  items: ResultItem[];
}

export interface GuestQuestion extends Question {
  submitted: boolean;
}

export interface GuestBoard {
  id: string;
  title: string;
  status: BoardStatus;
  questions: GuestQuestion[];
}

export type AnswerInput = { question_id: string } & ({ text: string } | { option_ids: string[] });
