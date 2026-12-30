/*
 * CampusFlow service worker (template).
 * The build (vite.config.ts) replaces VERSION and PRECACHE and writes the result to dist/sw.js.
 *
 * Strategy
 *  - App shell and assets: cached at install, served cache-first. File names are content-hashed, so a
 *    new build has new names and a new cache; old caches are deleted on activate.
 *  - Additional datasets outside the build manifest: network-first, cached after a successful fetch, so a map that
 *    was opened once still opens offline.
 *  - Everything else (other origins, the legacy v1 app, non-GET requests) is left to the browser.
 */
const VERSION = '__VERSION__';
const PRECACHE = /*PRECACHE*/[];
const SHELL = `campusflow-shell-${VERSION}`;
const RUNTIME = 'campusflow-runtime';

const scope = new URL(self.registration.scope);
const abs = (path) => new URL(path, scope).href;
const indexUrl = abs('index.html');

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL)
      .then((cache) => cache.addAll(PRECACHE.map(abs)))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('campusflow-shell-') && key !== SHELL) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  if (url.pathname.startsWith(`${scope.pathname}v1/`)) return;

  if (request.mode === 'navigate') {
    if (url.pathname === scope.pathname || url.pathname === `${scope.pathname}index.html`) event.respondWith(appShell(request));
    return;
  }
  event.respondWith(assetOrNetwork(request, url));
});

async function appShell(request) {
  const cached = await (await caches.open(SHELL)).match(indexUrl, { ignoreVary: true });
  if (cached) return cached;
  try { return await fetch(request); } catch { return Response.error(); }
}

async function assetOrNetwork(request, url) {
  const hit = await (await caches.open(SHELL)).match(request, { ignoreSearch: true, ignoreVary: true });
  if (hit) return hit;
  try {
    const response = await fetch(request);
    if (response.ok && url.pathname.includes('/datasets/')) (await caches.open(RUNTIME)).put(request, response.clone());
    return response;
  } catch {
    return (await caches.match(request)) ?? Response.error();
  }
}
