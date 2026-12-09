export interface Question {
  id: string;
  prompt: string;
  is_open: boolean;
}

export interface Keyword {
  word: string;
  count: number;
  /** count / submission_count */
  share: number;
}

/** What every field effect renders: one question's live ranking. */
export interface BoardSnapshot {
  submission_count: number;
  /** Sorted by count, descending. */
  keywords: Keyword[];
}

export interface Board extends BoardSnapshot {
  question: Question | null;
}

export interface GuestQuestion extends Question {
  submitted: boolean;
}

export const EMPTY_SNAPSHOT: BoardSnapshot = { submission_count: 0, keywords: [] };
