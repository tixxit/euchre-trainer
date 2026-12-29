// Keeps the app usable without a connection. The build fills in the two
// placeholders: the list of files to store, and a version that changes with
// them, so that a new build replaces the old copy as a whole.
const CACHE = 'euchre-trainer-__VERSION__';
const FILES = '__FILES__';

// Many hosts send `Vary: Origin`, and the page asks for its scripts with a
// different Origin than the one they were stored under. The files are the same
// either way, so the header must not stop a stored copy from matching.
const STORED = { ignoreVary: true };

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('euchre-trainer-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // Prefer the latest page, and fall back to the stored one.
    event.respondWith(fetch(request).catch(() => caches.match('./', STORED)));
  } else {
    // Built files carry a hash in their name, so a stored copy is never stale.
    event.respondWith(caches.match(request, STORED).then((hit) => hit ?? fetch(request)));
  }
});
