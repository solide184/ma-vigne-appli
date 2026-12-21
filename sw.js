// Ma Vigne — garde l'écran de l'appli en cache pour l'ouvrir vite (aucune donnée en cache ici :
// les données passent par l'API, jamais par ce cache).
const VERSION = 'mv-12';
const FICHIERS = ['./', 'index.html', 'vigne.js', 'vigne.css', 'config.js', 'etiquette.js', 'carte.js',
  'carte/fond.jpg', 'carte/deco.webp', 'carte/lato900.ttf', 'icones/icone-192.png', 'icones/actualiser.jpg', 'icones/observations.jpg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FICHIERS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== VERSION).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // API Google : jamais en cache
  // réseau d'abord (pour avoir toujours la dernière version), cache si pas de réseau
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const c = r.clone(); caches.open(VERSION).then(x => x.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
