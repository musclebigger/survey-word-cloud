import { defineConfig, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

const backend = process.env.SURVEY_BACKEND || 'http://127.0.0.1:8080';
const host = process.env.FRONTEND_HOST || '127.0.0.1';

/**
 * Same page routing as production Caddy (.github/deploy/Caddyfile):
 * /join/<id> → guest, /screen/<id> → screen, /admin[/…] → admin, / → redirect to /admin.
 */
function pageRoutes(): Plugin {
  const route: Connect.NextHandleFunction = (req, res, next) => {
    const [path, query = ''] = (req.url || '').split('?');
    const suffix = query ? '?' + query : '';
    if (path === '/') { res.statusCode = 302; res.setHeader('Location', '/admin'); res.end(); return; }
    if (/^\/join\/[0-9a-f-]{36}\/?$/i.test(path)) req.url = '/guest.html' + suffix;
    else if (/^\/screen\/[0-9a-f-]{36}\/?$/i.test(path)) req.url = '/screen.html' + suffix;
    else if (path === '/admin' || path.startsWith('/admin/')) req.url = '/admin.html' + suffix;
    next();
  };
  return {
    name: 'word-rise-page-routes',
    configureServer: (server) => { server.middlewares.use(route); },
    configurePreviewServer: (server) => { server.middlewares.use(route); },
  };
}

const proxy = { '/api': { target: backend, changeOrigin: true } };

export default defineConfig({
  plugins: [react(), pageRoutes()],
  server: { host, port: Number(process.env.FRONTEND_PORT || 5173), proxy },
  preview: { host, port: Number(process.env.FRONTEND_PORT || 4173), proxy },
  build: {
    rollupOptions: {
      input: {
        admin: resolve(import.meta.dirname, 'admin.html'),
        guest: resolve(import.meta.dirname, 'guest.html'),
        screen: resolve(import.meta.dirname, 'screen.html'),
      },
    },
  },
});
