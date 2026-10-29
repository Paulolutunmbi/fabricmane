/**
 * Admin service worker. Small and hand-written. It caches ONLY the app shell: static assets (/_next/static, icons) and
 * the offline page. It never caches API responses, chat replies or pages (HTML), so stale or private data cannot be
 * served from the cache. When the network is down, a page navigation shows the friendly offline page.
 */
const SW = `
const CACHE = "fm-admin-shell-v1";
const OFFLINE_URL = "/admin/offline";
const SHELL = [OFFLINE_URL, "/admin-icons/icon-192.png", "/admin-icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // never touch API calls: always live

  if (req.mode === "navigate") {
    // pages are always fetched live (never cached); only if the network fails do we show the offline page
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  const isStatic = url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/admin-icons/") || url.pathname.startsWith("/logos/");
  if (!isStatic) return;
  // static, content-hashed assets: cache first, fill the cache as they are used
  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }))
  );
});
`;

export function GET() {
  return new Response(SW, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "no-cache",
      "Service-Worker-Allowed": "/",
      "X-Robots-Tag": "noindex",
    },
  });
}
