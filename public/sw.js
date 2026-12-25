// Keeps the last pages you read, so the site still opens without a connection.
const CACHE = "desk-1";
const KEEP = 60;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/", "/work", "/writing"])).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function save(req, res) {
  if (!res.ok || res.type !== "basic") return;
  const c = await caches.open(CACHE);
  await c.put(req, res);
  const keys = await c.keys();
  const extra = keys.filter((k) => !["/", "/work", "/writing"].includes(new URL(k.url).pathname));
  for (const k of extra.slice(0, Math.max(0, extra.length - KEEP))) await c.delete(k);
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (/^\/(admin|api|x\/(like|view|letter|search))/.test(url.pathname) || url.searchParams.has("_rsc")) return;

  if (e.request.mode === "navigate") {
    // Pages: always the newest when online, the saved copy when not.
    e.respondWith(
      fetch(e.request)
        .then((r) => (e.waitUntil(save(e.request, r.clone())), r))
        .catch(async () => (await caches.match(e.request, { ignoreSearch: true })) ?? (await caches.match("/")) ?? Response.error()),
    );
  } else if (/^\/(_next\/static|desk|x\/media)\//.test(url.pathname) || url.pathname === "/desk.wasm") {
    // Files: the saved copy at once. Desk files are refreshed quietly behind it.
    e.respondWith(
      caches.match(e.request).then((hit) => {
        const get = () => fetch(e.request).then((r) => (e.waitUntil(save(e.request, r.clone())), r));
        if (!hit) return get();
        if (!url.pathname.startsWith("/_next/")) e.waitUntil(get().catch(() => {}));
        return hit;
      }),
    );
  }
});
