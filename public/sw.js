// Keeps the app shell for offline use. CVs, letters and applications are in IndexedDB, not here.
const CACHE = 'cvstack-shell';

/** The files that the page loads first. Vite puts a hash in each name, so a name never gets new content. */
const assetsOf = (html) => [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(([, path]) => path);

// A host can answer a missing file with the page itself. That must not be stored as a script.
const isAsset = (response) => response.ok && !response.headers.get('Content-Type')?.includes('text/html');

async function storePage(response) {
  const cache = await caches.open(CACHE);
  const html = await response.clone().text();
  const old = await cache.match('/');
  if (old && (await old.text()) === html) return;
  // Loads everything first, so a release that fails halfway leaves the old one in place.
  const assets = await Promise.all(
    assetsOf(html).map(async (path) => {
      const asset = await fetch(path);
      if (!isAsset(asset)) throw new Error(`${path} is missing`);
      return [path, asset];
    }),
  );
  await caches.delete(CACHE);
  const fresh = await caches.open(CACHE);
  await Promise.all([...assets, ['/', response]].map(([path, file]) => fresh.put(path, file)));
}

async function getPage(event) {
  try {
    const response = await fetch(event.request);
    if (response.ok) event.waitUntil(storePage(response.clone()).catch(() => {}));
    return response;
  } catch {
    return (await caches.match('/')) ?? Response.error();
  }
}

async function getAsset(event) {
  const stored = await caches.match(event.request);
  if (stored) return stored;
  const response = await fetch(event.request);
  if (isAsset(response)) {
    const copy = response.clone();
    event.waitUntil(
      caches
        .open(CACHE)
        .then((cache) => cache.put(event.request, copy))
        .catch(() => {}),
    );
  }
  return response;
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(fetch('/', { cache: 'no-cache' }).then(storePage));
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// Everything else goes to the network as usual, also every /api call and the Google sign-in.
self.addEventListener('fetch', (event) => {
  const { method, mode, url } = event.request;
  const { origin, pathname } = new URL(url);
  if (method !== 'GET' || origin !== self.location.origin) return;
  if (mode === 'navigate' && pathname === '/') event.respondWith(getPage(event));
  else if (pathname.startsWith('/assets/')) event.respondWith(getAsset(event));
});
