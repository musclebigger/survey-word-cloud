# Static frontend + HTTPS reverse proxy. Build context: repository root.
FROM caddy:2-alpine
COPY .github/deploy/Caddyfile /etc/caddy/Caddyfile
COPY frontend/index.html frontend/admin.html frontend/guest.html frontend/demo.html /srv/
COPY frontend/app.js frontend/stage.js frontend/admin.js frontend/guest.js frontend/demo.js /srv/
COPY frontend/style.css frontend/admin.css /srv/
COPY frontend/vendor /srv/vendor
