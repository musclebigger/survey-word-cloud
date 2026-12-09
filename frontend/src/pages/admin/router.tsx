import { useEffect, useState, type AnchorHTMLAttributes, type MouseEvent } from 'react';

/** Admin routes. Paths are built with `urls` (lib/urls.ts); this only parses them. */
export type Route =
  | { page: 'events' }
  | { page: 'event'; eventId: string }
  | { page: 'newBoard'; eventId: string }
  | { page: 'board'; boardId: string }
  | { page: 'notFound' };

const PATTERNS: Array<[RegExp, (match: string[]) => Route]> = [
  [/^\/admin\/?$/, () => ({ page: 'events' })],
  [/^\/admin\/events\/([^/]+)\/?$/, ([, id]) => ({ page: 'event', eventId: decodeURIComponent(id) })],
  [/^\/admin\/events\/([^/]+)\/boards\/new\/?$/, ([, id]) => ({ page: 'newBoard', eventId: decodeURIComponent(id) })],
  [/^\/admin\/boards\/([^/]+)\/?$/, ([, id]) => ({ page: 'board', boardId: decodeURIComponent(id) })],
];

export function parseRoute(path: string): Route {
  for (const [pattern, toRoute] of PATTERNS) {
    const match = pattern.exec(path);
    if (match) return toRoute(match);
  }
  return { page: 'notFound' };
}

export function navigate(to: string) {
  history.pushState(null, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function useRoute(): Route {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const update = () => setPath(location.pathname);
    window.addEventListener('popstate', update);
    return () => window.removeEventListener('popstate', update);
  }, []);
  return parseRoute(path);
}

/** In-app link: client-side navigation for plain clicks, normal behaviour for new-tab clicks. */
export function Link({ to, onClick, ...rest }: { to: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  function click(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(to);
  }
  return <a href={to} onClick={click} {...rest} />;
}
