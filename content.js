/* Yaris Trip — фото со своего зеркала (content/img), кэш для офлайна. Размеры только 330 и 960, без Wikimedia в обычной загрузке. */
(function () {
  'use strict';
  const PK = window.YPACK || { points: [], extra: {}, regions: {}, sources: [], img: 'https://upload.wikimedia.org/wikipedia/commons/thumb/' };
  const BKEY = 'yaris-content-base', CN = 'yaris-img-v1';
  const DEF = 'https://upload.wikimedia.org/wikipedia/commons/thumb/';
  const SITE = 'https://iona1234.github.io/yaris-tracker/';
  const hasCache = () => typeof caches !== 'undefined' && window.isSecureContext !== false;
  const blobs = new Map();
  let cachedSet = null;

  function pickW(w) { return (w || 960) <= 400 ? 330 : 960; }
  function mirrorBase() {
    const custom = (localStorage.getItem(BKEY) || '').trim();
    if (custom) return custom.replace(/\/?$/, '/');
    try { return new URL('content/img/thumb/', location.href).href; } catch (e) { return SITE + 'content/img/thumb/'; }
  }
  const page = (f) => 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(String(f).split('/').pop());
  const rawenc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());

  function rawUrl(f, w, ow, b) {
    if (!f) return '';
    if (/^(data:|https?:|blob:|img\/)/.test(f)) return f;
    w = pickW(w);
    const parts = f.split('/'), raw = parts.pop(), name = rawenc(raw);
    const tn = new TextEncoder().encode(raw).length > 160 ? 'thumbnail' + (raw.match(/\.[a-z0-9]+$/i) || ['.jpg'])[0].toLowerCase() : name;
    const B = b || mirrorBase();
    return B + parts.join('/') + '/' + name + '/' + w + 'px-' + tn;
  }
  function url(f, w, ow) {
    if (!f) return '';
    if (/^(data:|https?:|blob:|img\/)/.test(f)) return f;
    const em = window.YEMB && window.YEMB[f];
    if (em && (pickW(w) <= 330 || !navigator.onLine)) return em;
    const u = rawUrl(f, w, ow);
    return blobs.get(u) || u;
  }
  const commons = (f, w, ow) => rawUrl(f, pickW(w), ow, DEF);

  async function loadIndex() {
    if (cachedSet || !hasCache()) return cachedSet || new Set();
    try { const c = await caches.open(CN); cachedSet = new Set((await c.keys()).map(r => r.url)); } catch (e) { cachedSet = new Set(); }
    return cachedSet;
  }
  async function fix(root) {
    const imgs = Array.from((root || document).querySelectorAll('img[data-f]')); if (!imgs.length) return;
    imgs.forEach(im => { if (im.loading === 'lazy' && im.closest('#map-info,.map-info,.lightbox,#lightbox,.pp,.mi-hero')) im.loading = 'eager'; });
    if (window.YEMB && !navigator.onLine) imgs.forEach(im => { const e = window.YEMB[im.dataset.f]; if (e && im.src !== e) im.src = e; });
    if (!hasCache()) return;
    const set = await loadIndex(); const noSW = !(navigator.serviceWorker && navigator.serviceWorker.controller);
    if (!noSW && navigator.onLine) return;
    const c = await caches.open(CN);
    for (const im of imgs) {
      const u = rawUrl(im.dataset.f, +im.dataset.w || 960, +im.dataset.ow || 0); if (!set.has(u) && !blobs.has(u)) continue;
      if (blobs.has(u)) { im.src = blobs.get(u); continue; }
      try { const r = await c.match(u); if (r) { const ob = URL.createObjectURL(await r.blob()); blobs.set(u, ob); im.src = ob; } } catch (e) { }
    }
  }
  function fb(im) {
    if (!im || !im.dataset || !im.dataset.f) return;
    const step = +(im.dataset.fb || 0);
    const f = im.dataset.f, ow = +im.dataset.ow || 0;
    im.dataset.fb = String(step + 1);
    if (step === 0) { im.src = rawUrl(f, 960, ow); return; }
    if (step === 1) { im.src = rawUrl(f, 960, ow, SITE + 'content/img/thumb/'); return; }
    if (step === 2 && !is2g(f)) { im.src = commons(f, 960, ow); return; }
    if (im.parentNode) im.parentNode.classList.add('na');
  }
  async function keep(u) {
    if (!hasCache() || !navigator.onLine || !u || /^(blob:|data:)/.test(u)) return;
    const set = await loadIndex(); if (set.has(u)) return;
    try { const c = await caches.open(CN); const r = await fetch(u, { mode: 'cors' }); if (r.ok) { await c.put(u, r); set.add(u); } } catch (e) { }
  }
  // фото карточки места — только то, что собрано для ЭТОЙ точки (2ГИС + свои уникальные снимки); общих «окрестных» фото больше нет
  function photos(p) { if (!p) return []; const g = window.Y2GIS && window.Y2GIS.items && window.Y2GIS.items[p.id]; return g && g.ph ? g.ph : []; }
  const is2g = (f) => /^2gis\//.test(f || '');
  function credit(x) { return is2g(x && x[0]) ? { t: '2ГИС', u: x[5] || 'https://2gis.ru/' } : { t: 'Wikimedia Commons', u: page(x && x[0]) }; }
  function stagePhotos(stageId, stageOf) {
    return PK.points.filter(p => (p.layer === 'view' || p.layer === 'sight' || p.layer === 'hot') && p.id[0] === 'c' && stageOf(p) === stageId).flatMap(p => (p.ph || []).slice(0, 2).map(x => ({ p, x })));
  }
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
  async function remotePack(force) {
    if (!navigator.onLine) return null;
    const urls = [];
    const b = (localStorage.getItem(BKEY) || '').trim();
    if (b) urls.push(b.replace(/img\/?$|thumb\/?$/, '') + (b.endsWith('pack.json') ? '' : (b.endsWith('/') ? '' : '/') + 'pack.json').replace(/\/pack\.jsonpack/, '/pack'));
    if (SITE) urls.push(SITE + 'content/pack.json');
    try { urls.push(new URL('content/pack.json', location.href).href); } catch (e) { }
    const seen = new Set();
    for (const u of urls) {
      const url = u.replace(/([^:]\/)+\//g, '$1/'); if (seen.has(url)) continue; seen.add(url);
      try { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) continue; const j = await r.json();
        if (j && j.points && j.points.length && (force || (j.built || '') >= (PK.built || ''))) return j; } catch (e) { }
    }
    return null;
  }
  function applyPack(j) { if (!j || !j.points) return false; Object.keys(PK).forEach(k => { if (!(k in j)) delete PK[k]; }); Object.assign(PK, j); window.YPACK = PK; try { localStorage.setItem('yaris-pack', JSON.stringify({ built: j.built, at: Date.now() })); } catch (e) { } return true; }
  function keepHi(im) {
    if (!im || !im.dataset || !im.dataset.f || !navigator.onLine) return;
    keep(rawUrl(im.dataset.f, 960, +im.dataset.ow || 0));
  }
  if (typeof document !== 'undefined') document.addEventListener('load', ev => { const im = ev.target; if (im && im.tagName === 'IMG' && im.dataset && im.dataset.f) keepHi(im); }, true);
  window.YCON = { credit, is2g, url, rawUrl, commons, fb, SITE, get MIR() { return mirrorBase(); }, page, fix, keep, keepHi, photos, stagePhotos, download, stats, clear, remotePack, applyPack, get base() { return mirrorBase(); }, setBase(v) { if (v) localStorage.setItem(BKEY, v.trim()); else localStorage.removeItem(BKEY); cachedSet = null; }, DEF, CN, pack: PK, pickW };
})();
