// Everything the page needs is stored on the first visit, so it opens with no signal.
const CACHE = "riegocero-__VERSION__";
const FILES = __FILES__;

self.addEventListener("install", (e) => {
  // Past the browser's own cache: GitHub Pages lets it keep a page for ten minutes, and a new
  // version must not be stored with the page of the old one inside.
  const fresh = FILES.map((f) => new Request(f, { cache: "reload" }));
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(fresh)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("riegocero-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  // Only our own cache: the address is shared with every other page of the same account.
  const kept = caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true, ignoreVary: true }));
  e.respondWith(kept.then((hit) => hit ?? fetch(e.request)));
});
