/*
  Service worker for offline support.

  This app is intentionally "boring" and deterministic:
  - It never needs a backend
  - It only caches static assets
  - Tournament state is stored in IndexedDB/localStorage by the app code (not here)

  NOTE: When developing locally, you may need to hard-refresh to see SW updates.
*/

const CACHE_NAME = "mtt-clock-static-v1";

// Keep this list small and explicit to avoid surprising caching behavior.
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./favicon.svg",
  "./manifest.webmanifest",
  "./src/main.js",
  "./src/router.js",
  "./src/utils/dom.js",
  "./src/utils/format.js",
  "./src/utils/sound.js",
  "./src/ui/shell.js",
  "./src/ui/displayView.js",
  "./src/ui/adminView.js",
  "./src/ui/payoutsView.js",
  "./src/ui/dialogs.js",
  "./src/state/store.js",
  "./src/state/defaults.js",
  "./src/state/derive.js",
  "./src/state/validate.js",
  "./src/persistence/storage.js",
  "./src/persistence/idb.js",
  "./src/timer/logic.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(STATIC_ASSETS);
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  // Cache-first for our own same-origin assets.
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(event.request);
      if (cached) return cached;
      const res = await fetch(event.request);
      // Only cache successful GET responses.
      if (event.request.method === "GET" && res.ok) {
        cache.put(event.request, res.clone()).catch(() => {});
      }
      return res;
    })()
  );
});

