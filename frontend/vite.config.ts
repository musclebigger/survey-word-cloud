import { defineConfig, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

const backend = process.env.SURVEY_BACKEND || 'http://127.0.0.1:8080';
const host = process.env.FRONTEND_HOST || '127.0.0.1';

/** Same pretty URLs as production Caddy: /join/<uuid> → guest page, /admin → admin page. */
function prettyUrls(): Plugin {
  const rewrite: Connect.NextHandleFunction = (req, _res, next) => {
    const [path, query = ''] = (req.url || '').split('?');
    const suffix = query ? '?' + query : '';
    if (/^\/join\/[0-9a-f-]{36}$/i.test(path)) req.url = '/guest.html' + suffix;
    else if (path === '/admin') req.url = '/admin.html' + suffix;
    next();
  };
  return {
    name: 'word-rise-pretty-urls',
    configureServer: (server) => { server.middlewares.use(rewrite); },
    configurePreviewServer: (server) => { server.middlewares.use(rewrite); },
  };
}

const proxy = { '/api': { target: backend, changeOrigin: true } };

export default defineConfig({
  plugins: [react(), prettyUrls()],
  server: { host, port: Number(process.env.FRONTEND_PORT || 5173), proxy },
  preview: { host, port: Number(process.env.FRONTEND_PORT || 4173), proxy },
  build: {
    rollupOptions: {
      input: {
        projector: resolve(import.meta.dirname, 'index.html'),
        admin: resolve(import.meta.dirname, 'admin.html'),
        guest: resolve(import.meta.dirname, 'guest.html'),
      },
    },
  },
});
