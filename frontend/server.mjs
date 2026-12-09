import { readFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { request as requestTls } from 'node:https';

const backend = new URL(process.env.SURVEY_BACKEND || 'http://127.0.0.1:8080');
const port = Number(process.env.FRONTEND_PORT || 4173);
const host = process.env.FRONTEND_HOST || '127.0.0.1';
const files = new Map([
  ['/', ['index.html', 'text/html']],
  ['/index.html', ['index.html', 'text/html']],
  ['/style.css', ['style.css', 'text/css']],
  ['/vendor/qrcode.js', ['vendor/qrcode.js', 'text/javascript']],
  ['/stage.js', ['stage.js', 'text/javascript']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/guest.js', ['guest.js', 'text/javascript']],
  ['/demo.html', ['demo.html', 'text/html']],
  ['/demo.js', ['demo.js', 'text/javascript']],
  ['/admin', ['admin.html', 'text/html']],
  ['/admin.html', ['admin.html', 'text/html']],
  ['/admin.js', ['admin.js', 'text/javascript']],
  ['/admin.css', ['admin.css', 'text/css']],
]);

function proxy(incoming, outgoing) {
  const upstream = backend.protocol === 'https:' ? requestTls : request;
  const call = upstream(new URL(incoming.url, backend), {
    method: incoming.method,
    headers: { ...incoming.headers, host: backend.host },
  }, (response) => {
    outgoing.writeHead(response.statusCode, response.headers);
    response.on('error', () => outgoing.destroy());
    response.pipe(outgoing);
  });
  call.on('error', () => {
    if (outgoing.headersSent) { outgoing.destroy(); return; }
    outgoing.writeHead(502, { 'Content-Type': 'application/json' });
    outgoing.end(JSON.stringify({ error: 'backend_unavailable' }));
  });
  outgoing.on('close', () => call.destroy());
  incoming.pipe(call);
}

createServer(async (incoming, outgoing) => {
  const path = new URL(incoming.url, 'http://localhost').pathname;
  if (path.startsWith('/api/')) { proxy(incoming, outgoing); return; }
  const file = /^\/join\/[a-f0-9-]{36}$/i.test(path) ? ['guest.html', 'text/html'] : files.get(path);
  if (!file || incoming.method !== 'GET') {
    outgoing.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(new URL(file[0], import.meta.url));
    outgoing.writeHead(200, { 'Content-Type': file[1] + '; charset=utf-8', 'Cache-Control': 'no-cache' });
    outgoing.end(body);
  } catch {
    outgoing.writeHead(500).end();
  }
}).listen(port, host, () => console.log('Word Rise at http://' + host + ':' + port));
