import type { Board, GuestQuestion, Question } from './types';

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string | undefined) {
    super(describe(status, code));
  }
}

function describe(status: number, code?: string): string {
  if (status === 502) return 'Backend is not reachable. Start the Rust backend and try again.';
  if (status === 401) return code === 'invalid_credentials' ? 'Wrong password.' : 'Sign in again to continue.';
  if (code === 'event_not_found' || status === 404) return 'This event could not be found.';
  if (code === 'invalid_text') return 'Each question needs 1–300 characters.';
  if (code === 'database_busy') return 'The server is busy. Try again in a moment.';
  if (code === 'question_closed') return 'Collection has closed.';
  return (code || 'request_failed').replaceAll('_', ' ') + ' (' + status + ')';
}

async function request<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const options: RequestInit = { method: init.method ?? (init.body === undefined ? 'GET' : 'POST'), cache: 'no-store' };
  if (init.body !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(init.body);
  }
  const response = await fetch(path, options);
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(response.status, data?.error);
  }
  return (response.status === 204 ? null : await response.json()) as T;
}

const hostBase = (event: string) => '/api/host/events/' + encodeURIComponent(event);
const guestBase = (event: string) => '/api/events/' + encodeURIComponent(event);

export const hostApi = {
  login: (password: string) => request<null>('/api/host/login', { body: { password } }),
  createEvent: (name: string) => request<{ id: string; join_url: string }>('/api/host/events', { body: { name } }),
  boards: (event: string) => request<Board[]>(hostBase(event) + '/boards'),
  publish: (event: string, prompts: string[]) => request<Question[]>(hostBase(event) + '/question-set', { body: { prompts } }),
  close: (event: string) => request<null>(hostBase(event) + '/question-set/close', { method: 'POST' }),
  clearVotes: (event: string) => request<{ removed: number }>(hostBase(event) + '/submissions/clear', { method: 'POST' }),
  updatesUrl: (event: string) => hostBase(event) + '/updates',
  /** 401 vs 404 on a dummy event tells whether the host cookie is valid (there is no /me endpoint). */
  async isSignedIn(): Promise<boolean> {
    try {
      await request(hostBase('00000000-0000-0000-0000-000000000000') + '/boards');
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return false;
      return true;
    }
  },
};

export const guestApi = {
  join: (event: string) => request<unknown>(guestBase(event) + '/join', { method: 'POST' }),
  questions: (event: string) => request<GuestQuestion[]>(guestBase(event) + '/questions'),
  submit: (event: string, questionId: string, keyword: string) =>
    request<unknown>(guestBase(event) + '/submissions', { body: { question_id: questionId, keywords: [keyword] } }),
};
