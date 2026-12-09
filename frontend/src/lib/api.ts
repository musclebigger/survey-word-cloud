import type {
  AnswerInput, BoardDetail, Effect, Event, EventDetail, EventSummary, GuestBoard, QuestionInput, QuestionResults,
} from './types';

const MESSAGES: Record<string, string> = {
  backend_unavailable: 'The server is not reachable. Try again in a moment.',
  host_login_required: 'Sign in again to continue.',
  invalid_credentials: 'Wrong password.',
  database_busy: 'The server is busy. Try again in a moment.',
  event_not_found: 'This event could not be found.',
  board_not_found: 'This board could not be found.',
  question_not_found: 'This question no longer exists.',
  board_not_open: 'This board is not collecting answers right now.',
  already_submitted: 'You already answered this question.',
  board_has_answers: 'Questions are locked because the board has answers. Clear the answers first.',
  join_required: 'Open the invite link again to join.',
  unknown_effect: 'That effect is not available.',
  questions_required: 'Add at least one question.',
  too_many_questions: 'This effect cannot show that many questions.',
  question_type_not_supported: 'This effect does not support one of the question types.',
  invalid_title: 'The title needs 1–120 characters.',
  invalid_name: 'The name needs 1–120 characters.',
  invalid_prompt: 'Each question needs 1–300 characters.',
  invalid_option: 'Each option needs 1–80 characters.',
  invalid_option_count: 'Choice questions need 2–10 options.',
  duplicate_option: 'Options must be different from each other.',
  options_not_allowed: 'This question type does not take options.',
  invalid_text: 'Answers can be up to 40 characters.',
  text_required: 'Type an answer first.',
  option_required: 'Pick an option first.',
  single_option_required: 'Pick exactly one option.',
};

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(MESSAGES[code] ?? code.replaceAll('_', ' ') + ' (' + status + ')');
  }
}

export const isUnauthorized = (error: unknown) => error instanceof ApiError && error.status === 401;

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, cache: 'no-store' };
  if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body);
  }
  const response = await fetch(path, init);
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(response.status, data?.error ?? (response.status === 502 ? 'backend_unavailable' : 'request_failed'));
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

const enc = encodeURIComponent;
const board = (id: string) => '/api/host/boards/' + enc(id);

export const hostApi = {
  login: (password: string) => request<void>('POST', '/api/host/login', { password }),
  effects: () => request<Effect[]>('GET', '/api/host/effects'),

  events: () => request<EventSummary[]>('GET', '/api/host/events'),
  createEvent: (name: string) => request<Event>('POST', '/api/host/events', { name }),
  event: (id: string) => request<EventDetail>('GET', '/api/host/events/' + enc(id)),
  deleteEvent: (id: string) => request<void>('DELETE', '/api/host/events/' + enc(id)),
  eventUpdatesUrl: (id: string) => '/api/host/events/' + enc(id) + '/updates',

  createBoard: (eventId: string, input: { title: string; effect_id: string; questions: QuestionInput[] }) =>
    request<BoardDetail>('POST', '/api/host/events/' + enc(eventId) + '/boards', input),
  board: (id: string) => request<BoardDetail>('GET', board(id)),
  updateBoard: (id: string, patch: { title?: string; effect_id?: string }) => request<BoardDetail>('PATCH', board(id), patch),
  replaceQuestions: (id: string, questions: QuestionInput[]) => request<BoardDetail>('PUT', board(id) + '/questions', { questions }),
  openBoard: (id: string) => request<BoardDetail>('POST', board(id) + '/open'),
  closeBoard: (id: string) => request<BoardDetail>('POST', board(id) + '/close'),
  clearAnswers: (id: string) => request<{ removed: number }>('POST', board(id) + '/answers/clear'),
  deleteBoard: (id: string) => request<void>('DELETE', board(id)),
  results: (id: string) => request<QuestionResults[]>('GET', board(id) + '/results'),
  boardUpdatesUrl: (id: string) => board(id) + '/updates',
};

export const guestApi = {
  join: (boardId: string) => request<GuestBoard>('POST', '/api/boards/' + enc(boardId) + '/join'),
  board: (boardId: string) => request<GuestBoard>('GET', '/api/boards/' + enc(boardId)),
  submit: (boardId: string, answer: AnswerInput) => request<void>('POST', '/api/boards/' + enc(boardId) + '/submissions', answer),
};
