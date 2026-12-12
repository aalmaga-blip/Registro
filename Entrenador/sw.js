// App del registro del atleta (v59: avisos en el móvil). La página (index.html) se pide primero a la red, sin la caché del navegador,
// para que una versión nueva se vea en cuanto se abre; sin conexión, o si la red tarda más de 4 s, se usa la guardada.
// Iconos y manifiesto: los guardados, y se actualizan en segundo plano. Los datos van siempre por la red.
var CACHE = 'registro-v7';   // v62: icono de la barra de notificaciones (badge-96.png)
var FICHEROS = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'badge-96.png'];
var ESPERA = 4000;
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(FICHEROS.map(function (f) { return c.add(new Request(f, { cache: 'reload' })).catch(function () {}); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE && k.indexOf('registro-') === 0; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
function esPagina(req, u) {
  return req.mode === 'navigate' || /\/$|\.html$/.test(u.pathname);
}
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  if (esPagina(e.request, u)) {   // primero la red (sin caché del navegador); si falla o tarda, la guardada
    e.respondWith(caches.open(CACHE).then(function (c) {
      var red = fetch(u.href, { cache: 'no-cache', credentials: 'same-origin' }).then(function (r) {
        if (r && r.ok) { c.put(e.request, r.clone()); c.put('index.html', r.clone()); }
        return r;
      });
      var guardada = function () { return c.match(e.request, { ignoreSearch: true }).then(function (g) { return g || c.match('index.html'); }); };
      var tarde = new Promise(function (ok) { setTimeout(ok, ESPERA); }).then(guardada);
      return Promise.race([red.catch(guardada), tarde.then(function (g) { return g || red; })]).then(function (r) {
        return r || red.catch(guardada);
      });
    }));
    return;
  }
  e.respondWith(caches.open(CACHE).then(function (c) {   // el resto: el guardado y se actualiza en segundo plano
    return c.match(e.request, { ignoreSearch: true }).then(function (guardada) {
      var red = fetch(e.request).then(function (r) {
        if (r && r.ok) c.put(e.request, r.clone());
        return r;
      }).catch(function () { return guardada; });
      return guardada || red;
    });
  }));
});

// v59: avisos. El aviso llega vacío: se pide el título y el texto a la hoja (reg.aviso) con el enlace que guarda la app
// en la caché «cfg-registro»; si no contesta en 6 s, se enseña uno genérico.
self.addEventListener('push', function (e) {
  var generico = { titulo: 'Entrenamiento', texto: 'Tienes novedades en tu registro.', dia: null };
  var pedir = caches.open('cfg-registro').then(function (c) { return c.match('cfg'); }).then(function (r) { return r ? r.json() : null; })
    .then(function (cfg) {
      if (!cfg || !cfg.exec) return null;
      return fetch(cfg.exec, { method: 'POST', body: JSON.stringify({ a: 'reg.aviso', k: cfg.k }) })
        .then(function (r) { return r.json(); }).then(function (j) { return j && j.ok ? j.r : null; });
    }).catch(function () { return null; });
  var tarde = new Promise(function (ok) { setTimeout(function () { ok(null); }, 6000); });
  e.waitUntil(Promise.race([pedir, tarde]).then(function (m) {
    m = m || generico;
    return self.registration.showNotification(m.titulo || generico.titulo, {
      body: m.texto || generico.texto, icon: 'icon-192.png', badge: 'badge-96.png', tag: 'registro',
      renotify: true, data: { dia: m.dia || null }
    });
  }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var dia = e.notification.data && e.notification.data.dia;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) {
    for (var i = 0; i < cs.length; i++) {
      if (cs[i].url.indexOf(self.registration.scope) === 0 && 'focus' in cs[i]) {
        if (dia) cs[i].postMessage({ dia: dia });
        return cs[i].focus();
      }
    }
    return self.clients.openWindow('./' + (dia ? '?dia=' + dia : ''));
  }));
});
