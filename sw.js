// Service worker de Akira Motors: permite instalar la web como app.
// Siempre prioriza la red (para no mostrar precios ni código viejos). El caché solo se usa sin internet.
// El panel, la API y Firebase nunca se guardan en caché.
var VERSION = 'akira-v2';
var SHELL = ['/offline.html', '/assets/icons/icon-192.png'];

// Se guarda una copia limpia: algunos servidores redirigen /offline.html a /offline
function guardar(c, url) {
  return fetch(url).then(function (r) {
    if (!r.ok) throw new Error(url);
    return r.blob().then(function (b) { return c.put(url, new Response(b, { headers: r.headers })); });
  });
}

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return Promise.all(SHELL.map(function (u) { return guardar(c, u); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;
  var path = url.pathname;
  if (path.indexOf('/api/') === 0 || path.indexOf('/p/') === 0) return;
  var isAdmin = path === '/admin' || path === '/admin.html' || path.indexOf('/assets/js/admin/') === 0;
  if (isAdmin) {
    if (req.mode === 'navigate') {
      e.respondWith(fetch(req).catch(function () { return caches.match('/offline.html'); }));
    }
    return;
  }
  e.respondWith(
    fetch(req).then(function (res) {
      if (res && res.status === 200 && res.type === 'basic' && !res.redirected) {
        var copy = res.clone();
        caches.open(VERSION).then(function (c) { c.put(req, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(req).then(function (hit) {
        return hit || (req.mode === 'navigate' ? caches.match('/offline.html') : Response.error());
      });
    })
  );
});
