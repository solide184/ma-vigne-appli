// Ma Vigne — garde l'écran de l'appli en cache pour l'ouvrir vite (aucune donnée en cache ici :
// les données passent par l'API, jamais par ce cache).
const VERSION = 'mv-17';
const FICHIERS = ['./', 'index.html', 'vigne.js', 'vigne.css', 'config.js', 'etiquette.js', 'carte.js',
  'carte/fond.jpg', 'carte/deco.webp', 'carte/lato900.ttf', 'icones/icone-192.png', 'icones/actualiser.jpg', 'icones/observations.jpg',
  'images/deplacement.webp', 'images/1f774583ed.jpg', 'images/298aebae15.webp', 'images/3dd6317396.jpg', 'images/65bc3bada3.webp', 'images/760c43bde3.jpg', 'images/85f3738452.jpg', 'images/86534ea7a1.jpg', 'images/8b18b7da57.jpg', 'images/8c689753ad.webp', 'images/a35496e69d.jpg', 'images/a74c42c351.jpg', 'images/b84013cece.jpg', 'images/f2ee2da9f2.webp'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FICHIERS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== VERSION).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // API Google : jamais en cache
  // réseau d'abord (pour avoir toujours la dernière version), cache si pas de réseau
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const c = r.clone(); caches.open(VERSION).then(x => x.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
