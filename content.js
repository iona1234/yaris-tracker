/* Yaris Trip — контент по требованию: фото Wikimedia Commons (или зеркала), кэш для офлайна (Cache API), загрузка региона. */
(function () {
  'use strict';
  const PK = window.YPACK || { points: [], extra: {}, regions: {}, sources: [], img: 'https://upload.wikimedia.org/wikipedia/commons/thumb/' };
  const BKEY = 'yaris-content-base', CN = 'yaris-img-v1';
  const DEF = PK.img || 'https://upload.wikimedia.org/wikipedia/commons/thumb/';
  const hasCache = () => typeof caches !== 'undefined' && window.isSecureContext !== false;
  const blobs = new Map();   // url → objectURL (для file:// без service worker)
  let cachedSet = null;      // Set url, что лежит в кэше
  // сайт приложения (GitHub Pages): там же лежит зеркало фото content/img/ (330 и 960 px)
  const SITE = 'https://iona1234.github.io/yaris-tracker/';
  const onSite = /^https?:/.test(location.protocol) && location.href.startsWith(SITE);
  const MIR = (onSite ? new URL('content/img/thumb/', location.href).href : SITE + 'content/img/thumb/');
  const base = (w) => (localStorage.getItem(BKEY) || '').trim() || ((w || 960) <= 960 && localStorage.getItem('yaris-mirror-off') !== '1' ? MIR : DEF);
  // f = "a/ab/File_name.jpg" (путь Commons); w = 330 | 960 | 1280 | 1920 (стандартные размеры миниатюр Commons)
  function url(f, w, ow) {
    if (!f) return ''; if (/^(data:|https?:|img\/)/.test(f)) return f;
    const em = window.YEMB && window.YEMB[f]; // полная офлайн-сборка: встроенные миниатюры
    if (em && ((w || 960) <= 330 || !navigator.onLine)) return em;
    const u = rawUrl(f, w, ow);
    return blobs.get(u) || u;
  }
  const page = (f) => 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(String(f).split('/').pop());
  async function loadIndex() {
    if (cachedSet || !hasCache()) return cachedSet || new Set();
    try { const c = await caches.open(CN); cachedSet = new Set((await c.keys()).map(r => r.url)); } catch (e) { cachedSet = new Set(); }
    return cachedSet;
  }
  // подменить src у <img data-f> на blob из кэша, если сети нет или мы на file:// (там нет SW)
  async function fix(root) {
    const imgs = Array.from((root || document).querySelectorAll('img[data-f]')); if (!imgs.length) return;
    if (window.YEMB && !navigator.onLine) imgs.forEach(im => { const e = window.YEMB[im.dataset.f]; if (e && im.src !== e) im.src = e; });
    if (!hasCache()) return;
    const set = await loadIndex(); const noSW = !(navigator.serviceWorker && navigator.serviceWorker.controller);
    if (!noSW && navigator.onLine) return;
    const c = await caches.open(CN);
    for (const im of imgs) {
      const u = rawUrl(im.dataset.f, +im.dataset.w || 960, +im.dataset.ow || 0); if (!set.has(u)) continue;
      if (blobs.has(u)) { im.src = blobs.get(u); continue; }
      try { const r = await c.match(u); if (r) { const ob = URL.createObjectURL(await r.blob()); blobs.set(u, ob); im.src = ob; } } catch (e) { }
    }
  }
  const rawenc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  // ow — ширина оригинала (если меньше запрошенной, Commons отдаёт только оригинал)
  function rawUrl(f, w, ow, b) { const parts = f.split('/'), raw = parts.pop(), name = rawenc(raw); w = w || 960; const B = b || base(w);
    if (ow && w >= ow) return B.replace(/thumb\/$/, '') + parts.join('/') + '/' + name;
    const tn = new TextEncoder().encode(raw).length > 160 ? 'thumbnail' + (raw.match(/\.[a-z0-9]+$/i) || ['.jpg'])[0].toLowerCase() : name;
    return B + parts.join('/') + '/' + name + '/' + w + 'px-' + tn; }
  // запасной путь: если зеркало недоступно — берём то же фото прямо с Wikimedia Commons
  const commons = (f, w, ow) => rawUrl(f, w, ow, DEF);
  // сохранить просмотренное фото в кэш (фоном), чтобы потом открывалось без сети
  async function keep(u) {
    if (!hasCache() || !navigator.onLine || !u || u.startsWith('blob:') || u.startsWith('data:')) return;
    const set = await loadIndex(); if (set.has(u)) return;
    try { const c = await caches.open(CN); const r = await fetch(u, { mode: 'cors' }); if (r.ok) { await c.put(u, r); set.add(u); } } catch (e) { }
  }
  // фото точки: [[f, автор, лицензия, примечание?], ...]
  function photos(p) { if (!p) return []; return p.ph || PK.extra[p.id] || []; }
  function stagePhotos(stageId, stageOf) {
    return PK.points.filter(p => (p.layer === 'view' || p.layer === 'sight' || p.layer === 'hot') && p.id[0] === 'c' && stageOf(p) === stageId).flatMap(p => (p.ph || []).slice(0, 2).map(x => ({ p, x })));
  }
  // скачать регион: все фото точек этапа (миниатюры + большие) — для офлайна
  async function download(list, onProgress) {
    if (!hasCache()) throw new Error('Браузер не поддерживает кэш (Cache API) в этом режиме');
    if (!navigator.onLine) throw new Error('Нет интернета');
    const set = await loadIndex(), c = await caches.open(CN); let done = 0, ok = 0, fail = 0, bytes = 0;
    const todo = Array.from(new Set(list)).filter(u => u && !set.has(u)); const total = todo.length;
    const worker = async () => { while (todo.length) { const u = todo.shift();
      try { const r = await fetch(u, { mode: 'cors' }); if (r.ok) { const b = await r.clone().blob(); bytes += b.size; await c.put(u, r); set.add(u); ok++; } else fail++; } catch (e) { fail++; }
      done++; onProgress && onProgress(done, total, bytes); } };
    await Promise.all([worker(), worker(), worker(), worker()]);
    return { ok, fail, total, bytes, already: list.length - total };
  }
  async function stats() {
    if (!hasCache()) return { n: 0, bytes: 0 };
    let bytes = 0; try { if (navigator.storage && navigator.storage.estimate) bytes = (await navigator.storage.estimate()).usage || 0; } catch (e) { }
    const set = await loadIndex(); return { n: set.size, bytes };
  }
  async function clear() { if (!hasCache()) return; await caches.delete(CN); cachedSet = new Set(); blobs.forEach(u => URL.revokeObjectURL(u)); blobs.clear(); }
  // удалённый контент-пакет (если задан базовый URL зеркала с pack.json) — новее встроенного?
  async function remotePack(force) {
    if (!navigator.onLine) return null;
    const urls = [];
    const b = (localStorage.getItem(BKEY) || '').trim();
    if (b) urls.push(b.replace(/img\/?$|thumb\/?$/, '') + (b.endsWith('pack.json') ? '' : (b.endsWith('/') ? '' : '/') + 'pack.json').replace(/\/pack\.jsonpack/, '/pack'));
    // всегда пробуем пакет с сайта приложения
    if (SITE) urls.push(SITE + 'content/pack.json');
    const seen = new Set();
    for (const u of urls) {
      const url = u.replace(/([^:]\/)+\//g, '$1/'); if (seen.has(url)) continue; seen.add(url);
      try { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) continue; const j = await r.json();
        if (j && j.points && j.points.length && (force || (j.built || '') >= (PK.built || ''))) return j; } catch (e) { }
    }
    return null;
  }
  function applyPack(j) { if (!j || !j.points) return false; Object.keys(PK).forEach(k => { if (!(k in j)) delete PK[k]; }); Object.assign(PK, j); window.YPACK = PK; try { localStorage.setItem('yaris-pack', JSON.stringify({ built: j.built, at: Date.now() })); } catch (e) { } return true; }
  try { const saved = JSON.parse(localStorage.getItem('yaris-pack') || 'null'); if (saved && saved.built && saved.built > (PK.built || '')) { /* метаданные; полный пакет слишком большой для LS — берём с сайта при updatePack */ } } catch (e) { }
  function keepHi(im) {
    if (!im || !im.dataset || !im.dataset.f || !navigator.onLine) return;
    keep(rawUrl(im.dataset.f, Math.max(+im.dataset.w || 960, 1600), +im.dataset.ow || 0));
  }
  if (typeof document !== 'undefined') document.addEventListener('load', ev => { const im = ev.target; if (im && im.tagName === 'IMG' && im.dataset && im.dataset.f) keepHi(im); }, true);
  window.YCON = { url, rawUrl, commons, SITE, MIR, page, fix, keep, keepHi, photos, stagePhotos, download, stats, clear, remotePack, applyPack, get base() { return base(960); }, setBase(v) { if (v) localStorage.setItem(BKEY, v.trim()); else localStorage.removeItem(BKEY); cachedSet = null; }, DEF, CN, pack: PK };
})();
