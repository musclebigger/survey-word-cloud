/** Page URLs, in one place. Server rewrites (Caddy, Vite) must match these patterns. */
const enc = encodeURIComponent;

export const urls = {
  events: () => '/admin',
  event: (id: string) => '/admin/events/' + enc(id),
  newBoard: (eventId: string) => '/admin/events/' + enc(eventId) + '/boards/new',
  board: (id: string) => '/admin/boards/' + enc(id),
  /** Participant page; this is what the QR code encodes. */
  join: (boardId: string) => '/join/' + enc(boardId),
  screen: (boardId: string) => '/screen/' + enc(boardId),
};

export const absolute = (path: string) => location.origin + path;

/** Last path segment, decoded: the id in /join/<id> and /screen/<id>. */
export const lastSegment = () => decodeURIComponent(location.pathname.split('/').filter(Boolean).at(-1) ?? '');
