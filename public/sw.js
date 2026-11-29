// Only cache the install shell; game/auth/API requests always use the network.
//
// v3 é uma migração única: quando o navegador atualiza este service worker,
// ele recarrega uma vez os clientes controlados para que saiam do bundle
// antigo (3 s de heartbeat). A flag em Cache Storage evita loop.
const SHELL = "poke-emerald-shell-v3";
const MIGRATION_FLAG = "poke-emerald-client-v3-migrated";
const SHELL_FILES = ["/offline.html", "/idle-mon-icon.png", "/idle-mon-icon-192.png"];

self.addEventListener("install", (event) => {
  if (["localhost", "127.0.0.1"].includes(self.location.hostname)) {
    event.waitUntil(self.skipWaiting());
    return;
  }
  event.waitUntil(caches.open(SHELL).then((cache) => cache.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  if (["localhost", "127.0.0.1"].includes(self.location.hostname)) {
    event.waitUntil(Promise.all([
      self.registration.unregister(),
      caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith("idle-mon-shell-") || key.startsWith("poke-emerald-shell-")).map((key) => caches.delete(key)))),
    ]));
    return;
  }
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => (key.startsWith("idle-mon-shell-") || key.startsWith("poke-emerald-shell-")) && key !== SHELL)
      .map((key) => caches.delete(key)));
    await self.clients.claim();

    // Migração única para o bundle novo. Só roda se a flag ainda não existe.
    if (await caches.has(MIGRATION_FLAG)) return;
    await caches.open(MIGRATION_FLAG).then((cache) => cache.put("/migrated", new Response("1")));
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: false });
    await Promise.all(clients.map((client) => client.navigate(client.url).catch(() => null)));
  })());
});

self.addEventListener("fetch", (event) => {
  if (["localhost", "127.0.0.1"].includes(self.location.hostname)) return;
  if (SHELL_FILES.includes(new URL(event.request.url).pathname) && event.request.method === "GET") {
    event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request)));
    return;
  }
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request).catch(() => caches.match("/offline.html")));
});
