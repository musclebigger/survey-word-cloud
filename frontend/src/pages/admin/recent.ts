/** The backend has no "list events" endpoint, so recently opened events are remembered per browser. */
const KEY = 'word-rise-recent-events';

export interface RecentEvent {
  id: string;
  name: string;
  at: number;
}

export function recentEvents(): RecentEvent[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]');
  } catch {
    return [];
  }
}

export function rememberEvent(id: string, name?: string): RecentEvent {
  const list = recentEvents();
  const previous = list.find((entry) => entry.id === id);
  const entry = { id, name: name || previous?.name || 'Untitled event', at: Date.now() };
  localStorage.setItem(KEY, JSON.stringify([entry, ...list.filter((item) => item.id !== id)].slice(0, 12)));
  return entry;
}

const EFFECT_KEY = 'word-rise-effect';
export const savedEffect = () => localStorage.getItem(EFFECT_KEY);
export const saveEffect = (id: string) => localStorage.setItem(EFFECT_KEY, id);
