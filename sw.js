/* Yaris Trip service worker: оболочка — cache-first, тайлы/шрифты — stale-while-revalidate */
const V = 'yaris-v6-9cee73a24c';
const SHELL = ['./', './index.html', './styles.css', './data.js', './road.js', './photos.js', './data/pois.js', './vendor/leaflet.markercluster.js', './vendor/markercluster.css', './charts.js', './data/pack.js', './data/photos2gis.js', './sound.js', './content.js', './cloud.js', './data/poi-media.js', './app.js', './vendor/leaflet.js', './vendor/leaflet.css', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png',
  './fonts/caveat-cyrillic.woff2', './fonts/fonts.css', './fonts/manrope-cyrillic.woff2', './fonts/manrope-latin.woff2', './fonts/unbounded-cyrillic.woff2', './fonts/unbounded-latin.woff2',
  './img/car.webp', './img/sc-baikal-w.webp', './img/sc-baikal.webp', './img/sc-biro.webp', './img/sc-blag.webp', './img/sc-brn.webp', './img/sc-chita.webp', './img/sc-irk.webp', './img/sc-kem.webp', './img/sc-khab.webp', './img/sc-kras.webp', './img/sc-uude.webp', './img/sc-vlad-n.webp', './img/sc-vlad.webp'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('yaris-') && k !== V && k !== 'yaris-tiles' && k !== 'yaris-img-v1').map(k => caches.delete(k)))).then(() => self.clients.claim())); });
async function trim(cache, max) { const keys = await cache.keys(); for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]); }
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (/supabase|cbr-xml-daily|project-osrm|textdb\.dev|nominatim/.test(u.host)) return; // данные — только сеть
  if (/(upload|thumb)\.wikimedia\.org$/.test(u.host)) { // фото мест: кэш навсегда (тот же кэш, что и кнопка «Скачать»)
    e.respondWith(caches.open('yaris-img-v1').then(async c => { const hit = await c.match(e.request.url); if (hit) return hit;
      try { const r = await fetch(e.request.url, { mode: 'cors' }); if (r.ok) c.put(e.request.url, r.clone()); return r; } catch (er) { return fetch(e.request); } }));
    return;
  }
  if (/tile\.openstreetmap\.org|arcgisonline\.com|fonts\.(googleapis|gstatic)\.com/.test(u.host)) {
    e.respondWith(caches.open('yaris-tiles').then(async c => { const hit = await c.match(e.request);
      const net = fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') { c.put(e.request, r.clone()); trim(c, 1500); } return r; }).catch(() => hit);
      return hit || net; }));
    return;
  }
  if (u.origin === location.origin && /\/content\/img\//.test(u.pathname)) { // зеркало фото мест — в общий кэш фото
    e.respondWith(caches.open('yaris-img-v1').then(async c => { const hit = await c.match(e.request.url); if (hit) return hit; const r = await fetch(e.request); if (r.ok) c.put(e.request.url, r.clone()); return r; }));
    return;
  }
  if (u.origin === location.origin && /\.html$/.test(u.pathname) && !/index\.html$/.test(u.pathname)) return; // файлы для скачивания — только сеть
  if (u.origin === location.origin) {
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(r => { const cp = r.clone(); caches.open(V).then(c => c.put(e.request, cp)); return r; }).catch(() => caches.match('./index.html'))));
  }
});
