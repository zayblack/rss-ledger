// Offline support for the installed app.
//
// The rule that matters: only cache things that can never go stale. Anything
// that carries server data (Next's RSC payloads, API responses) is left to the
// network, because serving those from cache shows old ledger numbers after a
// mutation.
const VERSION = "rl-v3";

const PRECACHE = [
  "/manifest.webmanifest",
  "/offline.html",
  "/icon.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-512.png",
  "/apple-touch-icon.png",
];

// Hashed by the build, so the contents under a given URL never change.
const IMMUTABLE = /^\/_next\/static\//;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) =>
      // Not cache.addAll: that is atomic, so one failed URL would leave the app
      // with no offline support at all. Add what we can.
      Promise.allSettled(PRECACHE.map((url) => cache.add(url))),
    ),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))),
      ),
  );
  self.clients.claim();
});

async function cacheFirst(request) {
  const cache = await caches.open(VERSION);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone()).catch(() => {});
  return response;
}

// Serve immediately, refresh in the background: icons and the manifest update
// within one visit without needing a manual cache-version bump.
async function staleWhileRevalidate(request) {
  const cache = await caches.open(VERSION);
  const cached = await cache.match(request);

  const network = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone()).catch(() => {});
      return response;
    })
    .catch(() => undefined);

  return cached ?? (await network) ?? new Response("", { status: 504 });
}

async function offlineFallback() {
  return (
    (await caches.match("/offline.html")) ??
    new Response("You are offline.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    })
  );
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Pages: always try the network first, so a deploy is picked up on reload.
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(offlineFallback));
    return;
  }

  if (IMMUTABLE.test(url.pathname)) {
    event.respondWith(cacheFirst(request));
    return;
  }

  // Icons, fonts and the manifest. Note this excludes fetch/XHR (destination
  // "empty"), which is where Next's RSC data requests live.
  if (["image", "font", "manifest", "style"].includes(request.destination)) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }
});
