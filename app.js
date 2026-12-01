/* Yaris Trip — логика приложения */
(function () {
  'use strict';
  const D = window.YD, C = window.YC, PH = window.YPH || { cars: {}, scenes: {}, credits: [] }, PDB = window.YD_POIS || { layers: {}, points: [], sources: [] };
  const PK = window.YPACK || { points: [], extra: {}, regions: {}, sources: [], videos: [] }, YCON = window.YCON, YCLOUD = window.YCLOUD;
  const YS = window.YS || { tap() { }, soft() { }, hello() { }, chime() { }, ok() { }, err() { }, pin() { }, whoosh() { }, toggle() { return false; }, muted: true };
  const KEY = 'yaris-trip-v2', SKEY = 'yaris-trip-sync', CKEY = 'yaris-trip-cache';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const now = () => Date.now();
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/-/g, '').slice(0, 16);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
  const rub = (v) => C.fmt(Math.round(v)) + ' ₽';
  const fmt1 = (v) => (Math.round(v * 10) / 10).toLocaleString('ru-RU');
  const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const dshort = (s) => s ? new Date(s + 'T12:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) : '';
  const dlong = (s) => s ? new Date(s + 'T12:00').toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const live = (a) => a.filter(x => !x.deleted);

  // ---------- состояние ----------
  let sync = Object.assign({ provider: 'github', repo: (window.YCLOUD && YCLOUD.DEF_REPO) || 'iona1234/yaris-tracker-data', file: 'trip.json', device: 'Мой телефон', auto: true, last: 0, error: '', track: false, bytes: 0, sha: '' }, safeJSON(localStorage.getItem(SKEY)) || {});
  sync.provider = 'github';
  const DEF_PASS = '128500', PKEY = 'yaris-pass-hash', PATKEY = 'yaris-gh-pat';
  const tripPass = () => sessionStorage.getItem('yaris-pass') || '';
  const patGet = () => localStorage.getItem(PATKEY) || '';
  const patSet = (v) => { v = (v || '').trim(); if (v) localStorage.setItem(PATKEY, v); else localStorage.removeItem(PATKEY); };
  async function passHash(p) { return (YCLOUD && YCLOUD.sha256hex) ? YCLOUD.sha256hex(p) : p; }
  async function passMatches(p) { const h = localStorage.getItem(PKEY); if (!h) return p === DEF_PASS; return (await passHash(p)) === h; }
  let cache = safeJSON(localStorage.getItem(CKEY)) || {};
  function safeJSON(s) { try { return JSON.parse(s); } catch (e) { return null; } }
  const seedMeta = (o) => Object.assign({ createdAt: 0, updatedAt: 0, by: 'seed' }, o);
  function freshState() {
    return {
      schema: 3,
      settings: seedMeta({ id: 'settings', budget: 2000000, rates: Object.assign({}, D.RATES), themeMode: 'auto', placeTheme: true, place: '', fxFee: 2, demoDone: [],
        car: { name: 'Toyota Yaris Cross', grade: 'Z Adventure', fuel: 'Гибрид', drive: 'Передний (2WD)', year: 2024, month: 3, chassis: 'MXPJ10', lot: '', auction: '', score: '', vin: '', odo: 0, color: '2TB', options: 'Advanced Park, панорамная камера, мониторинг слепых зон' } }),
      categories: D.CATEGORIES.map(c => seedMeta(Object.assign({}, c))),
      expenses: [], fuel: [], service: [],
      stages: D.STAGES.map((s, i) => seedMeta(Object.assign({ order: i, done: false, date: '', notes: '' }, s))),
      pois: [], track: [], diary: [],
      reminders: D.REMINDERS.map(r => seedMeta(Object.assign({}, r)))
    };
  }
  const KIND2LAYER = { fuel: 'fuel', food: 'food', hotel: 'sleep', view: 'view', nature: 'view', culture: 'sight', museum: 'sight', fun: 'sight', other: 'user' };
  const COLL = ['categories', 'expenses', 'fuel', 'service', 'stages', 'pois', 'reminders', 'track', 'diary'];
  let state = normalize(safeJSON(localStorage.getItem(KEY)));
  function normalize(s) {
    const f = freshState();
    if (!s || (s.schema !== 2 && s.schema !== 3)) return f;
    if (s.schema === 2) { // миграция v1 → v2: встроенные места теперь в data/pois.js; в состоянии остаются только свои/изменённые
      s.schema = 3; s.pois = (s.pois || []).filter(p => !(p.by === 'seed' && !p.updatedAt));
      (s.pois || []).forEach(p => { if (!p.layer) p.layer = KIND2LAYER[p.kind] || 'user'; });
    }
    s.settings = Object.assign({}, f.settings, s.settings || {}); s.settings.car = Object.assign({}, f.settings.car, s.settings.car || {});
    s.settings.rates = Object.assign({}, f.settings.rates, s.settings.rates || {});
    COLL.forEach(k => { if (!Array.isArray(s[k])) s[k] = f[k]; });
    // новые сид-записи (после обновления приложения)
    // сид-этапы без правок пользователя обновляем из новой версии (например, км Благовещенск → Чита по Р-297)
    s.stages.forEach(x => { if (!x.updatedAt) { const d = D.STAGES.find(y => y.id === x.id); if (d) Object.assign(x, { km: d.km, lat: d.lat, lng: d.lng, desc: d.desc, food: d.food, theme: d.theme }); } });
    ['categories', 'stages', 'reminders'].forEach(k => { const ids = new Set(s[k].map(x => x.id)); f[k].forEach(x => { if (!ids.has(x.id)) s[k].push(x); }); });
    return s;
  }
  function touch(o) { o.updatedAt = now(); o.by = sync.device; if (!o.createdAt) o.createdAt = o.updatedAt; return o; }
  function upsert(coll, obj) { const a = state[coll]; const i = a.findIndex(x => x.id === obj.id); touch(obj); if (i >= 0) a[i] = Object.assign(a[i], obj); else { obj.id = obj.id || uid(); a.push(obj); } return obj; }
  function persist(skipSync) {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { toast('Не удалось сохранить: память браузера заполнена'); }
    if (!skipSync) scheduleSync();
  }
  function commit(msg) { persist(); render(); if (msg) toast(msg); }

  // слияние (LWW по каждой записи)
  function merge(a, b) {
    if (!b || (b.schema !== 2 && b.schema !== 3)) return a;
    if (b.schema === 2) b = normalize(JSON.parse(JSON.stringify(b)));
    const out = { schema: 3 };
    out.settings = (b.settings && (b.settings.updatedAt || 0) > (a.settings.updatedAt || 0)) ? b.settings : a.settings;
    COLL.forEach(k => {
      const m = new Map(); (a[k] || []).forEach(x => m.set(x.id, x));
      (b[k] || []).forEach(x => { const y = m.get(x.id); if (!y || (x.updatedAt || 0) > (y.updatedAt || 0)) m.set(x.id, x); });
      out[k] = Array.from(m.values());
    });
    return normalize(out);
  }

  // ---------- вычисления ----------
  const cats = () => live(state.categories).sort((a, b) => (a.order || 0) - (b.order || 0));
  const catById = (id) => state.categories.find(c => c.id === id) || { id, name: id, icon: '•', group: 'trip' };
  const rate = (cur) => cur === 'RUB' ? 1 : (state.settings.rates[cur] || 0);
  const palette = ['#e8505b', '#2fb3a0', '#f2a93b', '#6c63d9', '#18a0c8', '#d9822b', '#3e9b5f', '#b5543a', '#c94f9b', '#7d8ea3', '#9ccc3c', '#ff7a59', '#4062bb', '#a17a4f', '#00a6a6', '#e0b13a', '#8e5bd0', '#5a7d2a', '#cc3f3f', '#3fa7cc', '#c7a03c', '#7a4fcc', '#999'];
  const catColor = (id) => { const c = catById(id); return c.color || palette[(D.CATEGORIES.findIndex(x => x.id === id) + 23) % palette.length] || '#888'; };
  function spends() {
    const out = [];
    live(state.expenses).forEach(e => out.push({ id: e.id, src: 'exp', date: e.date, cat: e.cat, rub: e.rub || 0, desc: e.desc, place: e.place, cur: e.cur, amount: e.amount, demo: e.demo, stage: e.stage, geo: e.geo }));
    live(state.fuel).forEach(f => out.push({ id: f.id, src: 'fuel', date: f.date, cat: 'fuel', rub: f.total || 0, desc: `${fmt1(f.liters)} л${f.full ? ' · полный бак' : ''}`, place: f.station, cur: 'RUB', amount: f.total, demo: f.demo, stage: f.stage, geo: f.geo }));
    live(state.service).filter(s => s.cost > 0).forEach(s => out.push({ id: s.id, src: 'service', date: s.date, cat: s.kind === 'wash' ? 'wash' : 'to', rub: s.cost, desc: s.desc || remName(s.kind), place: (s.geo && s.geo.name) || '', cur: 'RUB', amount: s.cost, demo: s.demo, geo: s.geo, stage: s.stage }));
    return out.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }
  const remName = (k) => (state.reminders.find(r => r.id === k) || {}).name || ({ wash: 'Мойка', fluids: 'Омывайка, жидкости' }[k] || 'Обслуживание');
  function totals() {
    const sp = spends(); const byCat = {}, byGroup = { import: 0, trip: 0, service: 0 }; let all = 0;
    sp.forEach(s => { byCat[s.cat] = (byCat[s.cat] || 0) + s.rub; const g = catById(s.cat).group || 'trip'; byGroup[g] = (byGroup[g] || 0) + s.rub; all += s.rub; });
    const planGroup = { import: 0, trip: 0, service: 0 }; let planAll = 0;
    cats().forEach(c => { planGroup[c.group] = (planGroup[c.group] || 0) + (c.plan || 0); planAll += c.plan || 0; });
    return { sp, byCat, byGroup, all, planGroup, planAll };
  }
  function fuelStats() {
    const F = live(state.fuel).slice().sort((a, b) => (a.odo - b.odo) || (a.date || '').localeCompare(b.date || ''));
    const per = {}; const windows = []; let anchor = null, bankL = 0, bankC = 0;
    F.forEach(f => {
      if (!anchor) { if (f.full) anchor = f; return; }
      bankL += f.liters; bankC += f.total;
      if (f.full) { const dist = f.odo - anchor.odo; if (dist > 0) { const cons = bankL / dist * 100; if (cons > 1 && cons < 40) { windows.push({ date: f.date, dist, liters: bankL, cost: bankC, cons, odo: f.odo }); per[f.id] = cons; } } anchor = f; bankL = 0; bankC = 0; }
    });
    const sd = windows.reduce((a, w) => a + w.dist, 0), sl = windows.reduce((a, w) => a + w.liters, 0), sc = windows.reduce((a, w) => a + w.cost, 0);
    const liters = F.reduce((a, f) => a + f.liters, 0), cost = F.reduce((a, f) => a + f.total, 0);
    const dist = F.length > 1 ? F[F.length - 1].odo - F[0].odo : 0;
    const avgPrice = liters ? cost / liters : 0;
    return { F, per, windows, avg: sd ? sl / sd * 100 : 0, perKm: sd ? sc / sd : (dist ? cost / dist : 0), dist, liters, cost, avgPrice, last: F[F.length - 1] };
  }
  function currentOdo() { return Math.max(num(state.settings.car.odo), ...live(state.fuel).map(f => f.odo || 0), ...live(state.service).map(s => s.odo || 0), 0); }
  function passDate() { const c = state.settings.car; if (!c.year || !c.month) return null; return new Date(+c.year + 3, +c.month - 1, 16); }
  const stagesSorted = () => live(state.stages).sort((a, b) => a.order - b.order);
  function routeKm() { const st = stagesSorted(); const total = st.reduce((a, s) => a + num(s.km), 0); let done = 0; st.forEach(s => { if (s.done) done += num(s.km); }); return { total, done, next: st.find(s => !s.done) }; }
  const color = () => D.COLORS.find(c => c.id === state.settings.car.color) || D.COLORS[0];

  // ---------- места: встроенная база (data/pois.js) + свои ----------
  const LAYERS = Object.assign({}, PDB.layers, { serv: { name: 'Сервис: оклейка, шиномонтаж', short: 'Сервис', icon: '🔧', color: '#64748b' }, user: { name: 'Мои места', short: 'Мои', icon: '📍', color: '#e8505b' } });
  const OVER = { spend: { name: 'Мои траты и заправки', short: 'Мои траты', icon: '💸', color: '#f59e0b' }, track: { name: 'Трек и чек-ины', short: 'Трек', icon: '🛰️', color: '#22d3ee' } };
  const LORDER = Object.keys(LAYERS);
  let poiCache = null, poiSig = '';
  function allPois() {
    const sig = state.pois.length + ':' + state.pois.reduce((a, p) => Math.max(a, p.updatedAt || 0), 0);
    if (poiCache && sig === poiSig) return poiCache;
    const over = new Map(state.pois.map(p => [p.id, p])), ids = new Set();
    const out = PDB.points.concat(PK.points.map(p => Object.assign({ pk: 1 }, p))).map(p => { ids.add(p.id); const o = over.get(p.id); return o ? Object.assign({}, p, { visited: o.visited, deleted: o.deleted, builtin: true }) : Object.assign({ builtin: true }, p); });
    state.pois.forEach(p => { if (ids.has(p.id)) return; const q = Object.assign({}, p); q.layer = q.layer || KIND2LAYER[q.kind] || 'user'; out.push(q); });
    poiCache = out.filter(p => !p.deleted && isFinite(p.lat) && isFinite(p.lng)); poiSig = sig;
    const media = (window.YMEDIA && window.YMEDIA.items) || {};
    poiCache.forEach(p => {
      if (p.km == null) { try { const r = onRoad(p.lat, p.lng); p.km = Math.round(r.km); p.off = r.off; } catch (e) { p.km = 0; } }
      const m = media[p.id];
      if (m) { if ((!p.ph || !p.ph.length) && m.ph) p.ph = m.ph; if (!p.what && m.what) p.what = m.what; if (m.src) p.phSrc = m.src; }
    });
    return poiCache;
  }
  const poiById = (id) => allPois().find(p => p.id === id);
  function stageOfKm(km) { const sk = stageKms(); if (!sk.length) return null; const x = +km; if (!isFinite(x)) return sk[0].s.id; for (let i = 0; i < sk.length - 1; i++) if (x < sk[i + 1].km) return sk[i].s.id; return sk[sk.length - 1].s.id; }
  const poiStage = (p) => {
    const sk = stageKms();
    if (isFinite(p.lat) && isFinite(p.lng) && sk.length) {
      let best = null, bd = 40;
      sk.forEach(x => { const d = hav(p.lat, p.lng, x.s.lat, x.s.lng); if (d < bd) { bd = d; best = x; } });
      if (best) return best.s.id;
    }
    if (p.km != null && isFinite(p.km)) return stageOfKm(p.km);
    return p.stage || (sk[0] && sk[0].s.id);
  };
  const layerOn = (k) => !cache.layers || cache.layers[k] !== false;
  const srcLinks = (p) => (p.src || []).map(i => (p.pk ? PK.sources : PDB.sources)[i]).filter(Boolean).map(x => { const u = p.osm && /openstreetmap\.org\/$/.test(x.u) ? `https://www.openstreetmap.org/${{ n: 'node', w: 'way', r: 'relation' }[p.osm[0]]}/${p.osm.slice(1)}` : x.u; return `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(x.n)}</a>`; }).join(', ');
  const phOf = (p) => (YCON ? YCON.photos(p) : []);
  const imgTag = (x, w, alt, cls) => {
    if (!YCON || !x || !x[0]) return '';
    const src = YCON.url(x[0], w, x[4]), u960 = YCON.url(x[0], 960, x[4]), u1600 = YCON.url(x[0], 1600, x[4]), u2048 = YCON.url(x[0], 2048, x[4]);
    const srcset = w >= 1280 ? `${YCON.url(x[0], 1280, x[4])} 1280w, ${u1600} 1600w, ${u2048} 2048w` : `${src} ${w}w, ${u960} 960w, ${u1600} 1600w`;
    const sizes = w >= 1280 ? '100vw' : '(max-width:699px) 92vw, 440px';
    return `<img ${cls ? `class="${cls}" ` : ''}loading="lazy" decoding="async" data-f="${esc(x[0])}" data-w="${w >= 1280 ? 1600 : Math.max(w, 960)}"${x[4] ? ` data-ow="${x[4]}"` : ''} src="${esc(src)}" srcset="${esc(srcset)}" sizes="${sizes}" alt="${esc(alt || '')}" onerror="if(!this.dataset.fb&&window.YCON){this.dataset.fb=1;this.src=YCON.commons(this.dataset.f,+this.dataset.w,+this.dataset.ow||0)}else this.parentNode.classList.add('na')">`;
  };
  function galHTML(p, n, big) { const ph = phOf(p); if (!ph.length || !YCON) return '';
    return `<div class="gal ${big ? 'big' : ''}">${ph.slice(0, n || 3).map((x, i) => `<button type="button" class="gal-i" data-act="lightbox" data-id="${p.id}" data-i="${i}" aria-label="Фото ${i + 1}">${imgTag(x, big && !i ? 960 : 330, p.name)}${x[3] ? `<em>${esc(x[3])}</em>` : ''}</button>`).join('')}</div>`; }
  function poiHTML(p, full) { const L = LAYERS[p.layer] || LAYERS.user, ph = phOf(p);
    const info = p.info ? Object.entries(p.info).filter(([, v]) => v).map(([k, v]) => `<span>${{ hours: '🕘', price: '💳', phone: '☎️' }[k] || 'ℹ️'} ${esc(v)}</span>`).join('') : '';
    const cr = ph.length ? `<div class="pp-cr">Фото: ${Array.from(new Set(ph.slice(0, 3).map(x => x[1] + ' · ' + x[2]))).map(esc).join('; ')} — <a href="${YCON.page(ph[0][0])}" target="_blank" rel="noopener">Wikimedia Commons</a></div>` : '';
    return `<div class="pp ${full ? 'full' : ''}">${galHTML(p, full ? 4 : 3, full)}<div class="pp-h"><span class="pp-ic" style="--lc:${L.color}">${L.icon}</span><div><b>${esc(p.name)}</b><div class="pp-s">${L.name}${p.km != null ? ` · км ${C.fmt(p.km)}` : ''}${p.off > 3 ? ` · ${C.fmt(Math.round(p.off))} км от трассы` : ''}</div></div></div>
      ${p.must ? `<div class="pp-must">⛽ Обязательно заправиться${p.next ? `: до следующей АЗС ≈${C.fmt(p.next)} км` : ''}</div>` : (p.layer === 'fuel' && p.next ? `<div class="pp-s">До следующей АЗС ≈${C.fmt(p.next)} км</div>` : '')}
      ${p.what ? `<p class="pp-what">${esc(p.what)}</p>` : ''}${p.tip || p.desc ? `<p class="pp-tip">💡 ${esc(p.tip || p.desc)}</p>` : ''}${p.food ? `<p>🍽️ ${esc(p.food)}</p>` : ''}
      ${info ? `<div class="pp-info">${info}</div>` : ''}${p.approx ? '<div class="pp-s">⚠️ Точка на карте приблизительная (по описанию в видео)</div>' : ''}
      ${p.src && p.src.length ? `<div class="pp-src">Источник: ${srcLinks(p)}</div>` : ''}${cr}
      <div class="pp-a"><button class="btn sm ${p.visited ? '' : 'ghost'}" data-act="visit-poi" data-id="${p.id}">${p.visited ? '✓ Были' : '○ Были'}</button>${mapLinks(p.lat, p.lng, p.name)}${full ? '' : `<button class="btn sm ghost" data-act="poi-more" data-id="${p.id}">Подробнее</button>`}${p.builtin ? `<button class="btn sm ghost" data-act="hide-poi" data-id="${p.id}">Скрыть</button>` : `<button class="btn sm ghost" data-act="edit-poi" data-id="${p.id}">✎</button>`}</div></div>`; }
  const mapLinks = (lat, lng, name) => {
    if (!isFinite(lat) || !isFinite(lng)) return '';
    const q = encodeURIComponent(name || (lat + ',' + lng));
    return `<a class="btn sm ghost" target="_blank" rel="noopener" href="https://yandex.ru/maps/?text=${q}&ll=${lng},${lat}&z=17">Яндекс ↗</a><a class="btn sm ghost" target="_blank" rel="noopener" href="https://2gis.ru/search/${q}?m=${lng},${lat}/17">2ГИС ↗</a>`;
  };
  const ago = (t) => { if (!t) return 'ещё не было'; const m = Math.round((now() - t) / 6e4); if (m < 1) return 'только что'; if (m < 60) return m + ' мин назад'; const h = Math.round(m / 60); if (h < 24) return h + ' ч назад'; return new Date(t).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
  function nearPois(p, n) { return allPois().filter(x => x.id !== p.id && isFinite(x.lat)).map(x => ({ x, d: hav(p.lat, p.lng, x.lat, x.lng) })).filter(o => o.d < 45).sort((a, b) => a.d - b.d).slice(0, n || 5); }
  function mapInfoHTML(p) {
    const L = LAYERS[p.layer] || LAYERS.user, ph = phOf(p);
    const info = p.info ? Object.entries(p.info).filter(([, v]) => v).map(([k, v]) => `<span>${{ hours: '🕘', price: '💳', phone: '☎️' }[k] || 'ℹ️'} ${esc(v)}</span>`).join('') : '';
    const st = poiStage(p), sn = st && (state.stages.find(x => x.id === st) || {}).name;
    const near = nearPois(p, 5);
    const cr = ph.length ? `<div class="pp-cr">Фото: ${Array.from(new Set(ph.slice(0, 4).map(x => x[1] + ' · ' + x[2]))).map(esc).join('; ')} — <a href="${YCON.page(ph[0][0])}" target="_blank" rel="noopener">Wikimedia Commons</a></div>` : '';
    const hero = ph.length ? `<div class="mi-hero">${ph.slice(0, 5).map((x, i) => `<button type="button" class="mi-ph ${i ? '' : 'main'}" data-act="lightbox" data-id="${p.id}" data-i="${i}" aria-label="Фото ${i + 1}">${imgTag(x, i ? 330 : 1280, p.name)}${x[3] ? `<em>${esc(x[3])}</em>` : ''}</button>`).join('')}</div>` : '';
    return `<div class="mi-body"><div class="mi-kicker"><span class="pp-ic" style="--lc:${L.color}">${L.icon}</span><span>${esc(L.name)}</span>${p.km != null ? `<span>км ${C.fmt(p.km)}</span>` : ''}${p.off > 3 ? `<span>${C.fmt(Math.round(p.off))} км от трассы</span>` : ''}${sn ? `<button class="st-chip" data-act="goto-stage" data-id="${st}">${esc(sn.split(' (')[0])}</button>` : ''}</div>
      <h2 class="mi-title">${esc(p.name)}</h2><div class="mi-maps">${mapLinks(p.lat, p.lng, p.name)}</div>${hero}
      ${p.must ? `<div class="pp-must">⛽ Обязательно заправиться${p.next ? `: до следующей АЗС ≈${C.fmt(p.next)} км` : ''}</div>` : ''}
      ${p.what ? `<p class="pp-what">${esc(p.what)}</p>` : ''}${p.tip || p.desc ? `<p class="pp-tip">💡 ${esc(p.tip || p.desc)}</p>` : ''}${p.food ? `<p>🍽️ ${esc(p.food)}</p>` : ''}
      ${info ? `<div class="pp-info">${info}</div>` : ''}${p.approx ? '<div class="pp-s">⚠️ Точка на карте приблизительная (по описанию в видео)</div>' : ''}
      ${near.length ? `<div class="mi-near"><h4>Рядом по трассе</h4>${near.map(o => `<button class="na-i" data-act="sel-poi" data-id="${o.x.id}"><span>${(LAYERS[o.x.layer] || LAYERS.user).icon}</span><b>${esc(o.x.name)}</b><small>${o.d < 1 ? Math.round(o.d * 1000) + ' м' : C.fmt(Math.round(o.d)) + ' км'}</small></button>`).join('')}</div>` : ''}
      ${p.src && p.src.length ? `<div class="pp-src">Источник: ${srcLinks(p)}</div>` : ''}${cr}
      <div class="pp-a mi-acts"><button class="btn ${p.visited ? '' : 'ghost'}" data-act="visit-poi" data-id="${p.id}">${p.visited ? '✓ Были здесь' : '○ Отметить: были'}</button>${mapLinks(p.lat, p.lng, p.name)}${p.builtin ? `<button class="btn sm ghost" data-act="hide-poi" data-id="${p.id}">Скрыть</button>` : `<button class="btn sm ghost" data-act="edit-poi" data-id="${p.id}">✎</button>`}<button class="btn sm ghost" data-act="poi-more" data-id="${p.id}">К этапу ↓</button></div></div>`;
  }

  // ---------- тема ----------
  const ui = { tab: (location.hash || '#overview').slice(1), filter: 'all', q: '', stage: null, poi: null, mapMode: 'map', pickPoi: null, mapView: null, listOpen: window.innerWidth >= 1100 };
  if (!['overview', 'expenses', 'charts', 'fuel', 'route', 'car', 'settings'].includes(ui.tab)) ui.tab = 'overview';
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const isDark = () => state.settings.themeMode === 'dark' || (state.settings.themeMode === 'auto' && mq.matches);
  // ---------- геопозиция и «где я» ----------
  const hav = (a, b, c, d) => { const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
  let roadKm = null; // накопленные км вдоль встроенной линии маршрута
  function roadLine() { const st = stagesSorted(); const sig = st.map(s => s.id + s.lat + s.lng).join(); return cache.road && cache.road.sig === sig ? cache.road.pts : (D.ROAD || st.map(s => [s.lat, s.lng])); }
  function roadIndex() { const R = roadLine(); if (roadKm && roadKm.R === R) return roadKm; const km = [0]; for (let i = 1; i < R.length; i++) km.push(km[i - 1] + hav(R[i - 1][0], R[i - 1][1], R[i][0], R[i][1]));
    const k = (km[km.length - 1] || 1), total = routeKm().total || k; roadKm = { R, km: km.map(v => v / k * total), total }; return roadKm; }
  function onRoad(lat, lng) { const { R, km } = roadIndex(); let bi = 0, bd = 1e9; for (let i = 0; i < R.length; i++) { const d = (R[i][0] - lat) ** 2 + ((R[i][1] - lng) * Math.cos(lat * Math.PI / 180)) ** 2; if (d < bd) { bd = d; bi = i; } } return { km: km[bi], off: hav(lat, lng, R[bi][0], R[bi][1]), i: bi }; }
  function stageKms() { const st = stagesSorted(); let acc = 0; return st.map((s, i) => { if (i) acc += num(s.km); return { s, km: acc }; }); }
  function nearestStage(lat, lng) { const p = onRoad(lat, lng), sk = stageKms(); let best = sk[0], bd = 1e9;
    if (p.off < 80) sk.forEach(x => { const d = Math.abs(x.km - p.km); if (d < bd) { bd = d; best = x; } }); else sk.forEach(x => { const d = hav(lat, lng, x.s.lat, x.s.lng); if (d < bd) { bd = d; best = x; } });
    const next = sk.find(x => x.km > p.km + 1); return { stage: best.s, km: p.km, off: p.off, next: next && next.s, toNext: next ? next.km - p.km : 0 }; }
  ui.geo = cache.geo || null; ui.follow = false; let geoWatch = null;
  const geoFresh = () => ui.geo && (now() - ui.geo.ts < 12 * 36e5);
  function geoErr(err) {
    const m = { 1: 'Доступ к геопозиции запрещён. Разрешите его в настройках браузера (значок замка у адреса).', 2: 'Не удалось определить место: нет сигнала GPS. Выйдите на открытое место.', 3: 'GPS не ответил вовремя. Попробуйте ещё раз.' }[err && err.code] || 'Геопозиция недоступна в этом браузере.';
    stopFollow(); toast(m + (location.protocol === 'http:' && !/^(localhost|127\.)/.test(location.hostname) ? ' Нужен https:// или открытие файла с телефона.' : ''));
  }
  function gotPos(pos, quiet) {
    const c = pos.coords; const ns = nearestStage(c.latitude, c.longitude);
    ui.geo = { lat: +c.latitude.toFixed(5), lng: +c.longitude.toFixed(5), acc: Math.round(c.accuracy || 0), ts: pos.timestamp || now(), stage: ns.stage.id, km: Math.round(ns.km), off: Math.round(ns.off) };
    cache.geo = ui.geo; try { localStorage.setItem(CKEY, JSON.stringify(cache)); } catch (e) { }
    ui.stage = null; ui.poi = null;
    if (!quiet) toast(ns.off > 80 ? `📍 Вы в ${C.fmt(ns.off)} км от маршрута. Ближайший этап — ${ns.stage.name}` : `📍 ≈${C.fmt(ns.km)} км от Владивостока, этап «${ns.stage.name}»${ns.next ? ` · до «${ns.next.name}» ≈${C.fmt(ns.toNext)} км` : ''}`);
    applyTheme(); renderHero(); renderGeoBar();
    if (map) { drawGeo(); map.setView([ui.geo.lat, ui.geo.lng], Math.max(map.getZoom(), 11)); } else if (ui.tab === 'route' && ui.mapMode === 'scheme') render();
  }
  function locate(follow) {
    if (!('geolocation' in navigator)) return geoErr();
    if (!window.isSecureContext && location.protocol !== 'file:') toast('Браузер может не дать GPS по http:// — откройте по https:// или как файл');
    if (follow) { if (geoWatch != null) return stopFollow(true); ui.follow = true; renderGeoBar(); geoWatch = navigator.geolocation.watchPosition((p) => gotPos(p, true), geoErr, { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 }); toast('Слежение включено: карта и панорама будут следовать за вами'); return; }
    toast('Определяю место…'); navigator.geolocation.getCurrentPosition((p) => gotPos(p), geoErr, { enableHighAccuracy: true, maximumAge: 60000, timeout: 20000 });
  }
  function stopFollow(msg) { if (geoWatch != null) navigator.geolocation.clearWatch(geoWatch); geoWatch = null; ui.follow = false; renderGeoBar(); if (msg) toast('Слежение выключено'); }
  function renderGeoBar() { const b = $('#gps-b'); if (b) { b.classList.toggle('on', !!ui.follow); b.classList.toggle('has', geoFresh()); } const f = $('#follow-b'); if (f) f.classList.toggle('on', !!ui.follow); }

  function placeKey() {
    if (ui.poi) { const p = poiById(ui.poi); if (p) return p.theme || (state.stages.find(s => s.id === (p.stage || stageOfKm(p.km))) || {}).theme || 'sea'; }
    if (ui.stage) { const s = state.stages.find(x => x.id === ui.stage); if (s) return s.theme; }
    if (geoFresh()) { const s = state.stages.find(x => x.id === ui.geo.stage); if (s) return s.theme; }
    const n = routeKm().next || stagesSorted().slice(-1)[0]; return (n && n.theme) || 'sea';
  }
  function placeLabel() {
    if (ui.poi) { const p = poiById(ui.poi); if (p) return p.name; }
    if (ui.stage) { const s = state.stages.find(x => x.id === ui.stage); if (s) return s.name; }
    if (geoFresh()) { const s = state.stages.find(x => x.id === ui.geo.stage); if (s) return '📍 ' + (ui.geo.off > 80 ? 'рядом: ' : '') + s.name; }
    return '';
  }
  // ---------- фото-панорамы ----------
  const STAGE_SC = { vlad: ['sc-vlad', 'sc-vlad-n'], khab: ['sc-khab'], biro: ['sc-biro'], blag: ['sc-blag'], chita: ['sc-chita'], uude: ['sc-uude'], baikal: ['sc-baikal', 'sc-baikal-w'], irk: ['sc-irk'], kras: ['sc-kras'], kem: ['sc-kem'], brn: ['sc-brn'] };
  const THEME_SC = { sea: 'vlad', amur: 'khab', taiga: 'biro', steppe: 'chita', baikal: 'baikal', mountains: 'kras', city: 'kem', altai: 'brn' };
  function placeStage() {
    if (ui.poi) { const p = poiById(ui.poi); if (p) return poiStage(p); }
    if (ui.stage) return ui.stage;
    if (geoFresh()) return ui.geo.stage;
    const n = routeKm().next || stagesSorted().slice(-1)[0]; return n ? n.id : 'vlad';
  }
  let scCache = {};
  function sceneList(stId) { if (scCache[stId]) return scCache[stId]; const st = state.stages.find(s => s.id === stId); const base = STAGE_SC[stId] || STAGE_SC[THEME_SC[(st && st.theme) || 'sea']] || STAGE_SC.vlad;
    const extra = YCON ? PK.points.filter(p => p.id[0] === 'c' && (p.layer === 'view' || p.layer === 'sight') && stageOfKm(p.km || 0) === stId && p.ph && p.ph.length).sort((a, b) => (b.layer === 'view') - (a.layer === 'view')).slice(0, 10).map(p => 'pk:' + p.id + ':0') : [];
    return (scCache[stId] = base.concat(extra)); }
  function sceneInfo(sc) { if (sc && sc.startsWith('pk:')) { const [, id, i] = sc.split(':'); const p = PK.points.find(x => x.id === id); const x = p && p.ph[+i]; if (!x) return {}; return { src: YCON.url(x[0], 1920, x[4]), label: p.name, author: x[1], lic: x[2], f: x[0], poi: id }; }
    const P = PH.scenes[sc] || {}, cr = credit(sc); return { src: P.src, label: P.label, author: cr.author, lic: cr.lic }; }
  function sceneKey(stId, dark) {
    const list = sceneList(stId); ui.alt = ui.alt || {};
    if (ui.alt[stId] != null) return list[ui.alt[stId] % list.length];
    const m = new Date().getMonth();
    if (stId === 'vlad' && dark) return list[1];
    if (stId === 'baikal' && (m >= 11 || m <= 3)) return list[1];
    return list[0];
  }
  const sceneSrc = (stId, dark) => sceneInfo(sceneKey(stId, dark)).src || '';
  const credit = (id) => PH.credits.find(c => c.id === id) || {};
  let lastScene = '';
  function applyTheme() {
    const dark = isDark(); document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const key = placeKey(), T = D.THEMES[key] || D.THEMES.sea;
    const acc = state.settings.placeTheme ? T.accent : '#22c55e';
    document.documentElement.style.setProperty('--accent', acc);
    document.documentElement.style.setProperty('--accent-soft', acc + '22');
    $('meta[name=theme-color]').setAttribute('content', dark ? '#070d1a' : '#0b1426');
    const stId = state.settings.placeTheme ? placeStage() : 'vlad', sc = sceneKey(stId, dark);
    if (sc !== lastScene) {
      const first = !lastScene; lastScene = sc; const a = $('#scene-a'), b = $('#scene-b');
      const front = a.classList.contains('on') ? b : a, back = front === a ? b : a, P = sceneInfo(sc);
      const show = () => { if (lastScene !== sc) return; front.innerHTML = `<div class="ph kb${sc.length % 2 ? ' kb2' : ''}" style="background-image:url('${P.src}')"></div>`; front.dataset.sc = sc;
        requestAnimationFrame(() => { front.classList.add('on'); back.classList.remove('on'); }); setTimeout(() => { if (!back.classList.contains('on')) back.innerHTML = ''; }, 1700); };
      if (P.src && !first) { const im = new Image(); im.onload = show; im.onerror = () => { if (sc.startsWith('pk:')) { lastScene = ''; ui.alt[stId] = 0; applyTheme(); } else show(); }; im.src = P.src; } else show();
      if (P.f && YCON) YCON.keep(YCON.rawUrl(P.f, 1280));
      const n = sceneList(stId).length;
      $('#photo-cap').innerHTML = P.src ? `<button class="cap" data-act="${P.poi ? 'sel-poi' : 'scene-next'}" data-id="${P.poi || stId}" title="${P.poi ? 'Открыть карточку места' : 'Фото места'}"><span class="cap-l">${esc(P.label)}</span><small>фото: ${esc(P.author || '')} · ${esc(P.lic || '')}${n > 1 ? ` · ${(sceneList(stId).indexOf(sc) + 1)}/${n}` : ''}</small></button>${n > 1 ? `<button class="cap cap-next" data-act="scene-next" data-id="${stId}" aria-label="Следующий пейзаж">⟳</button>` : ''}` : '';
      if (!first) carDrive();
    }
    const pl = placeLabel(); $('#place-name').textContent = pl ? (pl.replace('📍 ', '').toLowerCase().startsWith(T.name.toLowerCase().slice(0, 5)) || !state.settings.placeTheme ? pl : T.name + ' · ' + pl) : (state.settings.placeTheme ? T.name : '');
  }
  function carDrive() { const car = $('#car'); if (!car) return; car.classList.remove('drive'); void car.offsetWidth; car.classList.add('drive'); }
  mq.addEventListener && mq.addEventListener('change', () => { applyTheme(); render(); });

  // ---------- рендер ----------
  const ICONS = {
    overview: 'M3 11l9-8 9 8v9a2 2 0 0 1-2 2h-4v-6h-6v6H5a2 2 0 0 1-2-2z',
    expenses: 'M3 7h18v13H3z M3 7l13-4v4 M16 13.5h2',
    charts: 'M12 3v9h9 M20.5 15.5A9 9 0 1 1 8.5 3.7',
    fuel: 'M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16 M3 21h12 M14 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3 M7 7h4',
    route: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2z M9 4v14 M15 6v14',
    car: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z',
    settings: 'M4 6h9 M17 6h3 M4 12h3 M11 12h9 M4 18h11 M19 18h1 M15 4v4 M9 10v4 M17 16v4'
  };
  const TABS = [['overview', 'Главная'], ['expenses', 'Расходы'], ['charts', 'Графики'], ['fuel', 'Топливо'], ['route', 'Маршрут'], ['car', 'Машина'], ['settings', 'Настройки']];
  const icon = (k, cls = '') => `<svg viewBox="0 0 24 24" class="ic ${cls}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[k] || k}"/></svg>`;
  function renderNav() {
    $('#nav').innerHTML = TABS.map(([k, n]) => `<button class="nav-b ${ui.tab === k ? 'on' : ''}" data-tab="${k}" aria-label="${n}"${ui.tab === k ? ' aria-current="page"' : ''}>${icon(k)}<span>${n}</span></button>`).join('');
  }
  function carPhoto() { const c = PH.cars.car || Object.values(PH.cars)[0]; return c ? Object.assign({ id: 'car' }, c) : null; }
  function tick() { const el = $('#clock'); if (!el) return; const d = new Date(); el.innerHTML = `<b>${d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</b><span>${d.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' })}</span>`; }
  function renderHero() {
    const c = state.settings.car, t = totals(), cp = carPhoto(), car = $('#car');
    if (cp && car.dataset.ph !== cp.id) { const had = !!car.dataset.ph; car.innerHTML = `<div class="car-in face-${cp.face}"><img src="${cp.src}" alt="${esc(cp.label)}" draggable="false" decoding="async"><i class="car-shadow"></i></div>`; car.dataset.ph = cp.id; car.dataset.face = cp.face; if (had) carDrive(); }
    const nm = String(c.name || 'Toyota Yaris Cross').split(' '); $('#hero-title').innerHTML = nm.length > 1 ? `<span class="h1-a">${esc(nm[0])}</span> <span class="h1-b">${esc(nm.slice(1).join(' '))}</span>` : `<span class="h1-b">${esc(nm[0])}</span>`;
    $('#hero-sub').textContent = 'Твой автомобиль. Твоё путешествие.';
    $('#spec-chips').innerHTML = [c.grade, c.fuel, c.year && (c.month ? String(c.month).padStart(2, '0') + '/' : '') + c.year, c.chassis].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('');
    const pct = Math.min(100, t.all / (state.settings.budget || 1) * 100);
    $('#hero-budget').innerHTML = `<div class="hb-row"><span>Потрачено</span><b>${rub(t.all)}</b></div><div class="bar-track"><div class="bar-fill ${t.all > state.settings.budget ? 'over' : ''}" style="width:${pct}%"></div></div><div class="hb-row small"><span>из ${rub(state.settings.budget)}</span><span>${t.all > state.settings.budget ? 'перерасход ' + rub(t.all - state.settings.budget) : 'осталось ' + rub(state.settings.budget - t.all)}</span></div>`;
    const dot = $('#sync-dot'), pill = $('#sync-pill-t'), wrap = $('#sync-pill');
    if (dot) { dot.className = 'sync-dot ' + syncClass(); dot.title = syncLabel(); }
    if (pill) pill.textContent = !navigator.onLine ? 'Офлайн' : syncing ? 'Синхронизация…' : sync.error ? 'Ошибка' : syncOn() ? (sync.last ? 'Синхр. ' + ago(sync.last) : 'Облако') : 'На устройстве';
    if (wrap) wrap.title = syncLabel() + (cache.ratesAt ? ' · курс ' + ago(cache.ratesAt) : '');
    wrap && wrap.classList.toggle('busy', !!syncing); wrap && wrap.classList.toggle('err', !!sync.error);
    document.body.classList.toggle('hero-compact', ui.tab !== 'overview'); document.body.dataset.view = ui.tab;
  }
  let renderPending = false;
  function render() {
    // карта на весь экран: не трогаем вкладку (иначе браузер выйдет из полноэкранного режима), только обновляем слои
    if (map && mapFsOn() && ui.tab === 'route') { renderPending = true; scCache = {}; drawStages(); drawPois(); drawSpends(); drawTrack(); drawGeo(); applyMapFocus(false); refreshMapInfo(); return; }
    renderPending = false;
    scCache = {}; document.body.classList.toggle('viewer', !!viewMode());
    applyTheme(); renderNav(); renderHero();
    const v = $('#view'); const fn = { overview: vOverview, expenses: vExpenses, charts: vCharts, fuel: vFuel, route: vRoute, car: vCar, settings: vSettings }[ui.tab];
    if (map && ui.tab !== 'route') { destroyMap(); }
    const tabChanged = v.dataset.view !== ui.tab;
    v.innerHTML = viewBanner() + (ui.tab === 'overview' ? fn() + demoBanner() : demoBanner() + fn()); v.dataset.view = ui.tab;
    if (tabChanged) { v.classList.remove('tab-in'); void v.offsetWidth; v.classList.add('tab-in'); }
    if (YCON) { YCON.fix(v); const cs = $('#cache-st', v); if (cs) YCON.stats().then(st => { cs.textContent = st.n ? `Скачано фото: ${st.n}${st.bytes ? ' · хранилище браузера ≈' + (st.bytes / 1048576).toFixed(1) + ' МБ' : ''}` : 'Скачанных фото пока нет — они кэшируются по мере просмотра.'; }); }
    renderGeoBar();
    if (ui.tab === 'route') afterRoute();
    countUp();
  }
  function demoBanner() { const has = ['expenses', 'fuel', 'service'].some(k => live(state[k]).some(x => x.demo)); return has ? `<div class="demo-banner"><span>🧪 Сейчас показаны <b>демо-данные</b> — это пример, не ваши траты.</span><button class="btn sm ghost" data-act="demo-off">Убрать демо</button></div>` : ''; }
  function countUp() {
    $$('[data-count]').forEach(el => { const to = +el.dataset.count, suf = el.dataset.suf || ''; const dec = +el.dataset.dec || 0; const t0 = performance.now();
      const step = (t) => { const k = Math.min(1, (t - t0) / 700), e = 1 - Math.pow(1 - k, 3); el.textContent = (dec ? (to * e).toFixed(dec).replace('.', ',') : C.fmt(Math.round(to * e))) + suf; if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step); });
  }
  const kpi = (label, val, suf, sub, ic, dec) => `<div class="kpi"><div class="kpi-l">${ic ? ic + ' ' : ''}${label}</div><div class="kpi-v" data-count="${val}" data-suf="${suf}" data-dec="${dec || 0}">0</div>${sub ? `<div class="kpi-s">${sub}</div>` : ''}</div>`;

  // ----- Главная: дашборд -----
  const CUSTOMS = ['duty', 'util', 'customsfee', 'broker', 'sbkts', 'svh'];
  const LOGI = ['aucfee', 'agent', 'bank', 'jpdeliv', 'jpstore', 'freight'];
  function catKind(id) {
    const c = catById(id);
    if (CUSTOMS.includes(id)) return ['Таможня', '#a78bfa'];
    if (id === 'lot' || id === 'osago' || id === 'ozon') return ['Авто', '#f59e0b'];
    if (LOGI.includes(id)) return ['Логистика', '#38bdf8'];
    if (c.group === 'service') return ['Сервис', '#f472b6'];
    if (id === 'fuel') return ['Топливо', '#22c55e'];
    if (id === 'flight') return ['Перелёт', '#60a5fa'];
    return ['Поездка', '#2dd4bf'];
  }
  const sumCats = (ids, src) => ids.reduce((a, k) => a + (src[k] || 0), 0);
  const planOf = (ids) => ids.reduce((a, k) => a + (catById(k).plan || 0), 0);
  function monthly(t) {
    const sp = t.sp.filter(s => s.date && s.rub); if (!sp.length) return [];
    const mk = (d) => d.slice(0, 7), first = {};
    sp.forEach(s => { const m = mk(s.date); if (!first[s.cat] || m < first[s.cat]) first[s.cat] = m; });
    const ms = [...new Set(sp.map(s => mk(s.date)))].sort(), last = ms[ms.length - 1], months = [];
    let [y, m] = ms[0].split('-').map(Number);
    for (let k = ms[0]; months.length < 48; ) { months.push(k); if (k >= last) break; m++; if (m > 12) { m = 1; y++; } k = `${y}-${String(m).padStart(2, '0')}`; }
    const plan = {}, fact = {};
    cats().forEach(c => { if (c.plan) { const k = first[c.id] || last; plan[k] = (plan[k] || 0) + c.plan; } });
    sp.forEach(s => { const k = mk(s.date); fact[k] = (fact[k] || 0) + s.rub; });
    let ap = 0, af = 0; return months.map(k => { ap += plan[k] || 0; af += fact[k] || 0; return { k, plan: ap, fact: af, mf: fact[k] || 0 }; });
  }
  function forecastTotal(t) { return t.all + cats().reduce((a, c) => a + Math.max(0, (c.plan || 0) - (t.byCat[c.id] || 0)), 0); }
  const icn = (d, c) => `<span class="k5-ic" style="--kc:${c}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg></span>`;
  const IC = {
    yen: 'M6 3l6 8 6-8 M12 11v10 M7 13h10 M7 17h10', car: 'M5 17h14v-4l-2-5H7l-2 5z M7 17v2 M17 17v2 M5 13h14 M8 15h1 M15 15h1',
    ship: 'M3 17l2 4h14l2-4 M5 17V11h14v6 M9 11V7h6v4 M12 3v4', shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M9 12l2 2 4-4',
    safe: 'M4 5h16v14H4z M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M16 9h1 M8 19v2 M16 19v2'
  };
  function vOverview() {
    const t = totals(), fs = fuelStats(), rk = routeKm(), pd = passDate(), S = state.settings, R = S.rates, B = S.budget || 1;
    const pct = t.all / B * 100, fc = forecastTotal(t), fcPct = Math.min(100, fc / B * 100), left = B - t.all;
    const barCls = pct > 100 ? 'over' : pct > 90 ? 'warn' : '';
    const grp = ['import', 'trip', 'service'].map(g => ({ g, v: t.byGroup[g] || 0 }));
    // бюджет
    const budget = `<section class="card dash-budget" style="grid-area:budget">
      <div class="card-h"><h3>Общий бюджет</h3><span class="pill ${barCls || 'ok'}">${Math.round(pct)}%</span></div>
      <div class="big-sum"><b data-count="${Math.round(t.all)}">0</b><span>₽</span></div>
      <div class="big-of">из ${rub(B)}</div>
      <div class="bar-track lg" title="Потрачено ${Math.round(pct)}% · прогноз ${Math.round(fc / B * 100)}%"><div class="bar-fill ${barCls}" style="width:${Math.min(100, pct)}%"></div><i class="bar-mark" style="left:${fcPct}%"></i></div>
      <div class="bud-split">${grp.map(x => `<span style="--gc:${D.GROUPS[x.g].color};flex:${Math.max(x.v, 1)}"></span>`).join('')}</div>
      <div class="bud-row"><div><small>Остаток</small><b class="${left < 0 ? 'neg' : 'pos'}">${rub(left)}</b></div><div><small>Прогноз итога</small><b>${rub(fc)}</b></div></div>
      <div class="bud-leg">${grp.map(x => `<span><i style="background:${D.GROUPS[x.g].color}"></i>${D.GROUPS[x.g].short} <b>${C.short(x.v)}</b></span>`).join('')}</div>
      ${pd ? `<div class="note">🗓️ «Проходная» с <b>${pd.toLocaleDateString('ru-RU')}</b>${pd > new Date() ? ` — через ${Math.ceil((pd - new Date()) / 864e5)} дн.` : ' — уже ✅'}</div>` : ''}
    </section>`;
    // динамика
    const mo = monthly(t);
    const dyn = `<section class="card dash-dyn" style="grid-area:dyn"><div class="card-h"><h3>Динамика расходов</h3><span class="muted small">накопительно по месяцам</span></div>
      ${C.trend(mo, { empty: 'Добавьте расходы — здесь появится план и факт по месяцам', tip: (r) => r.mf ? `за месяц: ${C.fmt(Math.round(r.mf))} ₽` : '' })}</section>`;
    // KPI
    const fee = S.fxFee == null ? 2 : S.fxFee, y100 = R.JPY * 100, y100f = y100 * (1 + fee / 100);
    const lotE = live(state.expenses).filter(e => e.cat === 'lot'), lotR = t.byCat.lot || 0;
    const lotJ = lotE.reduce((a, e) => a + (e.cur === 'JPY' ? e.amount : (e.rub || 0) / (R.JPY || 1)), 0);
    const lotPlan = catById('lot').plan || 0, lotShowR = lotR || lotPlan, lotShowJ = lotR ? lotJ : lotPlan / (R.JPY || 1);
    const logi = sumCats(LOGI, t.byCat), cus = sumCats(CUSTOMS, t.byCat), reserve = B - fc, resPct = reserve / B * 100;
    const k5 = (cls, ic, col, title, val, suf, dec, rows, extra) => `<div class="k5 ${cls}" style="--kc:${col}"><div class="k5-h">${icn(ic, col)}<span>${title}</span></div><div class="k5-v"><b data-count="${val}" data-dec="${dec || 0}" data-suf="${suf}">0</b></div><div class="k5-rows">${rows}</div>${extra || ''}</div>`;
    const row = (a, b) => `<div><span>${a}</span><b>${b}</b></div>`;
    const kpis = `<section class="k5s" style="grid-area:kpi">
      ${k5('k-yen', IC.yen, '#38bdf8', 'Курс иены', Math.round(y100 * 100) / 100, ' ₽', 2, row('за 100 ¥', 'ЦБ РФ') + row('Комиссия', fmt1(fee) + ' %') + row('С комиссией', y100f.toFixed(2).replace('.', ',') + ' ₽'), `<button class="btn sm go" data-act="rates-cbr">⟳ Обновить</button>`)}
      ${k5('k-lot', IC.car, '#f59e0b', 'Авто на аукционе', Math.round(lotShowR), ' ₽', 0, row('В иенах', C.fmt(Math.round(lotShowJ)) + ' ¥') + row(lotR ? 'Оплачено' : 'План', lotR ? '✓' : 'ещё нет'))}
      ${k5('k-log', IC.ship, '#60a5fa', 'До Владивостока', Math.round(logi), ' ₽', 0, row('План', C.short(planOf(LOGI)) + ' ₽') + row('Фрахт, сборы, агент', ''))}
      ${k5('k-cus', IC.shield, '#a78bfa', 'Таможня и оформление', Math.round(cus), ' ₽', 0, row('План', C.short(planOf(CUSTOMS)) + ' ₽') + row('Пошлина', C.short(t.byCat.duty || 0) + ' ₽'))}
      ${k5('k-res', IC.safe, reserve < 0 ? '#ef4444' : '#22c55e', 'Резерв', Math.round(reserve), ' ₽', 0, row('От бюджета', Math.round(resPct) + ' %'), `<div class="bar-track sm"><div class="bar-fill ${reserve < 0 ? 'over' : ''}" style="width:${Math.max(0, Math.min(100, resPct * 4))}%;background:var(--kc)"></div></div>`)}
    </section>`;
    // статьи расходов
    const list = t.sp.slice(0, 8);
    const erows = list.map(s => { const c = catById(s.cat), [kn, kc] = catKind(s.cat), sel = ui.selExp === s.id, d = String(s.desc || c.name).replace(/^\[демо\]\s*/, '');
      return `<div class="erow ${sel ? 'sel' : ''}" data-act="sel-exp" data-id="${s.id}" role="row" tabindex="0"><span class="e-d">${dshort(s.date)}</span><span class="e-n"><i class="e-ic">${c.icon}</i><span>${esc(d)}${s.demo ? ' <em class="demo-t">демо</em>' : ''}${s.geo ? ` <em class="geo-t" title="${esc(s.geo.name || 'есть координаты')}">📍</em>` : ''}</span></span><span class="e-k" style="--kc:${kc}">${kn}</span><span class="e-v">${rub(s.rub)}</span><span class="e-s">${sel ? `${s.geo ? `<button class="ib" data-act="exp-map" data-id="${s.id}" title="Показать на карте" aria-label="На карте">🗺</button>` : ''}<button class="ib" data-act="edit-${s.src}" data-id="${s.id}" title="Изменить" aria-label="Изменить">✎</button><button class="ib del" data-act="del-row" data-id="${s.id}" data-src="${s.src}" title="Удалить" aria-label="Удалить">🗑</button>` : '<i class="ok" title="Оплачено">✓</i>'}</span></div>`; }).join('');
    const exp = `<section class="card dash-exp" style="grid-area:exp"><div class="card-h"><h3>Статьи расходов</h3><div class="h-btns"><button class="btn sm ghost" data-tab="expenses">Все ${t.sp.length} →</button><button class="btn sm go" data-act="add-exp">＋ Добавить</button></div></div>
      ${erows ? `<div class="etable" role="table"><div class="erow eh" role="row"><span>Дата</span><span>Описание</span><span>Категория</span><span class="e-v">Сумма</span><span></span></div>${erows}</div><p class="muted small hint">Нажмите на строку — появятся кнопки «изменить» и «удалить».</p>` : '<div class="chart-empty">Расходов пока нет. Нажмите «＋ Добавить».</div>'}</section>`;
    // маршрут
    const st = stagesSorted(), sk = stageKms(), here = geoFresh() ? ui.geo.stage : null, selId = placeStage();
    const wps = st.map((s, i) => `<li class="${s.done ? 'done' : ''} ${rk.next && rk.next.id === s.id ? 'next' : ''} ${selId === s.id ? 'sel' : ''} ${here === s.id ? 'here' : ''}" data-act="hero-stage" data-id="${s.id}" style="--tc:${(D.THEMES[s.theme] || D.THEMES.sea).accent}"><i>${s.done ? '✓' : i + 1}</i><span>${esc(s.name.split(' (')[0])}</span><small>${i ? C.fmt(sk[i].km) + ' км' : 'старт'}</small></li>`).join('');
    const rs = state.stages.find(s => s.id === selId);
    const route = `<section class="card dash-route" style="grid-area:route"><div class="rc-photo" style="background-image:url('${sceneSrc(selId, isDark())}')"><div class="rc-ov"><small>Маршрут путешествия</small><h3>Владивосток → Барнаул</h3><div>${C.fmt(rk.total)} км · ${st.length} этапов · пройдено ${Math.round(rk.total ? rk.done / rk.total * 100 : 0)}%</div></div></div>
      <div class="bar-track sm rc-prog"><div class="bar-fill" style="width:${rk.total ? rk.done / rk.total * 100 : 0}%"></div></div>
      <ol class="wps">${wps}</ol>
      ${rs ? `<div class="rc-sel"><b>${esc(rs.name)}</b><p>${esc(rs.desc || '')}</p>${rs.food ? `<p class="muted">🍽️ ${esc(rs.food)}</p>` : ''}</div>` : ''}
      <button class="btn go wide" data-act="goto-map" data-id="${selId}">🗺️ Посмотреть на карте</button></section>`;
    // заправки
    const F = fs.F.slice(-5).reverse();
    const fuel = `<section class="card dash-fuel" style="grid-area:fuel"><div class="card-h"><h3>Заправки</h3><button class="btn sm go" data-act="add-fuel">＋ Добавить</button></div>
      ${F.length ? `<div class="ftable"><div class="frow fh"><span>Дата</span><span>АЗС</span><span>Литры</span><span>Цена</span><span>Сумма</span></div>${F.map(f => `<div class="frow" data-act="edit-fuel" data-id="${f.id}"><span>${dshort(f.date)}</span><span class="f-s">${esc(String(f.station || '—').replace(/^\[демо\]\s*/, ''))}</span><span>${fmt1(f.liters)}</span><span>${fmt1(f.price)}</span><span class="f-v">${rub(f.total)}</span></div>`).join('')}</div>` : '<div class="chart-empty">Заправок пока нет</div>'}</section>`;
    // нижняя полоса
    const saved = cats().reduce((a, c) => a + ((t.byCat[c.id] || 0) && c.plan ? c.plan - (t.byCat[c.id] || 0) : 0), 0);
    const remain = Math.max(0, rk.total - rk.done), fuelLeft = fs.avg && fs.avgPrice ? remain * fs.avg / 100 * fs.avgPrice : 0;
    const strip = `<section class="strip" style="grid-area:strip">
      <div class="sx"><span class="sx-ic" style="--kc:#22c55e">₽</span><div><small>Экономия к плану</small><b class="${saved < 0 ? 'neg' : 'pos'}">${saved < 0 ? '−' : ''}${rub(Math.abs(saved))}</b><em>по статьям, где уже есть траты</em></div></div>
      <div class="sx"><span class="sx-ic" style="--kc:#38bdf8">⛽</span><div><small>Средний расход</small><b>${fs.avg ? fmt1(fs.avg) + ' л/100 км' : '—'}</b><em>${fs.windows.length ? `по ${fs.windows.length} полным бакам` : 'нужно 2 полных бака'}</em></div></div>
      <div class="sx"><span class="sx-ic" style="--kc:#f59e0b">🧭</span><div><small>Прогноз пробега</small><b>${C.fmt(currentOdo() + remain)} км</b><em>одометр на финише${fuelLeft ? ` · топливо ≈${C.short(fuelLeft)} ₽` : ''}</em></div></div>
      <div class="sx"><span class="sx-ic" style="--kc:#a78bfa">🗺️</span><div><small>Путешествие</small><b>${C.fmt(rk.total)} км</b><em>осталось ${C.fmt(remain)} км</em></div></div>
    </section>`;
    return `<div class="dash">${budget}${nowCard()}${dyn}${route}${kpis}${exp}${fuel}${strip}</div>`;
  }
  // «Сейчас проезжаем»: регион по GPS / выбранному этапу — фото, факты, что впереди
  function hereKm() { if (geoFresh()) return ui.geo.km; const id = placeStage(), sk = stageKms(), i = sk.findIndex(x => x.s.id === id); return i >= 0 ? (i ? sk[i - 1].km : 0) : 0; }
  function nowCard() {
    const id = placeStage(), st = state.stages.find(x => x.id === id); if (!st) return '';
    const R0 = (PK.regions || {})[id] || {}, km = hereKm(), byGps = geoFresh() && ui.geo.stage === id && !ui.stage && !ui.poi;
    const photos = PK.points.filter(p => p.id[0] === 'c' && p.ph && p.ph.length && stageOfKm(p.km || 0) === id).sort((a, b) => a.km - b.km);
    const ahead = PK.points.filter(p => p.id[0] === 'c' && p.km >= km - 2 && (p.off || 0) < 60).sort((a, b) => a.km - b.km).slice(0, 4);
    const T = D.THEMES[st.theme] || D.THEMES.sea;
    return `<section class="card now-card" style="grid-area:now;--tc:${T.accent}"><div class="card-h"><div><small class="muted">${byGps ? '📍 Сейчас проезжаем (по GPS)' : ui.stage || ui.poi ? '👆 Выбранный участок' : '🧭 Следующий участок'}</small><h3>${esc(st.name)}</h3></div><div class="h-btns"><button class="btn sm ghost" data-act="checkin" title="Отметиться здесь — запись в дневник и трек">📍 Я здесь</button><button class="btn sm go" data-act="goto-map" data-id="${id}">🗺️ Карта</button></div></div>
      <div class="now-chips">${R0.tz ? `<span>🕒 ${esc(R0.tz)}</span>` : ''}${R0.road ? `<span>🛣️ ${esc(R0.road)}</span>` : ''}<span>📏 км ${C.fmt(Math.round(km))}</span>${photos.length ? `<span>📷 ${photos.length} мест с фото</span>` : ''}</div>
      ${photos.length ? `<div class="now-strip">${photos.slice(0, 12).map(p => `<button class="ns-i" data-act="sel-poi" data-id="${p.id}" title="${esc(p.name)}">${imgTag(p.ph[0], 960, p.name)}<span>${esc(p.name)}</span></button>`).join('')}</div>` : ''}
      ${R0.facts ? `<ul class="now-facts">${R0.facts.map(f => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
      ${st.food ? `<p class="muted small">🍽️ ${esc(st.food)}</p>` : ''}
      ${ahead.length ? `<div class="now-ahead"><small class="muted">Впереди по трассе</small>${ahead.map(p => `<button class="na-i" data-act="sel-poi" data-id="${p.id}"><span>${(LAYERS[p.layer] || LAYERS.user).icon}</span><b>${esc(p.name)}</b><em>${p.km - km > 1 ? '+' + C.fmt(Math.round(p.km - km)) + ' км' : 'рядом'}</em></button>`).join('')}</div>` : ''}
      <div class="btns"><button class="btn sm ghost" data-act="dl-stage" data-id="${id}">⬇ Фото участка офлайн</button><button class="btn sm ghost" data-act="scene-next" data-id="${id}">🖼️ Другой пейзаж</button></div></section>`;
  }

  // ----- Графики -----
  function spendStage(x) {
    if (x.stage) return x.stage; const st = stagesSorted();
    if (x.place) { const pl = x.place.toLowerCase(); const m = st.find(s => pl.includes(s.name.split(' (')[0].toLowerCase())); if (m) return m.id; }
    const dated = st.filter(s => s.date && s.date <= x.date).sort((a, b) => b.date.localeCompare(a.date))[0]; return dated ? dated.id : '';
  }
  function vCharts() {
    const t = totals(), fs = fuelStats(), cf = ui.cf, catN = (id) => catById(id).name;
    const sp = t.sp.filter(x => !cf || x.cat === cf);
    const byCat = Object.entries(t.byCat).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, label: catById(k).icon + ' ' + catN(k), value: v, color: catColor(k) }));
    const grp = ['import', 'trip', 'service'].map(g => ({ key: 'g:' + g, label: D.GROUPS[g].icon + ' ' + D.GROUPS[g].short, value: sp.filter(x => (catById(x.cat).group || 'trip') === g).reduce((a, x) => a + x.rub, 0), color: D.GROUPS[g].color })).filter(x => x.value);
    const pf = cats().filter(c => c.plan || t.byCat[c.id]).map(c => ({ key: c.id, label: c.icon + ' ' + c.name, plan: c.plan || 0, fact: t.byCat[c.id] || 0, color: catColor(c.id) })).sort((a, b) => Math.max(b.plan, b.fact) - Math.max(a.plan, a.fact));
    // по дням (поездка): столбики по группам
    const tripSp = sp.filter(x => cf || (catById(x.cat).group !== 'import' && x.cat !== 'flight'));
    const days = {}; tripSp.forEach(x => { if (!x.date) return; (days[x.date] = days[x.date] || {})[x.cat] = (days[x.date][x.cat] || 0) + x.rub; });
    const dayItems = Object.keys(days).sort().slice(-30).map(d => { const parts = Object.entries(days[d]).map(([k, v]) => ({ label: catN(k), value: v, color: catColor(k) })); return { label: dlong(d), short: dshort(d), value: parts.reduce((a, p) => a + p.value, 0), parts }; });
    // по этапам
    const stg = {}; tripSp.forEach(x => { const id = spendStage(x) || '—'; stg[id] = (stg[id] || 0) + x.rub; });
    const stItems = stagesSorted().filter(s => stg[s.id]).map(s => ({ key: 'st:' + s.id, label: s.name, short: s.name.split(' ')[0].slice(0, 9), value: stg[s.id], color: D.THEMES[s.theme].accent })).concat(stg['—'] ? [{ label: 'Без этапа', short: 'без этапа', value: stg['—'], color: '#9aa3b2' }] : []);
    // накопительно
    const cum = []; let acc = 0; sp.slice().sort((a, b) => a.date.localeCompare(b.date)).forEach(x => { acc += x.rub; cum.push({ x: new Date(x.date + 'T12:00'), y: acc, label: x.desc }); });
    const series = [{ name: cf ? catN(cf) : 'Потрачено', color: cf ? catColor(cf) : 'var(--accent)', points: cum }];
    if (cum.length > 1) { const lim = cf ? (catById(cf).plan || 0) : state.settings.budget; if (lim) series.push({ name: cf ? 'План статьи' : 'Бюджет', color: '#9aa3b2', dash: true, area: false, points: [{ x: cum[0].x, y: lim }, { x: cum[cum.length - 1].x, y: lim }] }); }
    // валюты
    const cur = {}; sp.forEach(x => { const k = x.cur || 'RUB'; cur[k] = (cur[k] || 0) + x.rub; });
    const curC = { RUB: '#e8505b', JPY: '#2fb3a0', USD: '#3e9b5f', EUR: '#4062bb', CNY: '#f2a93b' };
    const curItems = Object.entries(cur).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, label: ({ RUB: 'Рубли ₽', JPY: 'Иены ¥', USD: 'Доллары $', EUR: 'Евро €', CNY: 'Юани 元' })[k] || k, value: v, color: curC[k] || '#999' }));
    // ₽/км: окна полный→полный (только топливо) и вся поездка
    const perKm = fs.windows.map(w => ({ x: new Date(w.date + 'T12:00'), y: w.cost / w.dist, label: `${C.fmt(w.dist)} км` }));
    const tripAll = (t.byGroup.trip || 0) - (t.byCat.flight || 0), tripPerKm = fs.dist ? tripAll / fs.dist : 0;
    const tripDays = new Set(t.sp.filter(x => catById(x.cat).group === 'trip' && x.cat !== 'flight').map(x => x.date)).size;
    return `${cf ? `<div class="filter-bar" style="--lc:${catColor(cf)}"><span>Фильтр: <b>${esc(catById(cf).icon + ' ' + catN(cf))}</b> · ${rub(sp.reduce((a, x) => a + x.rub, 0))}</span><button class="btn sm ghost" data-act="cf-open">Записи →</button><button class="btn sm" data-act="cf-clear">✕ Сбросить</button></div>` : ''}
    <section class="grid kpis">
      ${kpi('Потрачено', t.all, ' ₽', `${Math.round(t.all / (state.settings.budget || 1) * 100)}% бюджета`, '💰')}
      ${kpi('Остаток бюджета', state.settings.budget - t.all, ' ₽', `из ${C.fmt(state.settings.budget)} ₽`, '🎯')}
      ${kpi('Поездка: ₽/км', tripPerKm, ' ₽', 'топливо, жильё, еда / пробег', '📏', 1)}
      ${kpi('В день в дороге', tripDays ? tripAll / tripDays : 0, ' ₽', `${tripDays} дн. с тратами`, '📅')}
    </section>
    <section class="grid two">
      <div class="card"><div class="card-h"><h3>По статьям</h3><span class="muted small">нажмите на сектор — фильтр</span></div>${C.donut(byCat, { act: 'cf', sel: cf, legend: 10, pct: true, empty: 'Добавьте первый расход — здесь появится диаграмма' })}${cf ? `<div class="btns"><button class="btn sm go" data-act="cf-open">Показать траты «${esc(catN(cf))}» →</button><button class="btn sm ghost" data-act="cf-clear">Сбросить</button></div>` : ''}</div>
      <div class="card"><div class="card-h"><h3>План и факт</h3><button class="btn sm ghost" data-tab="expenses" data-sub="plan">Таблица</button></div>${C.planFact(pf.slice(0, 12), { act: 'cf', sel: cf, empty: 'Задайте план статей' })}<div class="chart-leg"><span><i class="pl-i"></i>план</span><span><i style="background:var(--accent)"></i>факт</span><span><i style="background:#e5484d"></i>перерасход</span></div></div>
    </section>
    <section class="card"><div class="card-h"><h3>Накопительно и бюджет</h3></div>${C.line(series, { wide: window.innerWidth > 700, empty: 'График появится после двух расходов' })}</section>
    <section class="grid two">
      <div class="card"><div class="card-h"><h3>В дороге по дням</h3><span class="muted small">${cf ? 'по фильтру' : 'без покупки машины'} · цвет = статья</span></div>${C.bars(dayItems, { empty: 'Здесь будут траты по дням' })}</div>
      <div class="card"><div class="card-h"><h3>По этапам маршрута</h3><span class="muted small">поездка и ТО</span></div>${C.bars(stItems, { values: true, act: 'flt', empty: 'Укажите этап в расходе или дату этапа — траты разложатся по маршруту' })}<p class="muted small">Нажмите на столбик — откроется список трат этапа.</p></div>
    </section>
    <section class="grid two">
      <div class="card"><div class="card-h"><h3>Расход топлива, л/100 км</h3></div>${C.line([{ name: 'л/100', color: '#2fb3a0', points: fs.windows.map(w => ({ x: new Date(w.date + 'T12:00'), y: w.cons, label: `${C.fmt(w.dist)} км` })) }], { zero: false, min: 1, fmtY: v => fmt1(v), empty: 'Нужно минимум 2 полных бака' })}</div>
      <div class="card"><div class="card-h"><h3>Топливо: ₽ на км</h3></div>${C.line([{ name: '₽/км', color: '#f2a93b', points: perKm }], { zero: false, min: 1, fmtY: v => fmt1(v), empty: 'Нужно минимум 2 полных бака' })}</div>
    </section>
    <section class="grid two">
      <div class="card"><div class="card-h"><h3>Валюты</h3></div>${C.donut(curItems, { pct: true, center: 'в рублях', empty: 'Пока нет расходов' })}</div>
      <div class="card"><div class="card-h"><h3>Группы расходов</h3></div>${C.donut(grp, { pct: true, center: cf ? 'по фильтру' : '₽ всего', empty: 'Пока нет расходов' })}</div>
    </section>`;
  }

  // ----- Расходы -----
  function vExpenses() {
    const t = totals(); const f = ui.filter, q = ui.q.toLowerCase();
    const stF = f.startsWith('st:') ? f.slice(3) : null;
    const list = t.sp.filter(s => (f === 'all' || (stF ? spendStage(s) === stF : (catById(s.cat).group === f || s.cat === f))) && (!q || (s.desc + ' ' + catById(s.cat).name + ' ' + (s.place || '') + ' ' + ((s.geo && s.geo.name) || '')).toLowerCase().includes(q)));
    const byDay = {}; list.forEach(s => (byDay[s.date] = byDay[s.date] || []).push(s));
    const chips = [['all', 'Все']].concat(Object.entries(D.GROUPS).map(([k, g]) => [k, g.icon + ' ' + g.short]));
    const rows = Object.keys(byDay).sort().reverse().map(d => `<div class="day"><div class="day-h"><span>${dlong(d) || 'Без даты'}</span><b>${rub(byDay[d].reduce((a, s) => a + s.rub, 0))}</b></div>${byDay[d].map(s => {
      const c = catById(s.cat), sid = spendStage(s), sn = sid && (state.stages.find(x => x.id === sid) || {}).name; return `<div class="row" role="button" tabindex="0" data-act="edit-${s.src}" data-id="${s.id}"><span class="row-ic" style="background:${catColor(s.cat)}22;color:${catColor(s.cat)}">${c.icon}</span><span class="row-m"><b>${esc(s.desc || c.name)}</b><small>${sn ? `<a class="st-chip" data-act="goto-stage" data-id="${sid}">${esc(sn.split(' (')[0])}</a> · ` : ''}${esc(c.name)}${s.place ? ' · ' + esc(s.place) : ''}${s.geo && s.geo.name && s.geo.name !== s.place ? ' · 📍' + esc(s.geo.name) : ''}${s.src !== 'exp' ? ' · из журнала ' + (s.src === 'fuel' ? 'заправок' : 'ТО') : ''}${s.demo ? ' · демо' : ''}</small></span><span class="row-v"><b>${rub(s.rub)}</b>${s.cur && s.cur !== 'RUB' ? `<small>${C.fmt(s.amount)} ${D.CURRENCIES[s.cur]}</small>` : ''}</span>${s.geo ? `<button class="row-map" data-act="exp-map" data-id="${s.id}" title="Показать на карте" aria-label="На карте">🗺</button>` : ''}</div>`; }).join('')}</div>`).join('');
    const planRows = Object.entries(D.GROUPS).map(([g, G]) => `<tr class="grp"><td colspan="4">${G.icon} ${G.name}</td></tr>` + cats().filter(c => c.group === g).map(c => { const fact = t.byCat[c.id] || 0, diff = (c.plan || 0) - fact;
      return `<tr><td><button class="link" data-act="edit-cat" data-id="${c.id}">${c.icon} ${esc(c.name)}</button></td><td><input class="plan-in" inputmode="numeric" data-plan="${c.id}" value="${c.plan ? C.fmt(c.plan) : ''}" placeholder="0" aria-label="План"></td><td class="r">${C.fmt(Math.round(fact))}</td><td class="r ${diff < 0 ? 'neg' : 'pos'}">${fact || c.plan ? (diff < 0 ? '−' : '') + C.fmt(Math.abs(Math.round(diff))) : '—'}</td></tr>`; }).join('')).join('');
    const extraChip = stF ? `<button class="chip on" data-filter="all">🗺️ ${esc((state.stages.find(x => x.id === stF) || {}).name || stF)} ✕</button>` : (f !== 'all' && !D.GROUPS[f] ? `<button class="chip on" data-filter="all">${esc(catById(f).icon + ' ' + catById(f).name)} ✕</button>` : '');
    return `<section class="card"><div class="toolbar"><div class="chips">${chips.map(([k, n]) => `<button class="chip ${f === k ? 'on' : ''}" data-filter="${k}">${n}</button>`).join('')}${extraChip}</div><input class="search" type="search" placeholder="Поиск…" value="${esc(ui.q)}" data-q></div>
      <div class="list-sum"><span>${list.length} записей</span><b>${rub(list.reduce((a, s) => a + s.rub, 0))}</b></div>
      ${rows || `<div class="chart-empty">Расходов пока нет. Нажмите ＋, чтобы добавить первый.</div>`}</section>
      <section class="card" id="plan"><div class="card-h"><h3>План / факт по статьям</h3><button class="btn sm ghost" data-act="add-cat">＋ Статья</button></div>
      <p class="muted small">План — ориентир из мастер-плана (гибрид ≈2,3 млн ¥). Меняйте прямо в таблице, сумма сохраняется сразу.</p>
      <div class="table-wrap"><table class="plan"><thead><tr><th>Статья</th><th>План, ₽</th><th class="r">Факт</th><th class="r">Остаток</th></tr></thead><tbody>${planRows}</tbody>
      <tfoot><tr><td>Итого</td><td>${C.fmt(t.planAll)}</td><td class="r">${C.fmt(Math.round(t.all))}</td><td class="r ${t.planAll - t.all < 0 ? 'neg' : 'pos'}">${C.fmt(Math.round(t.planAll - t.all))}</td></tr></tfoot></table></div></section>`;
  }

  // ----- Топливо -----
  function vFuel() {
    const fs = fuelStats();
    const rows = fs.F.slice().reverse().map(f => `<button class="row" data-act="edit-fuel" data-id="${f.id}"><span class="row-ic fuel">${f.full ? '⛽' : '½'}</span><span class="row-m"><b>${fmt1(f.liters)} л × ${fmt1(f.price)} ₽</b><small>${dshort(f.date)} · ${C.fmt(f.odo)} км${f.station ? ' · ' + esc(f.station) : ''}${f.full ? '' : ' · неполный'}${f.demo ? ' · демо' : ''}</small></span><span class="row-v"><b>${rub(f.total)}</b>${fs.per[f.id] ? `<small class="cons">${fmt1(fs.per[f.id])} л/100</small>` : ''}</span></button>`).join('');
    return `<section class="grid kpis">
      ${kpi('Средний расход', fs.avg, ' л/100', 'метод «полный → полный»', '⛽', 1)}
      ${kpi('Стоимость км', fs.perKm, ' ₽', 'только топливо', '📏', 2)}
      ${kpi('Пройдено', fs.dist, ' км', `по журналу заправок`, '🧭')}
      ${kpi('Залито', fs.liters, ' л', `на ${rub(fs.cost)}`, '🛢️', 1)}
    </section>
    <section class="grid two"><div class="card"><div class="card-h"><h3>Расход л/100 км</h3></div>${C.line([{ name: 'л/100', color: '#2fb3a0', points: fs.windows.map(w => ({ x: new Date(w.date + 'T12:00'), y: w.cons })) }], { zero: false, min: 1, fmtY: v => fmt1(v), empty: 'Заправьтесь до полного бака дважды — появится расход' })}</div>
    <div class="card"><div class="card-h"><h3>Цена литра</h3></div>${C.line([{ name: '₽/л', color: '#f2a93b', points: fs.F.map(f => ({ x: new Date(f.date + 'T12:00'), y: f.price, label: f.station })) }], { zero: false, min: 2, fmtY: v => fmt1(v), empty: 'Нужно минимум 2 заправки' })}</div></section>
    <section class="card"><div class="card-h"><h3>Журнал заправок</h3><button class="btn sm" data-act="add-fuel">⛽ Заправка</button></div>
    <p class="muted small">Расход считается только между двумя <b>полными</b> баками; литры неполных заправок прибавляются к следующему окну. Все заправки автоматически попадают в расходы «Топливо».</p>
    ${rows || '<div class="chart-empty">Заправок пока нет</div>'}</section>`;
  }

  // ----- Маршрут -----
  function layerChips() {
    const P = allPois(); const cnt = {}; P.forEach(p => cnt[p.layer] = (cnt[p.layer] || 0) + 1);
    return `<div class="layer-chips" role="group" aria-label="Слои карты">${LORDER.filter(k => cnt[k] || k === 'user').map(k => { const L = LAYERS[k]; return `<button class="lchip ${layerOn(k) ? 'on' : ''}" data-act="layer" data-id="${k}" style="--lc:${L.color}" aria-pressed="${layerOn(k)}"><span>${L.icon}</span>${esc(L.short || L.name)}<b>${cnt[k] || 0}</b></button>`; }).join('')}
      ${Object.entries(OVER).map(([k, L]) => { const n = k === 'spend' ? spends().filter(x => x.geo).length : live(state.track).length; return `<button class="lchip ov ${layerOn(k) ? 'on' : ''}" data-act="layer" data-id="${k}" style="--lc:${L.color}" aria-pressed="${layerOn(k)}"><span>${L.icon}</span>${L.short}<b>${n}</b></button>`; }).join('')}
      <button class="lchip all" data-act="layers-all">${LORDER.every(layerOn) ? 'Скрыть все' : 'Все слои'}</button></div>`;
  }
  function keyPois() {
    return allPois().filter(p => isFinite(p.lat) && (p.pk || p.must || p.layer === 'sleep' || p.layer === 'user')).sort((a, b) => (a.km == null ? 1e9 : a.km) - (b.km == null ? 1e9 : b.km));
  }
  function routeListHTML() {
    const st = stagesSorted(), sk = stageKms(), here = geoFresh() ? ui.geo : null, keys = keyPois();
    let n = 0;
    const rows = st.map((s, i) => {
      const pts = keys.filter(p => poiStage(p) === s.id);
      const on = (here && here.stage === s.id) || ui.stage === s.id;
      return `<li class="rr-st ${s.done ? 'done' : ''} ${on ? 'on' : ''} ${ui.stage === s.id ? 'sel' : ''}" data-act="sel-stage" data-id="${s.id}" style="--tc:${D.THEMES[s.theme].accent}">
        <button class="rr-sh" data-act="sel-stage" data-id="${s.id}"><span class="rr-n">${s.done ? '✓' : (i + 1)}</span><span class="rr-t"><b>${esc(s.name)}</b><small>${(() => { const a = sk[i].km, last = !sk[i + 1]; if (last) return (i ? 'финиш · ' : '') + 'км ' + C.fmt(a); return (i ? '' : 'старт · ') + 'км ' + C.fmt(a) + '–' + C.fmt(sk[i + 1].km); })()}${here && here.stage === s.id ? ' · вы здесь' : ''}</small></span></button>
        ${pts.length ? `<ol class="rr-pts">${pts.map(p => { n++; const L = LAYERS[p.layer] || LAYERS.user; return `<li class="${ui.poi === p.id ? 'sel' : ''} ${p.visited ? 'vis' : ''}" data-act="list-poi" data-id="${p.id}"><i>${L.icon}</i><span><b><em>${n}</em> ${esc(p.name)}</b><small>${p.km != null ? 'км ' + C.fmt(p.km) : L.name}${p.must ? ' · заправка' : ''}</small></span></li>`; }).join('')}</ol>` : ''}</li>`;
    }).join('');
    return `<aside id="route-rail" class="route-rail ${ui.listOpen ? 'open' : ''}" aria-label="Список точек маршрута"><div class="rr-h"><div><h3>Точки маршрута</h3><small class="muted">${n} мест по порядку · ${st.length} этапов</small></div><button class="ib" data-act="list-close" aria-label="Скрыть список">✕</button></div>
      ${here ? `<div class="rr-here">📍 км ${C.fmt(here.km)} · ${(state.stages.find(x => x.id === here.stage) || {}).name || ''}</div>` : ''}
      <ol class="rr-ol">${rows}</ol></aside>`;
  }
  function scrollRail() {
    const rail = $('#route-rail'); if (!rail) return;
    const el = rail.querySelector('.rr-pts li.sel') || rail.querySelector('.rr-st.sel') || rail.querySelector('.rr-st.on');
    if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  function showPoiOnMap(p, toMap) {
    if (!p) return; ui.poi = p.id; ui.stage = poiStage(p); mapSelKey = selKey();
    if (ui.tab !== 'route' && !toMap) { openMapInfo(p); YS.soft(); return; }
    if (ui.tab !== 'route') { go('route'); setTimeout(() => showPoiOnMap(p, true), 120); return; }
    if (map) { const b = map.getBounds && map.getBounds(); const vis = b && b.contains && b.contains([p.lat, p.lng]);
      if (!vis && map.getZoom() < 10) map.setView([p.lat, p.lng], 11, { animate: true });
      else if (!vis) map.panTo([p.lat, p.lng], { animate: true });
      openMapInfo(p); applyTheme(); const row = document.querySelector(`.rr-pts li[data-id="${p.id}"]`); if (row) { $$('.rr-pts li.sel').forEach(x => x.classList.remove('sel')); row.classList.add('sel'); row.scrollIntoView({ block: 'nearest' }); } }
    else render();
  }
  function vRoute() {
    const st = stagesSorted(), rk = routeKm(); const sel = ui.stage && state.stages.find(s => s.id === ui.stage);
    const timeline = st.map((s, i) => `<button class="tl ${s.done ? 'done' : ''} ${sel && sel.id === s.id ? 'sel' : ''} ${rk.next && rk.next.id === s.id ? 'next' : ''} ${geoFresh() && ui.geo.stage === s.id ? 'here' : ''}" data-act="sel-stage" data-id="${s.id}" style="--tc:${D.THEMES[s.theme].accent}"><span class="tl-dot">${s.done ? '✓' : i + 1}</span><span class="tl-n">${esc(s.name)}</span><span class="tl-k">${i ? C.fmt(s.km) + ' км' : 'старт'}</span></button>`).join('');
    const g = geoFresh() ? ui.geo : null;
    return `<section class="card map-card"><div class="card-h"><h3>Карта маршрута</h3><div class="h-btns"><button class="btn sm ghost ${ui.listOpen ? 'on' : ''}" data-act="list-toggle" title="Полный список точек по порядку">☰ Список</button><button id="follow-b" class="btn sm ghost ${ui.follow ? 'on' : ''}" data-act="follow" title="Следить за мной">🧭 Следить</button><div class="seg-ctl"><button class="${ui.mapMode === 'map' ? 'on' : ''}" data-map="map">Карта</button><button class="${ui.mapMode === 'scheme' ? 'on' : ''}" data-map="scheme">Схема</button></div></div></div>
      ${layerChips()}
      <div class="map-layout ${ui.listOpen ? 'list-on' : 'list-off'}" id="map-layout">${routeListHTML()}
      <div id="map-wrap" class="map-wrap ${ui.mapMode}"><div id="map" class="map ${ui.mapMode}">${ui.mapMode === 'scheme' || !window.L ? schemeSVG() : ''}</div>${ui.mapMode === 'map' && window.L ? '<button class="map-fs" data-act="map-fs" title="Карта на весь экран" aria-label="Карта на весь экран">⛶</button><button class="map-list-b" data-act="list-toggle" title="Список точек" aria-label="Список точек">☰</button><div id="map-info" class="map-info" hidden></div>' : ''}</div></div>
      ${ui.pickPoi ? `<div class="pick-hint">👆 Коснитесь карты, чтобы поставить место <button class="btn sm ghost" data-act="pick-cancel">Отмена</button></div>` : `<div class="muted small map-hint">Долгое нажатие (или правый клик) на карте — добавить своё место. Числа в кружках — сгруппированные точки, приблизьте карту.</div>`}
      ${g ? `<div class="geo-line">📍 ${esc((state.stages.find(s => s.id === g.stage) || {}).name || '')} · км ${C.fmt(g.km)}${g.off > 3 ? ` · ${C.fmt(g.off)} км от трассы` : ''} · точность ±${C.fmt(g.acc)} м · ${new Date(g.ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}${nextFuelText(g.km)}</div>` : ''}
      <div class="route-prog"><div class="bar-track"><div class="bar-fill" style="width:${rk.total ? rk.done / rk.total * 100 : 0}%"></div></div><div class="hb-row small"><span>Пройдено ${C.fmt(rk.done)} км</span><span>всего ≈${C.fmt(rk.total)} км</span></div></div>
      <div class="map-tools"><button class="btn sm ghost" data-act="osrm">🛣️ Перестроить по дорогам</button><span class="muted small">${cache.road ? 'Линия по дорогам обновлена (OSRM)' : 'Линия по дорогам встроена (OSRM)'} · ${allPois().length} точек в базе</span></div></section>
      <section class="timeline">${timeline}</section>
      ${sel ? stageCard(sel) + diaryCard(sel.id) : diaryCard() + `<section class="card"><p class="muted">Выберите этап на ленте или на карте: откроются заправки, кафе и места этапа, а панорама сменится. «📍 Где я» вверху сам определит этап по GPS.</p></section>`}`;
  }
  function diaryCard(stId) {
    const T = trackPts(), last = T[T.length - 1];
    const items = live(state.diary).filter(d => !stId || d.stage === stId).sort((a, b) => b.t - a.t).slice(0, 40);
    const ic = { visit: '✓', checkin: '📍', stage: '🏁', arrive: '🛬', note: '📝' };
    return `<section class="card diary"><div class="card-h"><h3>📔 Дневник поездки${stId ? ' · этап' : ''}</h3><div class="h-btns"><button class="btn sm ghost" data-act="checkin">📍 Я здесь</button><button class="btn sm ghost" data-act="add-note">📝 Заметка</button></div></div>
      ${last ? `<div class="trk-sum" data-act="trk-last"><span class="pulse-dot"></span><div><b>Последняя точка: ${esc(last.name || (state.stages.find(x => x.id === stageOfKm(onRoad(last.lat, last.lng).km)) || {}).name || '')}</b><small>${new Date(last.t).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${T.length} точек трека${sync.track ? ' · запись включена' : ''}</small></div><span>🗺️</span></div>` : `<p class="muted small">Включите «Записывать трек» в настройках облака или нажимайте «📍 Я здесь» — точки появятся на карте, их увидят близкие по коду поездки.</p>`}
      ${items.length ? `<ol class="dia">${items.map(d => `<li data-act="dia-go" data-id="${d.id}"><i>${ic[d.kind] || '•'}</i><div><b>${esc(d.name || '')}</b>${d.note ? `<p>${esc(d.note)}</p>` : ''}<small>${new Date(d.t).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${d.by ? ' · ' + esc(d.by) : ''}</small></div></li>`).join('')}</ol>` : '<p class="muted small">Записей пока нет. Отмечайте места «✓ Были», проходите этапы, делайте чек-ины — всё соберётся здесь.</p>'}</section>`;
  }
  function nextFuelText(km) { const f = allPois().filter(p => p.layer === 'fuel' && p.km > km + 1 && (p.off || 0) < 5).sort((a, b) => a.km - b.km)[0]; return f ? ` · ⛽ следующая АЗС через ≈${C.fmt(f.km - km)} км (${esc(f.name)})` : ''; }
  function stageCard(s) {
    const T = D.THEMES[s.theme]; const P = allPois().filter(p => poiStage(p) === s.id).sort((a, b) => (a.km || 0) - (b.km || 0));
    const tips = (PDB.tips || []).filter(t => t.stage === s.id);
    const groups = LORDER.map(k => [k, P.filter(p => p.layer === k)]).filter(([, a]) => a.length);
    const row = (p) => { const L = LAYERS[p.layer] || LAYERS.user, ph = phOf(p); return `<div class="prow ${p.visited ? 'vis' : ''} ${ui.poi === p.id ? 'sel' : ''} ${p.must ? 'must' : ''} ${ph.length ? 'has-ph' : ''}" data-act="sel-poi" data-id="${p.id}">${ph.length && p.pk ? `<span class="prow-ph">${imgTag(ph[0], 330, '')}</span>` : `<span class="prow-ic" style="--lc:${L.color}">${L.icon}</span>`}<span class="prow-m"><b>${esc(p.name)}</b><small>${p.km != null ? 'км ' + C.fmt(p.km) : ''}${p.must ? ' · ⚠️ обязательно заправиться' : ''}${p.what ? ' · ' + esc(p.what.slice(0, 90)) : p.tip || p.desc ? ' · ' + esc(p.tip || p.desc) : ''}</small></span><button class="vis-b" data-act="visit-poi" data-id="${p.id}" title="Посетили">${p.visited ? '✓' : '○'}</button></div>`; };
    const selP = ui.poi && poiById(ui.poi);
    return `<section class="card stage-card" style="--tc:${T.accent}"><div class="card-h"><div><div class="muted small">${esc(T.name)} · ${s.order ? C.fmt(s.km) + ' км от предыдущего' : 'старт'}</div><h3>${esc(s.name)}</h3></div>
      <div class="h-btns"><button class="btn sm ${s.done ? '' : 'ghost'}" data-act="toggle-stage" data-id="${s.id}">${s.done ? '✓ Пройден' : 'Отметить пройденным'}</button><button class="btn sm ghost" data-act="edit-stage" data-id="${s.id}">✎</button></div></div>
      <p>${esc(s.desc)}</p>${s.food ? `<div class="food">🍽️ <b>Попробовать:</b> ${esc(s.food)}</div>` : ''}${s.notes ? `<div class="note">📝 ${esc(s.notes)}</div>` : ''}${s.date ? `<div class="muted small">📅 ${dlong(s.date)}</div>` : ''}
      ${(() => { const R0 = (PK.regions || {})[s.id]; return R0 ? `<div class="now-chips">${R0.tz ? `<span>🕒 ${esc(R0.tz)}</span>` : ''}${R0.road ? `<span>🛣️ ${esc(R0.road)}</span>` : ''}</div><ul class="now-facts">${R0.facts.map(f => `<li>${esc(f)}</li>`).join('')}</ul>` : ''; })()}
      ${(() => { const ph = P.filter(p => p.pk && p.ph && p.ph.length); return ph.length ? `<div class="now-strip">${ph.map(p => `<button class="ns-i" data-act="lightbox" data-id="${p.id}" data-i="0">${imgTag(p.ph[0], 330, p.name)}<span>${esc(p.name)}</span></button>`).join('')}</div>` : ''; })()}
      ${(() => { const sp = spends().filter(x => spendStage(x) === s.id); if (!sp.length) return `<div class="st-sp muted small">💸 Трат на этом этапе пока нет — добавьте их кнопкой «＋», этап подставится по GPS.</div>`; return `<div class="st-sp"><div class="card-h"><h4>💸 Траты этапа: ${rub(sp.reduce((a, x) => a + x.rub, 0))} · ${sp.length}</h4><button class="btn sm ghost" data-act="flt" data-id="st:${s.id}">Все →</button></div>${sp.slice(0, 5).map(x => `<div class="sp-row" data-act="${x.geo ? 'exp-map' : 'edit-' + x.src}" data-id="${x.id}"><span>${catById(x.cat).icon}</span><b>${esc(String(x.desc || catById(x.cat).name).replace(/^\[демо\]\s*/, ''))}</b><em>${rub(x.rub)}</em></div>`).join('')}</div>`; })()}
      <div class="btns"><button class="btn sm ghost" data-act="dl-stage" data-id="${s.id}">⬇ Фото этапа офлайн</button></div>
      ${selP && poiStage(selP) === s.id ? `<div class="inset" id="poi-inset">${poiHTML(selP, true)}</div>` : ''}
      ${tips.length ? `<div class="tips"><h4>Советы перегонщиков</h4>${tips.map(t => `<div class="tip">⚠️ ${esc(t.text)} <a href="${esc((PDB.sources[t.src] || {}).u || '#')}${t.t ? '&t=' + t.t : ''}" target="_blank" rel="noopener" class="muted small">${esc((PDB.sources[t.src] || {}).n || '')}${t.t ? ' · ' + (t.t >= 3600 ? Math.floor(t.t / 3600) + ':' + String(Math.floor(t.t / 60) % 60).padStart(2, '0') : Math.floor(t.t / 60)) + ':' + String(t.t % 60).padStart(2, '0') : ''} ↗</a></div>`).join('')}</div>` : ''}
      <div class="card-h"><h4>Места этапа (${P.length})</h4><button class="btn sm ghost" data-act="add-poi" data-stage="${s.id}">＋ Своё место</button></div>
      ${groups.map(([k, a]) => `<details class="pgroup" ${['fuel', 'food', 'hot', 'view'].includes(k) || a.length < 6 ? 'open' : ''}><summary><span style="color:${LAYERS[k].color}">${LAYERS[k].icon}</span> ${LAYERS[k].name} <b>${a.length}</b></summary>${a.map(row).join('')}</details>`).join('') || '<p class="muted small">Мест пока нет — добавьте свои.</p>'}</section>`;
  }
  // офлайн-схема
  function proj(lat, lng) { return [(lng - 79.5) / (137 - 79.5) * 1000, (57.5 - lat) / (57.5 - 41.5) * 440]; }
  function schemeSVG() {
    const st = stagesSorted(); const pts = st.map(s => proj(s.lat, s.lng)); const rk = routeKm();
    const baikal = [[51.5, 104.0], [51.9, 105.5], [52.6, 106.6], [53.3, 107.6], [54.3, 108.8], [55.3, 109.4], [55.75, 109.6], [55.5, 109.0], [54.6, 108.3], [53.5, 107.0], [52.7, 106.0], [51.8, 104.6]].map(p => proj(p[0], p[1]).join(',')).join(' ');
    const amur = [[52.9, 120.8], [53.4, 123.5], [52.5, 126.0], [50.3, 127.5], [49.0, 129.5], [47.9, 131.5], [48.4, 135.0], [50.5, 137]].map(p => proj(p[0], p[1]).join(',')).join(' ');
    const segs = roadSegments().map(g => `<polyline points="${g.pts.map(p => proj(p[0], p[1]).map(v => v.toFixed(1)).join(',')).join(' ')}" class="${g.stage.done ? 'seg-done' : 'seg-todo'}" fill="none"/>`).join('');
    const pois = allPois().filter(p => layerOn(p.layer) && p.lng > 79.5).map(p => { const [x, y] = proj(p.lat, p.lng); const L = LAYERS[p.layer] || LAYERS.user; return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${p.must ? 4.2 : 2.8}" class="sch-poi ${p.visited ? 'v' : ''} ${p.must ? 'must' : ''}" style="fill:${L.color}" data-act="sel-poi" data-id="${p.id}"><title>${esc(L.icon + ' ' + p.name)}</title></circle>`; }).join('')
      + (geoFresh() ? (() => { const [x, y] = proj(ui.geo.lat, ui.geo.lng); return `<g class="sch-geo"><circle cx="${x}" cy="${y}" r="14" class="pulse"/><circle cx="${x}" cy="${y}" r="6"/></g>`; })() : '');
    const dots = st.map((s, i) => { const [x, y] = pts[i]; const up = i % 2; return `<g class="sch-st ${s.done ? 'done' : ''} ${ui.stage === s.id ? 'sel' : ''}" data-act="sel-stage" data-id="${s.id}"><circle cx="${x}" cy="${y}" r="${ui.stage === s.id ? 10 : 7}" style="fill:${D.THEMES[s.theme].accent}"/><text x="${x}" y="${y + (up ? -14 : 22)}" text-anchor="middle">${esc(s.name.split(' (')[0])}</text></g>`; }).join('');
    return `<svg viewBox="0 0 1000 440" class="scheme"><rect width="1000" height="440" class="sch-bg"/><polyline points="${amur}" class="sch-river"/><polygon points="${baikal}" class="sch-lake"/><text x="${proj(54.2, 109.6)[0]}" y="${proj(54.2, 109.6)[1]}" class="sch-lbl">Байкал</text><text x="${proj(49.4, 129.9)[0]}" y="${proj(49.4, 129.9)[1]}" class="sch-lbl">Амур</text>${segs}${pois}${dots}<text x="990" y="430" text-anchor="end" class="sch-lbl small">схема без интернета · ≈${C.fmt(rk.total)} км</text></svg>`;
  }
  // линия маршрута: по дорогам (OSRM, встроенная или построенная), иначе по прямой; разбита на отрезки этапов
  function roadSegments() {
    const st = stagesSorted(); const sig = st.map(s => s.id + s.lat + s.lng).join();
    const seedSig = D.STAGES.map(s => s.id + s.lat + s.lng).join();
    const road = cache.road && cache.road.sig === sig ? cache.road.pts : (sig === seedSig && D.ROAD ? D.ROAD : null);
    if (!road) return st.slice(1).map((s, i) => ({ stage: s, pts: [[st[i].lat, st[i].lng], [s.lat, s.lng]] }));
    let from = 0; const idx = st.map((s, k) => { if (k === 0) return 0; if (k === st.length - 1) return road.length - 1; let best = from, bd = 1e9; for (let j = from; j < road.length; j++) { const d = (road[j][0] - s.lat) ** 2 + (road[j][1] - s.lng) ** 2; if (d < bd) { bd = d; best = j; } } from = best; return best; });
    return st.slice(1).map((s, i) => ({ stage: s, pts: road.slice(idx[i], idx[i + 1] + 1) }));
  }
  let map = null, tileErr = 0, tileOk = 0;
  let mapWrap = null, mapSelKey = null, stageLayer = null;
  function destroyMap() { if (map) { ui.mapView = { c: map.getCenter(), z: map.getZoom() }; if (mapFsOn()) mapFs(false); map.remove(); map = null; mapWrap = null; } }
  const selKey = () => ui.poi ? 'p:' + ui.poi : ui.stage ? 's:' + ui.stage : '';
  // вид карты меняем только по явному действию (выбор этапа/места, «показать на карте», слежение) — не при каждой перерисовке
  function applyMapFocus(first) {
    const st = stagesSorted(), k = selKey(), sel = ui.poi ? poiById(ui.poi) : ui.stage ? state.stages.find(s => s.id === ui.stage) : null;
    if (ui.focus) { const f = ui.focus; ui.focus = null; map.setView([f.lat, f.lng], 14); setTimeout(() => { const m = spendMarks[f.id] || trackMarks[f.id]; if (m) m.openPopup(); }, 250); }
    else if (sel && k !== mapSelKey) map.setView([sel.lat, sel.lng], ui.poi ? Math.max(13, first ? 0 : map.getZoom()) : 9);
    else if (first) { if (ui.follow && geoFresh()) map.setView([ui.geo.lat, ui.geo.lng], 12); else if (ui.mapView) map.setView(ui.mapView.c, ui.mapView.z); else map.fitBounds(L.latLngBounds(st.map(s => [s.lat, s.lng])), { padding: [20, 20] }); }
    mapSelKey = k;
  }
  function drawStages() {
    if (!map) return; if (stageLayer) map.removeLayer(stageLayer); stageLayer = L.layerGroup();
    stagesSorted().forEach((s, i) => {
      const m = L.marker([s.lat, s.lng], { icon: L.divIcon({ className: '', html: `<div class="mk ${s.done ? 'done' : ''} ${ui.stage === s.id ? 'sel' : ''}" style="--tc:${D.THEMES[s.theme].accent}">${s.done ? '✓' : i + 1}</div>`, iconSize: [34, 34], iconAnchor: [17, 17] }), zIndexOffset: 300 });
      m.bindTooltip(esc(s.name), { direction: 'top', offset: [0, -14] }); m.on('click', () => selectStage(s.id)); stageLayer.addLayer(m); });
    stageLayer.addTo(map);
  }
  function afterRoute() {
    if (ui.mapMode !== 'map' || !window.L) { if (map) destroyMap(); return; }
    const ph = $('#map-wrap');
    if (map && mapWrap && ph && ph !== mapWrap) { // перерисовка вкладки: возвращаем ту же карту (зум и положение сохраняются)
      ph.replaceWith(mapWrap); map.invalidateSize(false); drawStages(); drawPois(); drawSpends(); drawTrack(); drawGeo(); applyMapFocus(false); refreshMapInfo(); setTimeout(scrollRail, 80); return; }
    const el = $('#map'); destroyMap(); tileErr = 0; tileOk = 0; mapWrap = ph; mapSelKey = null;
    map = L.map(el, { zoomControl: true, attributionControl: true, tap: true, wheelPxPerZoomLevel: 90, zoomSnap: 0.5, bounceAtZoomLimits: false });
    map.on('moveend zoomend', () => { if (map) ui.mapView = { c: map.getCenter(), z: map.getZoom() }; });
    L.DomEvent.disableClickPropagation($('#map-info', mapWrap)); L.DomEvent.disableScrollPropagation($('#map-info', mapWrap));
    const TILES = [
      ['https://tile.openstreetmap.org/{z}/{x}/{y}.png', '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'],
      ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', 'Tiles © Esri · © OpenStreetMap']];
    let ti = cache.tileIdx || 0, tl;
    const addTiles = () => {
      if (tl) map.removeLayer(tl); tileErr = 0; tileOk = 0;
      tl = L.tileLayer(TILES[ti][0], { maxZoom: 18, attribution: TILES[ti][1], className: 'osm-tiles' }).addTo(map);
      tl.on('tileload', () => tileOk++);
      tl.on('tileerror', () => { tileErr++; if (tileErr >= 6 && !tileOk) {
        if (navigator.onLine && ti < TILES.length - 1) { ti++; cache.tileIdx = ti; addTiles(); return; }
        toast('Нет интернета — показываю схему маршрута'); ui.mapMode = 'scheme'; destroyMap(); render(); } });
    };
    addTiles();
    roadSegments().forEach(g => L.polyline(g.pts, { weight: g.stage.done ? 6 : 4, opacity: g.stage.done ? .95 : .75, dashArray: g.stage.done ? null : '8 8', className: 'route-line' + (g.stage.done ? ' done' : ''), interactive: false }).addTo(map));
    drawStages(); drawPois(); drawSpends(); drawTrack();
    map.on('popupopen', (e) => { const el = e.popup.getElement(); if (YCON && el) { YCON.fix(el); } });
    map.on('click', (e) => { if (ui.pickPoi) { const d = ui.pickPoi; ui.pickPoi = null; d.lat = +e.latlng.lat.toFixed(5); d.lng = +e.latlng.lng.toFixed(5); render(); poiForm(d); } });
    map.on('contextmenu', (e) => { if (e.originalEvent && e.originalEvent.preventDefault) e.originalEvent.preventDefault(); const lat = +e.latlng.lat.toFixed(5), lng = +e.latlng.lng.toFixed(5); poiForm({ stage: stageOfKm(onRoad(lat, lng).km), layer: 'user', lat, lng }); });
    map.on('dragstart', () => { if (ui.follow) { stopFollow(); toast('Слежение выключено — вы сдвинули карту'); } });
    map.on('click', () => { if (!ui.pickPoi) closeMapInfo(); });
    drawGeo(); applyMapFocus(true); refreshMapInfo();
    setTimeout(() => { map && map.invalidateSize(); scrollRail(); }, 60);
  }
  // ---------- карточка точки поверх карты (тап по маркеру) ----------
  let infoId = null;
  const infoBox = () => $('#map-info');
  function openMapInfo(p) {
    let box = document.getElementById('map-info');
    if (!box) { box = document.createElement('div'); box.id = 'map-info'; box.className = 'map-info'; box.hidden = true; document.body.appendChild(box); }
    document.querySelectorAll('#map-info').forEach(el => { if (el !== box) el.remove(); });
    infoId = p.id;
    const onMap = ui.tab === 'route' && mapWrap && !!(document.getElementById('map-wrap'));
    const wide = !onMap || window.innerWidth >= 700 || !!(mapWrap && mapWrap.classList.contains('fs'));
    box.classList.toggle('panel', wide); box.classList.toggle('sheet', !wide); box.classList.toggle('modal', !onMap);
    box.classList.remove('drag', 'exp');
    box.style.maxHeight = ''; box.style.height = '';
    box.innerHTML = `<div class="mi-grab" aria-hidden="true"></div><button class="mi-x" data-act="map-info-x" aria-label="Закрыть">✕</button>${mapInfoHTML(p)}`;
    const host = (!onMap || (!wide && !(mapWrap && mapWrap.classList.contains('fs')))) ? document.body : (mapWrap || document.body);
    if (box.parentNode !== host) host.appendChild(box);
    box.hidden = false; box.scrollTop = 0; requestAnimationFrame(() => box.classList.add('on'));
    if (YCON) YCON.fix(box); YS.soft();
    if (!wide) initSheetDrag(box);
  }
  function initSheetDrag(box) {
    const grab = $('.mi-grab', box); if (!grab) return;
    let y0 = 0, h0 = 0, on = false;
    const setH = (h) => { const H = window.innerHeight; box.style.maxHeight = Math.max(160, Math.min(H * 0.92, h)) + 'px'; };
    const start = (e) => { on = true; y0 = e.clientY; h0 = box.offsetHeight; box.classList.add('drag'); try { grab.setPointerCapture(e.pointerId); } catch (err) { } };
    const move = (e) => { if (!on) return; setH(h0 - (e.clientY - y0)); e.preventDefault(); };
    const end = () => { if (!on) return; on = false; box.classList.remove('drag'); const h = box.offsetHeight, H = window.innerHeight;
      if (h < H * 0.22) { closeMapInfo(); ui.poi = null; mapSelKey = selKey(); }
      else if (h < H * 0.58) { box.classList.remove('exp'); setH(H * 0.48); }
      else { box.classList.add('exp'); setH(H * 0.88); } };
    grab.addEventListener('pointerdown', start); grab.addEventListener('pointermove', move);
    grab.addEventListener('pointerup', end); grab.addEventListener('pointercancel', end);
  }
  function closeMapInfo() { const box = infoBox(); infoId = null; if (!box) return; box.classList.remove('on'); box.hidden = true; box.innerHTML = ''; box.style.maxHeight = ''; if (mapWrap && box.parentNode !== mapWrap) mapWrap.appendChild(box); }
  function refreshMapInfo() { if (!infoId) return; const p = poiById(infoId); if (p) openMapInfo(p); else closeMapInfo(); }
  // ---------- карта на весь экран ----------
  const mapFsOn = () => !!(mapWrap && mapWrap.classList.contains('fs'));
  function mapFs(on) { if (!mapWrap) return; const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (on) { const rq = mapWrap.requestFullscreen || mapWrap.webkitRequestFullscreen; mapWrap.classList.add('fs'); document.body.classList.add('map-fs-on');
      if (rq && !/iPhone|iPod/.test(navigator.userAgent)) { try { const r = rq.call(mapWrap); if (r && r.catch) r.catch(() => { }); } catch (e) { } } }
    else { mapWrap.classList.remove('fs'); document.body.classList.remove('map-fs-on'); if (fsEl) { const ex = document.exitFullscreen || document.webkitExitFullscreen; try { const r = ex.call(document); if (r && r.catch) r.catch(() => { }); } catch (e) { } } }
    const b = $('.map-fs', mapWrap); if (b) { b.textContent = on ? '✕' : '⛶'; b.title = on ? 'Свернуть карту' : 'Карта на весь экран'; }
    [60, 250, 600].forEach(t => setTimeout(() => map && map.invalidateSize(), t)); if (!on && renderPending) setTimeout(render, 0); }
  const onFsChange = () => { const fsEl = document.fullscreenElement || document.webkitFullscreenElement; if (!fsEl && mapFsOn()) mapFs(false); };
  document.addEventListener('fullscreenchange', onFsChange); document.addEventListener('webkitfullscreenchange', onFsChange);
  let poiLayers = {}, geoLayer = null;
  function drawPois() {
    if (!map) return; Object.values(poiLayers).forEach(g => map.removeLayer(g)); poiLayers = {};
    const groups = {}; allPois().forEach(p => (groups[p.layer] = groups[p.layer] || []).push(p));
    Object.entries(groups).forEach(([k, arr]) => { const LY = LAYERS[k] || LAYERS.user;
      const grp = L.markerClusterGroup ? L.markerClusterGroup({ maxClusterRadius: 46, disableClusteringAtZoom: 12, showCoverageOnHover: false, spiderfyOnMaxZoom: true, zoomToBoundsOnClick: true, chunkedLoading: true,
        iconCreateFunction: (c) => L.divIcon({ className: '', html: `<div class="mk-cl" style="--lc:${LY.color}"><span>${LY.icon}</span><b>${c.getChildCount()}</b></div>`, iconSize: [44, 44], iconAnchor: [22, 22] }) }) : L.layerGroup();
      arr.forEach(p => { const ph = p.pk && p.ph && p.ph.length; const m = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: 'mk-hit', html: `<div class="mk-poi ${p.visited ? 'v' : ''} ${ui.poi === p.id ? 'sel' : ''} ${p.must ? 'must' : ''} ${ph ? 'ph' : ''}" style="--lc:${LY.color}">${LY.icon}</div>`, iconSize: [40, 40], iconAnchor: [20, 20] }), title: p.name, keyboard: false, riseOnHover: true });
        m.on('click', () => { ui.poi = p.id; mapSelKey = selKey(); openMapInfo(p); applyTheme(); }); grp.addLayer(m); });
      poiLayers[k] = grp; if (layerOn(k)) grp.addTo(map); });
  }
  let spendLayer = null, trackLayer = null, spendMarks = {}, trackMarks = {};
  function spendPopup(x) { const c = catById(x.cat); return `<div class="pp"><div class="pp-h"><span class="pp-ic" style="--lc:${catColor(x.cat)}">${c.icon}</span><div><b>${esc(String(x.desc || c.name).replace(/^\[демо\]\s*/, ''))}</b><div class="pp-s">${esc(c.name)} · ${dlong(x.date)}</div></div></div>
      <p class="sp-sum">${rub(x.rub)}${x.cur && x.cur !== 'RUB' ? ` <small>(${C.fmt(x.amount)} ${D.CURRENCIES[x.cur]})</small>` : ''}</p>${x.geo.name ? `<p class="muted small">📍 ${esc(x.geo.name)}</p>` : ''}
      <div class="pp-a"><button class="btn sm" data-act="edit-${x.src}" data-id="${x.id}">✎ Изменить</button>${spendStage(x) ? `<button class="btn sm ghost" data-act="goto-stage" data-id="${spendStage(x)}">Этап</button>` : ''}</div></div>`; }
  function drawSpends() {
    if (!map) return; if (spendLayer) { map.removeLayer(spendLayer); spendLayer = null; } spendMarks = {}; if (!layerOn('spend')) return;
    spendLayer = L.layerGroup(); spends().filter(x => x.geo && isFinite(x.geo.lat)).forEach(x => { const c = catById(x.cat);
      const m = L.marker([x.geo.lat, x.geo.lng], { icon: L.divIcon({ className: '', html: `<div class="mk-sp" style="--lc:${catColor(x.cat)}"><span>${c.icon}</span><b>${C.short(x.rub)}</b></div>`, iconSize: [54, 26], iconAnchor: [27, 13] }), title: x.desc || c.name, zIndexOffset: 400 });
      m.bindPopup(() => spendPopup(x), { maxWidth: 260 }); spendMarks[x.id] = m; spendLayer.addLayer(m); });
    spendLayer.addTo(map);
  }
  function trackPts() { return live(state.track).filter(t => isFinite(t.lat)).sort((a, b) => a.t - b.t); }
  function drawTrack() {
    if (!map) return; if (trackLayer) { map.removeLayer(trackLayer); trackLayer = null; } trackMarks = {}; if (!layerOn('track')) return;
    const T = trackPts(); if (!T.length) return; trackLayer = L.layerGroup();
    // разрывы трека больше 60 км не соединяем (пропуски сигнала)
    let seg = [], segs = [seg]; T.forEach((t, i) => { if (i && hav(T[i - 1].lat, T[i - 1].lng, t.lat, t.lng) > 60) { seg = []; segs.push(seg); } seg.push([t.lat, t.lng]); });
    segs.forEach(g => { if (g.length > 1) { L.polyline(g, { weight: 7, opacity: .25, className: 'trk-glow' }).addTo(trackLayer); L.polyline(g, { weight: 3.5, opacity: .95, className: 'trk-line' }).addTo(trackLayer); } });
    T.filter(t => t.k).forEach(t => { const m = L.marker([t.lat, t.lng], { icon: L.divIcon({ className: '', html: '<div class="mk-ci">📍</div>', iconSize: [26, 26], iconAnchor: [13, 24] }), zIndexOffset: 500 });
      m.bindPopup(`<div class="pp"><b>📍 Чек-ин</b><div class="pp-s">${new Date(t.t).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${t.by ? ' · ' + esc(t.by) : ''}</div>${t.name ? `<p>${esc(t.name)}</p>` : ''}${t.note ? `<p>💬 ${esc(t.note)}</p>` : ''}</div>`); trackMarks[t.id] = m; trackLayer.addLayer(m); });
    const last = T[T.length - 1], ago = Math.round((now() - last.t) / 6e4);
    const lm = L.marker([last.lat, last.lng], { icon: L.divIcon({ className: '', html: `<div class="mk-now"><i></i><span>🚙</span></div>`, iconSize: [40, 40], iconAnchor: [20, 20] }), zIndexOffset: 900, title: 'Последняя точка трека' });
    lm.bindPopup(`<div class="pp"><b>🚙 Последняя отметка</b><div class="pp-s">${ago < 2 ? 'только что' : ago < 120 ? ago + ' мин назад' : new Date(last.t).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${last.by ? ' · ' + esc(last.by) : ''}</div>${last.name ? `<p>${esc(last.name)}</p>` : ''}<p class="muted small">км ${C.fmt(Math.round(onRoad(last.lat, last.lng).km))} маршрута</p></div>`);
    trackMarks.last = lm; trackLayer.addLayer(lm); trackLayer.addTo(map);
  }
  function drawGeo() {
    if (!map) return; if (geoLayer) { map.removeLayer(geoLayer); geoLayer = null; } if (!geoFresh()) return;
    const g = ui.geo; geoLayer = L.layerGroup([L.circle([g.lat, g.lng], { radius: Math.max(g.acc, 30), className: 'geo-acc', weight: 1 }),
      L.marker([g.lat, g.lng], { icon: L.divIcon({ className: '', html: '<div class="geo-dot"><i></i></div>', iconSize: [22, 22], iconAnchor: [11, 11] }), zIndexOffset: 1000, title: 'Вы здесь' })]).addTo(map);
  }
  function toggleLayer(k) { cache.layers = cache.layers || {}; cache.layers[k] = !layerOn(k); localStorage.setItem(CKEY, JSON.stringify(cache));
    if (map && OVER[k]) { k === 'spend' ? drawSpends() : drawTrack(); const c = $('.layer-chips'); if (c) c.outerHTML = layerChips(); return; }
    if (map && poiLayers[k]) { if (layerOn(k)) poiLayers[k].addTo(map); else map.removeLayer(poiLayers[k]); const c = $('.layer-chips'); if (c) c.outerHTML = layerChips(); } else render(); }
  function setAllLayers() { const on = !LORDER.every(layerOn); cache.layers = {}; LORDER.forEach(k => cache.layers[k] = on); localStorage.setItem(CKEY, JSON.stringify(cache)); render(); }
  function selectStage(id) { ui.stage = id; ui.poi = null; ui.mapView = null; render(); const c = $('.stage-card'); if (c && window.innerWidth < 900) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  async function osrm() {
    if (!navigator.onLine) return toast('Нужен интернет');
    const st = stagesSorted(); toast('Строю маршрут по дорогам…');
    try {
      const wp = [], owner = []; st.forEach((s, i) => { if (i && (D.VIA || {})[s.id]) D.VIA[s.id].forEach(v => { wp.push(v[1] + ',' + v[0]); owner.push(i); }); wp.push(s.lng + ',' + s.lat); owner.push(i); });
      const coords = wp.join(';');
      const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${coords}?overview=simplified&geometries=geojson`);
      const j = await r.json(); if (!j.routes || !j.routes[0]) throw new Error(j.message || 'нет маршрута');
      const pts = j.routes[0].geometry.coordinates.map(c => [+c[1].toFixed(4), +c[0].toFixed(4)]);
      cache.road = { sig: st.map(s => s.id + s.lat + s.lng).join(), pts, km: Math.round(j.routes[0].distance / 1000) };
      localStorage.setItem(CKEY, JSON.stringify(cache));
      const legs0 = j.routes[0].legs || [], legs = st.slice(1).map(() => ({ distance: 0 })); legs0.forEach((l, k) => { const i = owner[k + 1] - 1; if (legs[i]) legs[i].distance += l.distance; });
      if (legs0.length === wp.length - 1 && confirm(`Маршрут по дорогам ≈ ${C.fmt(cache.road.km)} км. Обновить километраж этапов по реальным дорогам?`)) { legs.forEach((l, i) => upsert('stages', Object.assign(st[i + 1], { km: Math.round(l.distance / 1000) }))); persist(); }
      render(); toast(`Готово: ≈${C.fmt(cache.road.km)} км по дорогам`);
    } catch (e) { toast('Не удалось построить: ' + e.message); }
  }

  // ----- Машина и ТО -----
  function vCar() {
    const c = state.settings.car, col = color(), odo = currentOdo(), pd = passDate();
    const rem = live(state.reminders).map(r => { const next = (r.lastKm || 0) + r.intervalKm, left = next - odo; const pct = Math.max(0, Math.min(100, (odo - (r.lastKm || 0)) / r.intervalKm * 100));
      return `<div class="rem ${left <= 0 ? 'due' : left < r.intervalKm * 0.15 ? 'soon' : ''}" data-act="edit-rem" data-id="${r.id}"><div class="pf-h"><b>${esc(r.name)}</b><span>${left <= 0 ? 'пора! ' + C.fmt(-left) + ' км назад' : 'через ' + C.fmt(left) + ' км'}</span></div><div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div><div class="muted small">каждые ${C.fmt(r.intervalKm)} км · последний раз на ${C.fmt(r.lastKm || 0)} км · следующий на ${C.fmt(next)} км</div></div>`; }).join('');
    const svc = live(state.service).sort((a, b) => b.date.localeCompare(a.date)).map(s => `<button class="row" data-act="edit-service" data-id="${s.id}"><span class="row-ic">🔧</span><span class="row-m"><b>${esc(s.desc || remName(s.kind))}</b><small>${dshort(s.date)} · ${C.fmt(s.odo)} км · ${esc(remName(s.kind))}${s.demo ? ' · демо' : ''}</small></span><span class="row-v"><b>${s.cost ? rub(s.cost) : '—'}</b></span></button>`).join('');
    return `<section class="grid two"><div class="card car-card"><div class="car-big">${(() => { const cp = carPhoto(); return cp ? `<div class="car-stage" style="background-image:url('${sceneSrc(placeStage(), isDark())}')"></div><img src="${cp.src}" alt="${esc(cp.label)}" class="face-${cp.face}"><i class="car-shadow"></i>` : ''; })()}</div>
      <div class="muted small center">На фото: ${esc((carPhoto() || {}).label || '')}.<br>Цвет вашей машины (для записи): <b>${esc(col.ru)}</b> · ${esc(col.id)} — меняется в «✎ Изменить».</div></div>
      <div class="card"><div class="card-h"><h3>Моя машина</h3><button class="btn sm ghost" data-act="edit-car">✎ Изменить</button></div>
      <dl class="specs">${[['Модель', c.name], ['Комплектация', c.grade], ['Двигатель', c.fuel], ['Привод', c.drive], ['Выпуск', (c.month ? String(c.month).padStart(2, '0') + '.' : '') + c.year], ['Кузов', c.chassis], ['Номер кузова', c.vin], ['Аукцион', c.auction], ['Лот', c.lot], ['Оценка', c.score], ['Опции', c.options], ['Одометр', C.fmt(odo) + ' км']].map(([k, v]) => `<dt>${k}</dt><dd>${esc(v || '—')}</dd>`).join('')}</dl>
      ${pd ? `<div class="note">🛃 «Проходная» (3–5 лет) с <b>${pd.toLocaleDateString('ru-RU')}</b>. Растаможка раньше — пошлина заметно выше.</div>` : ''}</div></section>
      <section class="card"><div class="card-h"><h3>Напоминания по пробегу</h3><button class="btn sm ghost" data-act="add-rem">＋</button></div><div class="rems">${rem}</div></section>
      <section class="card"><div class="card-h"><h3>Журнал ТО</h3><button class="btn sm" data-act="add-service">＋ Запись</button></div><p class="muted small">Стоимость ТО и моек автоматически попадает в расходы. Запись с типом из напоминаний сбрасывает его счётчик.</p>${svc || '<div class="chart-empty">Записей пока нет</div>'}</section>`;
  }

  // ----- Настройки -----
  function vSettings() {
    const s = state.settings, R = s.rates;
    return `<section class="grid two"><div class="card"><h3>Оформление</h3>
      <label class="fld">Тема<div class="seg-ctl">${[['auto', 'Авто'], ['light', 'Светлая'], ['dark', 'Тёмная']].map(([k, n]) => `<button class="${s.themeMode === k ? 'on' : ''}" data-themem="${k}">${n}</button>`).join('')}</div></label>
      <label class="sw-row"><input type="checkbox" data-set="placeTheme" ${s.placeTheme ? 'checked' : ''}> <span>Панорама и цвет под место маршрута</span></label>
      <div class="themes">${Object.entries(D.THEMES).map(([k, T]) => `<button class="theme-prev" data-preview="${k}" style="--tc:${T.accent}"><span style="background-image:url('${sceneSrc(THEME_SC[k], false)}')"></span>${T.name}</button>`).join('')}</div></div>
      <div class="card"><h3>Бюджет и курсы</h3>
      <div class="grid two tight"><label class="fld">Общий бюджет, ₽<input inputmode="numeric" data-set="budget" value="${C.fmt(s.budget)}"></label><label class="fld">Комиссия банка за валюту, %<input inputmode="decimal" data-set="fxFee" value="${String(s.fxFee == null ? 2 : s.fxFee).replace('.', ',')}"></label></div>
      <div class="rates">${[['JPY', '100 ¥', 100], ['USD', '1 $', 1], ['EUR', '1 €', 1], ['CNY', '1 元', 1]].map(([k, l, m]) => `<label class="fld">${l} =<input inputmode="decimal" data-rate="${k}" data-mul="${m}" value="${(R[k] * m).toFixed(2).replace('.', ',')}"><span class="suf">₽</span></label>`).join('')}</div>
      <p class="muted small">Курсы можно менять вручную. Курс фиксируется в каждой записи в момент ввода.</p>
      <p class="muted small" id="rates-st">Курс ЦБ: ${cache.ratesAt ? 'обновлён ' + ago(cache.ratesAt) : 'ещё не обновляли с сайта ЦБ (можно ввести вручную)'}.</p>
      <div class="btns"><button class="btn go" data-act="rates-cbr">💱 Обновить курс ЦБ</button><button class="btn sm ghost" data-act="recalc">Пересчитать записи по курсу</button></div></div></section>
            <section class="card" id="gate-set"><div class="card-h"><h3>🔐 Пароль входа</h3></div>
      <p class="muted small">По умолчанию пароль <b>128500</b>. Он проверяется в приложении, это не настоящая серверная защита: знающий человек может обойти экран. Надёжная защита записей — шифрование AES-GCM этим паролем перед отправкой на GitHub.</p>
      <label class="fld">Новый пароль<input type="password" id="pass-new" autocomplete="new-password" placeholder="оставьте пустым, чтобы не менять"></label>
      <label class="fld">Ещё раз<input type="password" id="pass-new2" autocomplete="new-password"></label>
      <div class="btns"><button type="button" class="btn" data-act="pass-change">Сменить пароль</button></div></section>
      <section class="card" id="sync"><div class="card-h"><h3>☁️ Данные на GitHub</h3><span class="pill ${syncClass()}">${syncLabel()}</span></div>
      <p class="muted small">Общий файл поездки лежит в репозитории <b>${esc(sync.repo || (YCLOUD && YCLOUD.DEF_REPO) || '')}</b> (файл ${esc(sync.file || 'trip.json')}). Он зашифрован паролем входа. Девушке достаточно этого сайта и пароля — читать можно без ключа GitHub. Для записи на каждом телефоне один раз вставляется ключ доступа (PAT), он хранится только здесь и в репозиторий не попадает. Экспорт JSON по-прежнему в разделе «Файлы».</p>
      <details open class="pat-help"><summary>Как получить ключ доступа GitHub</summary>
        <ol class="small">
          <li>Войдите в GitHub (аккаунт, у которого есть право писать в репозиторий данных).</li>
          <li>Откройте <a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noopener">Settings → Developer settings → Fine-grained tokens</a> → <b>Generate new token</b>.</li>
          <li>Срок — по желанию. В «Repository access» выберите только <b>${esc((sync.repo || '').split('/')[1] || 'yaris-tracker-data')}</b>.</li>
          <li>Permissions → Repository → <b>Contents: Read and write</b>. Остальное оставьте No access.</li>
          <li>Скопируйте токен (начинается с <code>github_pat_</code>) и вставьте ниже. Больше он не показывается.</li>
        </ol>
      </details>
      <label class="fld">Репозиторий<input data-sync="repo" value="${esc(sync.repo || '')}" placeholder="iona1234/yaris-tracker-data"></label>
      <label class="fld">Ключ доступа GitHub (только на этом устройстве)<input id="gh-pat" type="password" autocomplete="off" placeholder="${patGet() ? 'ключ сохранён, введите новый чтобы заменить' : 'github_pat_… или ghp_…'}"></label>
      <div class="btns"><button type="button" class="btn sm ghost" data-act="pat-save">Сохранить ключ на этом устройстве</button>${patGet() ? '<button type="button" class="btn sm ghost danger" data-act="pat-clear">Удалить ключ с устройства</button>' : ''}</div>
      <div class="grid two tight"><label class="fld">Имя устройства (видно в дневнике)<input data-sync="device" value="${esc(sync.device)}"></label>
      <div><label class="sw-row"><input type="checkbox" data-sync-auto ${sync.auto ? 'checked' : ''}> <span>Синхронизировать автоматически</span></label>
      <label class="sw-row"><input type="checkbox" data-sync-track ${sync.track ? 'checked' : ''}> <span>Записывать трек (точка каждый ≈1 км), пока приложение открыто</span></label></div></div>
      <div class="btns sync-acts"><button class="btn go" data-act="sync-now">${patGet() ? '⬆ Отправить на GitHub / синхронизировать' : '⬇ Загрузить с GitHub'}</button></div>
      <p class="muted small">${sync.last ? 'Последняя синхронизация: ' + ago(sync.last) + '.' : 'Ещё не синхронизировали.'} ${patGet() ? 'Запись разрешена.' : 'Ключа нет — можно только читать общедоступный файл.'} Трек пишется, только пока открыто приложение. Точек: ${live(state.track).length}.</p></section>
      <section class="grid two"><div class="card" id="content"><h3>🖼️ Фото и офлайн</h3>
      <p class="muted small">Приложение лёгкое: фото мест (${PK.points.filter(p => p.ph && p.ph.length).length} точек, ${PK.points.reduce((a, p) => a + (p.ph || []).length, 0)} фото + ${Object.keys(PK.extra || {}).length} точек из видео) подгружаются из интернета при открытии и запоминаются. Перед глухими участками скачайте их заранее.</p>
      <div class="btns"><button class="btn" data-act="dl-all">⬇ Скачать все фото маршрута</button><button class="btn sm ghost" data-act="dl-stage" data-id="${placeStage()}">⬇ Только текущий участок</button><button class="btn sm ghost" data-act="cache-clear">🗑 Очистить кэш фото</button></div>
      <p class="muted small" id="cache-st">Кэш: считаю…</p>
      <details><summary class="small">Адрес зеркала фото</summary><label class="fld">Своё зеркало (необязательно)<input data-cbase placeholder="${esc(YCON ? YCON.MIR : '')}" value="${esc(localStorage.getItem('yaris-content-base') || '')}"></label>
      <p class="muted small">По умолчанию фото берутся с сайта приложения, а если его нет — прямо с Wikimedia Commons.</p></details></div>
      ${installCard()}
      <div class="card"><h3>🔊 Звуки</h3><label class="sw-row"><input type="checkbox" data-sound ${YS.muted ? '' : 'checked'}> <span>Звуки кнопок, приветствие и колокольчик на новом этапе</span></label><p class="muted small">Звуки синтезируются прямо в браузере (без файлов). Выключатель есть и в верхней панели 🔊.</p></div></section>
      <section class="grid two"><div class="card"><h3>Файлы и резервные копии</h3><p class="muted small">JSON — полная копия для другого телефона или подруги (при импорте можно <b>объединить</b>, ничего не потеряется). CSV — для Excel.</p>
      <div class="btns"><button class="btn" data-act="export-json">⬇ Экспорт JSON</button><button class="btn ghost" data-act="export-csv">⬇ CSV для Excel</button><button class="btn ghost" data-act="import">⬆ Импорт…</button></div>
      <input type="file" id="file-in" accept=".json,application/json" hidden></div>
      <div class="card" id="data-reset"><h3>Данные</h3>
      <p class="muted small">Справочник мест: ${cache.packAt ? 'обновлён ' + ago(cache.packAt) : 'встроен в приложение'}${PK.built ? ' (сборка ' + esc(PK.built) + ')' : ''}.</p>
      <div class="btns"><button class="btn" data-act="update-pack">📦 Обновить данные маршрута</button><button class="btn ghost" data-act="demo">🧪 Загрузить демо-данные</button><button class="btn ghost" data-act="clear">🗑 Очистить траты</button></div>
      <p class="muted small">«Очистить траты» удаляет расходы, заправки и ТО на этом устройстве (при синхронизации — и в облаке).</p>
      <div class="reset-box"><h4>Полный сброс</h4><p class="muted small">Стирает на этом устройстве всё: записи, трек, настройки, кэш фото и служебные данные. Облако не трогается, пока вы сами не отметите это.</p>
      <button class="btn danger" data-act="reset-all">Сбросить всё</button></div>
      <p class="muted small">Карта: © OpenStreetMap contributors (запасная подложка — Esri). Маршрут по дорогам: OSRM. Курсы: ЦБ РФ через cbr-xml-daily.ru.</p></div></section>
      ${creditsHTML()}`;
  }
  function creditsHTML() {
    const th = (id) => (PH.cars[id] || PH.scenes[id] || {}).src || '';
    return `<section class="card" id="credits"><div class="card-h"><h3>Фото и лицензии</h3><span class="muted small">${PH.credits.length} фото · Wikimedia Commons</span></div>
      <p class="muted small">Все фото — свободные лицензии (CC0, CC BY, CC BY-SA, общественное достояние). Изменения: кадрирование, уменьшение и сжатие в WebP; у фото машин удалён фон (нейросеть rembg). Фото хранятся внутри приложения и работают офлайн. Нажмите на карточку — откроется страница файла с полной информацией об авторе и лицензии.</p>
      <div class="credits">${PH.credits.map(c => `<a class="cr" href="${esc(c.url)}" target="_blank" rel="noopener"><span class="cr-th ${PH.cars[c.id] ? 'cr-car' : ''}" style="background-image:url('${th(c.id)}')"></span><span class="cr-m"><b>${esc(c.label)}</b><small>${esc(c.author)} · ${esc(c.lic)}</small><small class="cr-f">${esc(c.title)}</small></span></a>`).join('')}</div>
      <p class="muted small">Шрифты Manrope, Unbounded и Caveat — SIL Open Font License 1.1 (встроены в приложение).</p></section>`;
  }
  const SQL = `create table if not exists yaris_sync (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz default now()
);
alter table yaris_sync enable row level security;
create policy "yaris read"   on yaris_sync for select using (true);
create policy "yaris insert" on yaris_sync for insert with check (true);
create policy "yaris update" on yaris_sync for update using (true);`;

  // ---------- шторка-форма ----------
  function sheet(title, body, onSubmit, opts = {}) {
    const el = $('#sheet'); el.innerHTML = `<div class="sheet-bg" data-close></div><form class="sheet-p" novalidate><div class="sheet-grab"></div><div class="sheet-h"><h3>${title}</h3><button type="button" class="x" data-close aria-label="Закрыть">✕</button></div><div class="sheet-b">${body}</div><div class="sheet-f">${opts.del ? '<button type="button" class="btn danger ghost" data-del>Удалить</button>' : ''}<span class="sp"></span><button type="button" class="btn ghost" data-close>Отмена</button>${opts.hideOk ? '' : `<button type="submit" class="btn ${opts.danger ? 'danger' : 'go'}">${opts.ok || 'Сохранить'}</button>`}</div></form>`;
    el.classList.add('open'); document.body.classList.add('noscroll');
    const form = $('form', el);
    form.addEventListener('submit', (e) => { e.preventDefault(); const fd = Object.fromEntries(new FormData(form).entries()); $$('input[type=checkbox]', form).forEach(c => fd[c.name] = c.checked); if (onSubmit(fd, form) !== false) closeSheet(); });
    $$('[data-close]', el).forEach(b => b.addEventListener('click', closeSheet));
    if (opts.del) $('[data-del]', el).addEventListener('click', () => { opts.del(); closeSheet(); });
    if (opts.init) opts.init(form);
    const first = $('input:not([type=hidden]):not([type=checkbox]),select', form); if (first && !opts.noFocus && window.innerWidth > 900) first.focus();
  }
  function closeSheet() { const el = $('#sheet'); el.classList.remove('open'); document.body.classList.remove('noscroll'); setTimeout(() => { if (!el.classList.contains('open')) el.innerHTML = ''; }, 300); }
  const fld = (label, html, cls = '') => `<label class="fld ${cls}">${label}${html}</label>`;
  const inp = (name, val, attrs = '') => `<input name="${name}" value="${esc(val == null ? '' : val)}" ${attrs}>`;
  const catSelect = (sel) => `<select name="cat">${Object.entries(D.GROUPS).map(([g, G]) => `<optgroup label="${G.name}">${cats().filter(c => c.group === g).map(c => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${c.icon} ${esc(c.name)}</option>`).join('')}</optgroup>`).join('')}</select>`;
  function softDelete(coll, id, label) { const o = state[coll].find(x => x.id === id); if (!o) return; o.deleted = true; touch(o); persist(); render(); toast(`${label}: удалено`, () => { o.deleted = false; touch(o); persist(); render(); }); }

  // ---------- координаты записи: GPS + обратное геокодирование (Nominatim, кэш, ≤1 запрос/с) ----------
  cache.rg = cache.rg || {};
  let rgQ = Promise.resolve(), rgLast = 0;
  const rgKey = (lat, lng) => lat.toFixed(3) + ',' + lng.toFixed(3);
  function revGeo(lat, lng) {
    const k = rgKey(lat, lng); if (cache.rg[k]) return Promise.resolve(cache.rg[k]); if (!navigator.onLine) return Promise.resolve('');
    rgQ = rgQ.then(async () => { if (cache.rg[k]) return cache.rg[k]; const wait = 1100 - (now() - rgLast); if (wait > 0) await new Promise(r => setTimeout(r, wait)); rgLast = now();
      try { const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=16&addressdetails=1&accept-language=ru`); const j = await r.json(); const a = j.address || {};
        const town = a.city || a.town || a.village || a.hamlet || a.suburb || a.county || ''; const road = a.road ? a.road + (a.house_number ? ', ' + a.house_number : '') : '';
        const nm = [j.name && j.name !== road && j.name !== town ? j.name : '', road, town].filter(Boolean).slice(0, 2).join(', ') || (j.display_name || '').split(',').slice(0, 2).join(',');
        cache.rg[k] = nm; const ks = Object.keys(cache.rg); if (ks.length > 600) delete cache.rg[ks[0]]; localStorage.setItem(CKEY, JSON.stringify(cache)); return nm; } catch (e) { return ''; } });
    return rgQ;
  }
  const geoFld = (g) => `<div class="geo-fld" data-geo><input type="hidden" name="glat" value="${g ? g.lat : ''}"><input type="hidden" name="glng" value="${g ? g.lng : ''}"><input type="hidden" name="gacc" value="${g ? g.acc || '' : ''}"><input type="hidden" name="gname" value="${esc(g ? g.name || '' : '')}">
    <span class="geo-ic">📍</span><span class="geo-txt">${g ? esc(g.name || `${g.lat}, ${g.lng}`) : 'Место не указано'}</span><button type="button" class="ib" data-g="here" title="Взять текущее место (GPS)">⟳</button><button type="button" class="ib" data-g="edit" title="Ввести координаты">✎</button><button type="button" class="ib" data-g="clear" title="Убрать место">✕</button></div>`;
  function geoInit(f, auto) {
    const box = $('[data-geo]', f); if (!box) return; const txt = $('.geo-txt', box);
    const setG = (lat, lng, acc, name) => { f.glat.value = lat; f.glng.value = lng; f.gacc.value = acc || ''; f.gname.value = name || ''; txt.textContent = name || `${lat}, ${lng}${acc ? ' (±' + acc + ' м)' : ''}`; box.classList.toggle('has', !!lat);
      if (lat && !name) revGeo(+lat, +lng).then(nm => { if (nm && f.glat.value == lat) { f.gname.value = nm; txt.textContent = nm + (acc ? ' · ±' + acc + ' м' : ''); if (f.place && !f.place.value) f.place.value = nm.split(', ').pop(); if (f.station && !f.station.value) f.station.dataset.hint = nm; } }); };
    const here = (quiet) => { if (!navigator.geolocation) { if (!quiet) toast('GPS недоступен'); return; } box.classList.add('busy'); txt.textContent = 'Определяю место…';
      navigator.geolocation.getCurrentPosition((pos) => { box.classList.remove('busy'); const c = pos.coords; setG(+c.latitude.toFixed(5), +c.longitude.toFixed(5), Math.round(c.accuracy || 0), ''); if (f.stage && !f.stage.dataset.touched) { const ns = nearestStage(c.latitude, c.longitude); if (ns.off < 120) f.stage.value = ns.stage.id; } },
        (err) => { box.classList.remove('busy'); if (!f.glat.value) txt.textContent = 'Без места (GPS: ' + ({ 1: 'нет доступа', 2: 'нет сигнала', 3: 'таймаут' }[err && err.code] || 'недоступен') + ')'; }, { enableHighAccuracy: true, maximumAge: 120000, timeout: 15000 }); };
    box.addEventListener('click', (e) => { const b = e.target.closest('[data-g]'); if (!b) return; e.preventDefault();
      if (b.dataset.g === 'here') here(); if (b.dataset.g === 'clear') { setG('', '', '', ''); txt.textContent = 'Место не указано'; }
      if (b.dataset.g === 'edit') { const v = prompt('Координаты: широта, долгота (например 52.03, 113.50)', f.glat.value ? f.glat.value + ', ' + f.glng.value : ''); if (v == null) return; const m = v.replace(/;/g, ',').split(',').map(x => num(x)); if (m.length >= 2 && Math.abs(m[0]) <= 90 && Math.abs(m[1]) <= 180 && (m[0] || m[1])) setG(+m[0].toFixed(5), +m[1].toFixed(5), '', ''); else toast('Не понял координаты'); } });
    if (f.stage) f.stage.addEventListener('change', () => f.stage.dataset.touched = 1);
    box.classList.toggle('has', !!f.glat.value); if (auto && !f.glat.value) here(true);
  }
  // если название места не успело прийти до сохранения — допишем его в запись позже
  const geoOf = (fd) => { if (!fd.glat) return null; const g = { lat: num(fd.glat), lng: num(fd.glng), acc: num(fd.gacc) || undefined, name: fd.gname || '' };
    if (!g.name) setTimeout(() => revGeo(g.lat, g.lng).then(nm => { if (!nm) return; ['expenses', 'fuel', 'service'].forEach(c => (state[c] || []).forEach(r => { if (r.geo && r.geo.lat === g.lat && r.geo.lng === g.lng && !r.geo.name) { r.geo.name = nm; touch(r); } })); persist(); }), 50);
    return g; };

  function expenseForm(e) {
    e = e || { date: today(), cat: 'food', cur: 'RUB' }; const isNew = !e.id;
    sheet(isNew ? 'Новый расход' : 'Расход', `
      <div class="grid two tight">${fld('Дата', inp('date', e.date, 'type="date" required'))}${fld('Категория', catSelect(e.cat))}</div>
      ${fld('Описание', inp('desc', e.desc, 'placeholder="Например: гостиница в Чите" autocomplete="off"'))}
      <div class="amount-row">${fld('Сумма', inp('amount', e.amount ? String(e.amount).replace('.', ',') : '', 'inputmode="decimal" placeholder="0" required class="big-in"'), 'grow')}${fld('Валюта', `<select name="cur">${Object.keys(D.CURRENCIES).map(k => `<option ${k === e.cur ? 'selected' : ''}>${k}</option>`).join('')}</select>`)}</div>
      <div class="grid two tight rate-box">${fld('Курс, ₽ за 1', inp('rate', e.rate ? String(e.rate).replace('.', ',') : '', 'inputmode="decimal"'))}<div class="conv"><span class="muted small">В рублях</span><b id="conv">0 ₽</b></div></div>
      <div class="grid two tight">${fld('Город / место', inp('place', e.place, 'placeholder="необязательно" list="places"'))}${fld('Этап', `<select name="stage"><option value="">—</option>${stagesSorted().map(s => `<option value="${s.id}" ${s.id === (e.id ? e.stage : (e.stage || curStageId())) ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>`)}</div><datalist id="places">${stagesSorted().map(s => `<option value="${esc(s.name)}">`).join('')}</datalist>${geoFld(e.geo)}`,
      (fd) => { if (viewMode()) { toast('Режим просмотра — изменять нельзя'); return false; } const amount = num(fd.amount); if (!amount) { toast('Введите сумму'); return false; } const r = fd.cur === 'RUB' ? 1 : (num(fd.rate) || rate(fd.cur));
        upsert('expenses', Object.assign(e, { date: fd.date || today(), cat: fd.cat, desc: fd.desc.trim(), amount, cur: fd.cur, rate: r, rub: Math.round(amount * r * 100) / 100, place: fd.place.trim(), stage: fd.stage || '', geo: geoOf(fd) })); YS.ok(); commit(isNew ? 'Расход добавлен' + (fd.glat ? ' · 📍 место сохранено' : '') : 'Сохранено'); },
      { del: isNew ? null : () => softDelete('expenses', e.id, 'Расход'), init: (f) => {
        const upd = () => { const cur = f.cur.value; const box = $('.rate-box', f); box.style.display = cur === 'RUB' ? 'none' : ''; if (cur !== 'RUB' && (!f.rate.dataset.touched)) f.rate.value = String(rate(cur)).replace('.', ','); const r = cur === 'RUB' ? 1 : num(f.rate.value); $('#conv').textContent = rub(num(f.amount.value) * r); };
        f.cur.addEventListener('change', () => { f.rate.dataset.touched = ''; upd(); }); f.rate.addEventListener('input', () => { f.rate.dataset.touched = 1; upd(); }); f.amount.addEventListener('input', upd);
        if (e.rate && e.cur !== 'RUB') f.rate.dataset.touched = 1; upd(); geoInit(f, isNew); } });
  }
  function curStageId() { if (geoFresh()) return ui.geo.stage; const n = routeKm().next; return stagesSorted().some(s => s.done) && n ? n.id : ''; }
  function fuelForm(x) {
    const fs = fuelStats(); x = x || { date: today(), full: true, odo: '', price: fs.last ? fs.last.price : '' }; const isNew = !x.id;
    sheet(isNew ? 'Заправка' : 'Заправка', `
      <div class="grid two tight">${fld('Дата', inp('date', x.date, 'type="date"'))}${fld('Одометр, км', inp('odo', x.odo || '', `inputmode="numeric" class="big-in" placeholder="${fs.last ? 'было ' + fs.last.odo : 'км'}"`))}</div>
      <p class="muted small">Введите любые два поля из трёх — третье посчитается.</p>
      <div class="grid three tight">${fld('Литры', inp('liters', x.liters || '', 'inputmode="decimal" class="big-in" placeholder="0"'))}${fld('₽ за литр', inp('price', x.price || '', 'inputmode="decimal" class="big-in"'))}${fld('Сумма, ₽', inp('total', x.total || '', 'inputmode="decimal" class="big-in"'))}</div>
      <label class="sw-row big"><input type="checkbox" name="full" ${x.full ? 'checked' : ''}> <span>Полный бак (до отсечки)</span></label>
      ${fld('АЗС / город', inp('station', x.station, 'placeholder="Например: Роснефть, Чита" list="places"'))}<datalist id="places">${stagesSorted().map(s => `<option value="${esc(s.name)}">`).join('')}</datalist>${geoFld(x.geo)}`,
      (fd) => { let L = num(fd.liters), P = num(fd.price), T = num(fd.total); if (L && P && !T) T = L * P; else if (L && T && !P) P = T / L; else if (P && T && !L) L = T / P;
        if (!L || !T) { toast('Нужно два поля из трёх: литры, цена, сумма'); return false; } const odo = num(fd.odo); if (!odo) { toast('Укажите одометр'); return false; }
        upsert('fuel', Object.assign(x, { date: fd.date || today(), odo, liters: Math.round(L * 100) / 100, price: Math.round(P * 100) / 100, total: Math.round(T * 100) / 100, full: !!fd.full, station: fd.station.trim() || (fd.gname || '').split(', ').slice(0, 2).join(', '), geo: geoOf(fd), stage: x.stage || (fd.glat ? nearestStage(num(fd.glat), num(fd.glng)).stage.id : curStageId()) }));
        YS.ok(); commit(isNew ? '⛽ Заправка записана' + (fd.glat ? ' · 📍' : '') : 'Сохранено'); },
      { del: isNew ? null : () => softDelete('fuel', x.id, 'Заправка'), init: (f) => {
        const last = []; ['liters', 'price', 'total'].forEach(n => f[n].addEventListener('input', () => { const i = last.indexOf(n); if (i >= 0) last.splice(i, 1); last.push(n); if (last.length > 2) last.shift();
          if (last.length === 2) { const other = ['liters', 'price', 'total'].find(k => !last.includes(k)); const L = num(f.liters.value), P = num(f.price.value), T = num(f.total.value);
            const v = other === 'total' ? L * P : other === 'liters' ? (P ? T / P : 0) : (L ? T / L : 0); f[other].value = v ? (Math.round(v * 100) / 100).toString().replace('.', ',') : ''; f[other].classList.add('calc'); setTimeout(() => f[other].classList.remove('calc'), 500); } })); geoInit(f, isNew); } });
  }
  function serviceForm(x) {
    x = x || { date: today(), odo: currentOdo() || '', kind: 'oil', cost: '' }; const isNew = !x.id;
    sheet('Запись ТО', `<div class="grid two tight">${fld('Дата', inp('date', x.date, 'type="date"'))}${fld('Одометр, км', inp('odo', x.odo, 'inputmode="numeric"'))}</div>
      ${fld('Работа', `<select name="kind">${live(state.reminders).map(r => `<option value="${r.id}" ${r.id === x.kind ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}<option value="wash" ${x.kind === 'wash' ? 'selected' : ''}>Мойка</option><option value="fluids" ${x.kind === 'fluids' ? 'selected' : ''}>Омывайка, жидкости, расходники</option><option value="other" ${x.kind === 'other' ? 'selected' : ''}>Другое</option></select>`)}
      ${fld('Описание', inp('desc', x.desc, 'placeholder="Например: омывайка −30, масло 0W-16"'))}${fld('Стоимость, ₽', inp('cost', x.cost || '', 'inputmode="decimal"'))}${geoFld(x.geo)}`,
      (fd) => { const odo = num(fd.odo), g = geoOf(fd); upsert('service', Object.assign(x, { date: fd.date || today(), odo, kind: fd.kind, desc: fd.desc.trim(), cost: num(fd.cost), geo: g, stage: g ? nearestStage(g.lat, g.lng).stage.id : (x.stage || curStageId()) })); YS.ok();
        const r = state.reminders.find(r => r.id === fd.kind); if (r && odo > (r.lastKm || 0)) upsert('reminders', Object.assign(r, { lastKm: odo })); commit('Запись ТО сохранена'); },
      { del: isNew ? null : () => softDelete('service', x.id, 'Запись'), init: (f) => geoInit(f, isNew) });
  }
  function remForm(r) { r = r || { name: '', intervalKm: 10000, lastKm: currentOdo() }; const isNew = !r.id;
    sheet('Напоминание', `${fld('Название', inp('name', r.name, 'required'))}<div class="grid two tight">${fld('Интервал, км', inp('intervalKm', r.intervalKm, 'inputmode="numeric"'))}${fld('Последний раз на, км', inp('lastKm', r.lastKm, 'inputmode="numeric"'))}</div>`,
      (fd) => { if (!fd.name.trim()) return false; upsert('reminders', Object.assign(r, { name: fd.name.trim(), intervalKm: num(fd.intervalKm) || 10000, lastKm: num(fd.lastKm) })); commit(); }, { del: isNew ? null : () => softDelete('reminders', r.id, 'Напоминание') }); }
  function carForm() { const c = state.settings.car;
    sheet('Моя машина', `<div class="grid two tight">${fld('Модель', inp('name', c.name))}${fld('Комплектация', inp('grade', c.grade, 'list="grades"'))}<datalist id="grades"><option value="Z Adventure"><option value="Z"><option value="G"></datalist>
      ${fld('Двигатель', `<select name="fuel">${['Гибрид', 'Бензин'].map(v => `<option ${v === c.fuel ? 'selected' : ''}>${v}</option>`).join('')}</select>`)}${fld('Привод', `<select name="drive">${['Передний (2WD)', 'Полный (E-Four / 4WD)'].map(v => `<option ${v === c.drive ? 'selected' : ''}>${v}</option>`).join('')}</select>`)}
      ${fld('Год выпуска', inp('year', c.year, 'inputmode="numeric"'))}${fld('Месяц выпуска', inp('month', c.month, 'inputmode="numeric" placeholder="1–12"'))}
      ${fld('Кузов', inp('chassis', c.chassis, 'placeholder="MXPJ10 / MXPB10"'))}${fld('Номер кузова', inp('vin', c.vin))}
      ${fld('Аукцион', inp('auction', c.auction, 'placeholder="USS Tokyo…"'))}${fld('Номер лота', inp('lot', c.lot))}
      ${fld('Оценка', inp('score', c.score, 'placeholder="4.5 / B"'))}${fld('Пробег при покупке, км', inp('odo', c.odo, 'inputmode="numeric"'))}
      ${fld('Цвет кузова', `<select name="color">${D.COLORS.map(k => `<option value="${k.id}" ${k.id === c.color ? 'selected' : ''}>${esc(k.ru)} (${k.id})</option>`).join('')}</select>`)}</div>${fld('Опции', `<textarea name="options" rows="2">${esc(c.options)}</textarea>`)}`,
      (fd) => { Object.assign(c, fd, { year: num(fd.year), month: Math.min(12, Math.max(0, num(fd.month))), odo: num(fd.odo) }); touch(state.settings); commit('Сохранено'); }); }
  function stageForm(s) { sheet('Этап маршрута', `${fld('Название', inp('name', s.name))}<div class="grid two tight">${fld('Км от предыдущего', inp('km', s.km, 'inputmode="numeric"'))}${fld('Дата', inp('date', s.date, 'type="date"'))}
      ${fld('Широта', inp('lat', s.lat, 'inputmode="decimal"'))}${fld('Долгота', inp('lng', s.lng, 'inputmode="decimal"'))}</div>
      ${fld('Тема панорамы', `<select name="theme">${Object.entries(D.THEMES).map(([k, T]) => `<option value="${k}" ${k === s.theme ? 'selected' : ''}>${T.name}</option>`).join('')}</select>`)}
      ${fld('Описание', `<textarea name="desc" rows="2">${esc(s.desc)}</textarea>`)}${fld('Что попробовать', inp('food', s.food))}${fld('Заметки', `<textarea name="notes" rows="2" placeholder="Гостиница, контакты, планы…">${esc(s.notes)}</textarea>`)}
      <label class="sw-row"><input type="checkbox" name="done" ${s.done ? 'checked' : ''}> <span>Этап пройден</span></label>`,
      (fd) => { upsert('stages', Object.assign(s, { name: fd.name.trim() || s.name, km: num(fd.km), date: fd.date, lat: num(fd.lat) || s.lat, lng: num(fd.lng) || s.lng, theme: fd.theme, desc: fd.desc, food: fd.food, notes: fd.notes, done: !!fd.done })); commit('Этап сохранён'); }); }
  function poiForm(p) { p = p || { stage: ui.stage || (routeKm().next || {}).id || 'vlad', layer: 'user', lat: '', lng: '' }; const isNew = !state.pois.some(x => x.id === p.id);
    const lay = p.layer || KIND2LAYER[p.kind] || 'user';
    sheet(isNew ? 'Новое место' : 'Место', `${fld('Название', inp('name', p.name, 'required placeholder="Например: кафе с позами"'))}<div class="grid two tight">${fld('Слой', `<select name="layer">${LORDER.map(k => `<option value="${k}" ${k === lay ? 'selected' : ''}>${LAYERS[k].icon} ${LAYERS[k].name}</option>`).join('')}</select>`)}${fld('Этап', `<select name="stage">${stagesSorted().map(s => `<option value="${s.id}" ${s.id === p.stage ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>`)}
      ${fld('Широта', inp('lat', p.lat, 'inputmode="decimal" placeholder="напр. 51.85"'))}${fld('Долгота', inp('lng', p.lng, 'inputmode="decimal" placeholder="напр. 104.87"'))}</div>
      <div class="btns">${window.L ? '<button type="button" class="btn sm ghost" data-pick>📍 Выбрать на карте</button>' : ''}<button type="button" class="btn sm ghost" data-here>🛰️ Моё место (GPS)</button></div>
      ${fld('Совет / описание', `<textarea name="desc" rows="2" placeholder="Что здесь хорошего, что взять, на что обратить внимание">${esc(p.desc || p.tip || '')}</textarea>`)}${fld('Еда / что попробовать', inp('food', p.food))}
      <label class="sw-row"><input type="checkbox" name="must" ${p.must ? 'checked' : ''}> <span>Важно (для АЗС — «обязательно заправиться»)</span></label>
      <label class="sw-row"><input type="checkbox" name="visited" ${p.visited ? 'checked' : ''}> <span>Посетили</span></label>`,
      (fd) => { const st = state.stages.find(s => s.id === fd.stage) || {}; if (!fd.name.trim()) { toast('Введите название'); return false; }
        const lat = num(fd.lat) || st.lat, lng = num(fd.lng) || st.lng;
        upsert('pois', Object.assign(p, { name: fd.name.trim(), stage: fd.stage, layer: fd.layer, kind: undefined, lat, lng, km: undefined, desc: fd.desc, food: fd.food, must: !!fd.must, visited: !!fd.visited })); delete p.kind; delete p.km;
        ui.stage = fd.stage; ui.poi = p.id; if (!layerOn(fd.layer)) { cache.layers[fd.layer] = true; localStorage.setItem(CKEY, JSON.stringify(cache)); } commit('Место сохранено'); },
      { del: isNew ? null : () => softDelete('pois', p.id, 'Место'), init: (f) => { const b = $('[data-pick]', f);
        if (b) b.addEventListener('click', () => { const fd = Object.fromEntries(new FormData(f).entries()); Object.assign(p, fd, { visited: f.visited.checked, must: f.must.checked }); ui.pickPoi = p; ui.tab = 'route'; ui.mapMode = 'map'; location.hash = 'route'; closeSheet(); render(); toast('Коснитесь карты в нужной точке'); });
        $('[data-here]', f).addEventListener('click', () => { if (!navigator.geolocation) return toast('GPS недоступен'); toast('Определяю место…'); navigator.geolocation.getCurrentPosition((pos) => { f.lat.value = pos.coords.latitude.toFixed(5); f.lng.value = pos.coords.longitude.toFixed(5); f.stage.value = stageOfKm(onRoad(pos.coords.latitude, pos.coords.longitude).km); toast('Координаты подставлены'); }, geoErr, { enableHighAccuracy: true, timeout: 20000 }); }); } }); }
  function catForm(c) { c = c || { name: '', icon: '🧩', group: 'trip', plan: 0, order: state.categories.length }; const isNew = !c.id;
    sheet(isNew ? 'Новая статья' : 'Статья расходов', `<div class="grid two tight">${fld('Иконка', inp('icon', c.icon, 'maxlength="4"'))}${fld('Группа', `<select name="group">${Object.entries(D.GROUPS).map(([k, G]) => `<option value="${k}" ${k === c.group ? 'selected' : ''}>${G.name}</option>`).join('')}</select>`)}</div>${fld('Название', inp('name', c.name, 'required'))}${fld('План, ₽', inp('plan', c.plan || '', 'inputmode="numeric"'))}`,
      (fd) => { if (!fd.name.trim()) return false; upsert('categories', Object.assign(c, { name: fd.name.trim(), icon: fd.icon || '•', group: fd.group, plan: num(fd.plan) })); commit(); },
      { del: isNew || ['fuel', 'to', 'wash'].includes(c.id) ? null : () => { if (live(state.expenses).some(e => e.cat === c.id)) return toast('Сначала перенесите расходы этой статьи'); softDelete('categories', c.id, 'Статья'); } }); }

  // ---------- синхронизация: GitHub + пароль (AES-GCM / PBKDF2) ----------
  let syncTimer = null, syncing = false;
  const tripP = () => null;
  const viewMode = () => false;
  const syncOn = () => true; // публичный файл можно читать всегда, когда есть сеть и пароль сессии
  function syncClass() { return !syncOn() ? 'off' : syncing ? 'busy' : sync.error ? 'err' : !navigator.onLine ? 'offline' : 'ok'; }
  function syncLabel() { if (!syncOn()) return 'Только на устройстве'; if (syncing) return 'Синхронизация…'; if (sync.error) return 'Ошибка: ' + sync.error; if (!navigator.onLine) return 'Офлайн — синхронизируем позже'; const t = sync.last ? new Date(sync.last).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : ''; return (viewMode() ? 'Просмотр · обновлено ' : 'Синхронизировано ') + t; }
  function saveSync() { localStorage.setItem(SKEY, JSON.stringify(sync)); }
  function scheduleSync(ms) { if (!sync.auto || !tripPass()) return; clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(false), ms || 2500); }
  function viewBanner() { if (!viewMode()) return ''; const T = trackPts(), last = T[T.length - 1];
    return `<div class="view-banner"><span>👀 <b>Режим просмотра поездки.</b> ${last ? 'Последняя точка: ' + new Date(last.t).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + '.' : ''} Данные обновляются сами каждую минуту.</span><span class="btns"><button class="btn sm go" data-act="trk-last">🚙 Где сейчас</button><button class="btn sm ghost" data-act="sync-now">⟳</button><button class="btn sm ghost" data-act="trip-leave">Выйти</button></span></div>`; }
  async function syncNow(manual) {
    const pass = tripPass();
    if (!pass) { if (manual) toast('Сначала войдите по паролю'); return; }
    if (!navigator.onLine) { if (manual) toast('Нет интернета — данные сохранены на устройстве'); renderHero(); return; }
    if (!YCLOUD || !YCLOUD.ok()) { if (manual) toast('Нужен браузер с WebCrypto (https или файл)'); return; }
    if (syncing) return; syncing = true; renderHero();
    const before = JSON.stringify(state);
    const repo = sync.repo || YCLOUD.DEF_REPO, file = sync.file || YCLOUD.DEF_FILE, pat = patGet();
    const run = async (shaHint) => {
      const rem = await YCLOUD.getFile(repo, file, pat);
      let remoteState = null;
      if (rem.text) {
        try { const opened = await YCLOUD.open(rem.text, pass); remoteState = opened && opened.state; }
        catch (e) { throw new Error('не удалось расшифровать файл — проверьте пароль'); }
      }
      if (remoteState) state = merge(state, remoteState);
      if (!pat) { sync.sha = rem.sha; sync.bytes = rem.bytes || 0; return 'read'; }
      const payload = await YCLOUD.seal({ v: 2, ts: now(), by: sync.device, state }, pass);
      try {
        const wr = await YCLOUD.putFile(repo, file, payload, shaHint || rem.sha, pat, 'Yaris: синхронизация поездки');
        sync.sha = wr.sha; sync.bytes = wr.bytes;
      } catch (e) {
        if (e.conflict) {
          const again = await YCLOUD.getFile(repo, file, pat);
          if (again.text) { try { const opened = await YCLOUD.open(again.text, pass); if (opened && opened.state) state = merge(state, opened.state); } catch (er) { } }
          const payload2 = await YCLOUD.seal({ v: 2, ts: now(), by: sync.device, state }, pass);
          const wr = await YCLOUD.putFile(repo, file, payload2, again.sha, pat, 'Yaris: синхронизация после слияния');
          sync.sha = wr.sha; sync.bytes = wr.bytes;
        } else throw e;
      }
      return 'write';
    };
    try {
      const mode = await run(sync.sha);
      sync.last = now(); sync.error = ''; persist(true); syncing = false; saveSync();
      if (JSON.stringify(state) !== before || manual) { poiCache = null; render(); } else renderHero();
      if (manual) { toast(mode === 'read' ? 'Загружено с GitHub ✓' : 'Синхронизировано с GitHub ✓'); YS.ok(); }
    } catch (e) { syncing = false; sync.error = String(e.message || e).slice(0, 90); saveSync(); renderHero(); if (manual) { toast('Ошибка синхронизации: ' + sync.error); YS.err(); } if (ui.tab === 'settings') render(); }
  }
  window.addEventListener('online', () => { renderHero(); scheduleSync(); });
  window.addEventListener('offline', renderHero);
  setInterval(() => { if (document.visibilityState === 'visible' && syncOn() && (sync.auto || viewMode())) syncNow(false); }, 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && syncOn() && (sync.auto || viewMode())) syncNow(false); trackWatch(); });
  function joinTrip(code) {
    const p = YCLOUD && YCLOUD.parse(code); if (!p) { toast('Это не код поездки (должен начинаться с YT1. или YV1.)'); return false; }
    if (p.mode === 'view' && !viewMode()) localStorage.setItem(KEY + '-own', JSON.stringify(state)); // сохраняем свои данные на время просмотра
    sync.provider = 'textdb'; sync.trip = p.code; sync.error = ''; sync.last = 0; saveSync(); toast(p.mode === 'view' ? '👀 Подключено для просмотра' : '☁️ Подключено к поездке'); YS.ok(); syncNow(true); render(); return true;
  }
  function leaveTrip() { const wasView = viewMode(); sync.trip = ''; sync.error = ''; saveSync();
    if (wasView) { const own = safeJSON(localStorage.getItem(KEY + '-own')); state = normalize(own); localStorage.removeItem(KEY + '-own'); persist(true); }
    poiCache = null; render(); toast('Отключено от облака'); }
  function shareTrip(view) {
    const code = view ? YCLOUD.viewCode(sync.trip) : sync.trip; const http = location.protocol.startsWith('http');
    const site = YCON && YCON.SITE, here = http ? location.origin + location.pathname.replace(/index\.html$/, '') : '';
    const link = (here && site && here.startsWith(site)) || !site ? (here ? here + '#trip=' + code : '') : site + '#trip=' + code;
    const txt = view ? `Следи за моей поездкой на Yaris Cross 🚙\n${link ? 'Открой: ' + link + '\n' : 'Открой файл yaris-tracker.html → Настройки → Облако → «Подключиться по коду» и вставь код:\n'}${code}` : `Код поездки Yaris (полный доступ, только для себя):\n${code}`;
    if (navigator.share && /Android|iPhone|iPad/i.test(navigator.userAgent)) navigator.share({ text: txt }).catch(() => { }); else navigator.clipboard.writeText(txt).then(() => toast(view ? 'Скопировано — отправьте близким' : 'Код скопирован'), () => prompt('Скопируйте:', txt));
  }

  // ---------- трек: точки GPS, пока приложение открыто + чек-ины ----------
  let trkWatch = null;
  function lastTrack() { const T = live(state.track); let b = null; T.forEach(t => { if (!b || t.t > b.t) b = t; }); return b; }
  function addTrack(lat, lng, acc, extra) { const t = touch(Object.assign({ id: uid(), t: now(), lat: +(+lat).toFixed(5), lng: +(+lng).toFixed(5), acc: Math.round(acc || 0) || undefined }, extra || {})); state.track.push(t);
    // ограничиваем размер: >5000 точек — прореживаем старые не-чек-ины
    const T = live(state.track); if (T.length > 5000) { T.filter(x => !x.k).sort((a, b) => a.t - b.t).filter((x, i) => i % 2).slice(0, 800).forEach(x => { const i = state.track.indexOf(x); if (i >= 0) state.track.splice(i, 1); }); }
    return t; }
  function onTrackPos(pos) {
    const c = pos.coords; if ((c.accuracy || 0) > 1500) return;
    const L0 = lastTrack(), d = L0 ? hav(L0.lat, L0.lng, c.latitude, c.longitude) : 1e9, dt = L0 ? now() - L0.t : 1e12;
    const ns = nearestStage(c.latitude, c.longitude);
    ui.geo = { lat: +c.latitude.toFixed(5), lng: +c.longitude.toFixed(5), acc: Math.round(c.accuracy || 0), ts: pos.timestamp || now(), stage: ns.stage.id, km: Math.round(ns.km), off: Math.round(ns.off) }; cache.geo = ui.geo;
    arrived(ns);
    if (d > 1 || (dt > 10 * 6e4 && d > 0.15) || dt > 60 * 6e4) { addTrack(c.latitude, c.longitude, c.accuracy, { by: sync.device }); persist(true); scheduleSync(dt > 5 * 6e4 ? 3000 : 90000); if (map) { drawTrack(); drawGeo(); } }
    try { localStorage.setItem(CKEY, JSON.stringify(cache)); } catch (e) { }
    renderGeoBar();
  }
  function trackWatch() {
    const want = sync.track && document.visibilityState === 'visible' && !viewMode() && 'geolocation' in navigator;
    if (want && trkWatch == null) trkWatch = navigator.geolocation.watchPosition(onTrackPos, () => { }, { enableHighAccuracy: true, maximumAge: 30000, timeout: 60000 });
    if (!want && trkWatch != null) { navigator.geolocation.clearWatch(trkWatch); trkWatch = null; }
  }
  // прибытие на новый этап — колокольчик и запись в дневник
  function arrived(ns) { if (!ns || ns.off > 60) return; if (cache.lastStage && cache.lastStage !== ns.stage.id) { YS.chime(); toast('🛬 Добро пожаловать: ' + ns.stage.name); diaryAdd({ kind: 'arrive', name: 'Въехали: ' + ns.stage.name, stage: ns.stage.id, lat: ui.geo && ui.geo.lat, lng: ui.geo && ui.geo.lng }); persist(); } cache.lastStage = ns.stage.id; }
  function diaryAdd(d) { const e = touch(Object.assign({ id: uid(), t: now(), by: sync.device }, d)); if (!e.stage && isFinite(e.lat)) e.stage = nearestStage(e.lat, e.lng).stage.id; state.diary.push(e); return e; }
  function checkin() {
    if (viewMode()) return toast('Режим просмотра');
    if (!navigator.geolocation) return toast('GPS недоступен');
    toast('📍 Определяю место…');
    navigator.geolocation.getCurrentPosition(async (pos) => { const c = pos.coords, lat = +c.latitude.toFixed(5), lng = +c.longitude.toFixed(5);
      gotPos(pos, true); const nm = await revGeo(lat, lng);
      sheet('📍 Я здесь', `<p class="muted small">${esc(nm || lat + ', ' + lng)} · ±${Math.round(c.accuracy || 0)} м</p>${fld('Заметка (необязательно)', '<textarea name="note" rows="2" placeholder="Например: заправился, всё хорошо, еду дальше"></textarea>')}`,
        (fd) => { addTrack(lat, lng, c.accuracy, { k: 1, note: fd.note.trim(), name: nm, by: sync.device }); diaryAdd({ kind: 'checkin', name: nm || 'Чек-ин', note: fd.note.trim(), lat, lng }); YS.pin(); commit('Отмечено' + (syncOn() ? ' — близкие увидят после синхронизации' : '')); scheduleSync(800); }, { ok: 'Отметиться', noFocus: true });
    }, geoErr, { enableHighAccuracy: true, maximumAge: 60000, timeout: 20000 });
  }
  function noteForm() { sheet('📝 Заметка в дневник', fld('Текст', '<textarea name="note" rows="3" required></textarea>'), (fd) => { if (!fd.note.trim()) return false; const g = geoFresh() ? ui.geo : null; diaryAdd({ kind: 'note', name: 'Заметка', note: fd.note.trim(), lat: g && g.lat, lng: g && g.lng, stage: g ? g.stage : placeStage() }); YS.pin(); commit('Записано'); }); }

  // ---------- просмотр фото ----------
  function lightbox(pid, i) {
    const p = poiById(pid) || PK.points.find(x => x.id === pid); const ph = phOf(p); if (!ph.length) return; i = (+i || 0) % ph.length;
    let el = $('#lightbox'); if (!el) { el = document.createElement('div'); el.id = 'lightbox'; } const host = document.fullscreenElement || document.webkitFullscreenElement || document.body; if (el.parentNode !== host) host.appendChild(el);
    const x = ph[i], big = YCON.url(x[0], window.innerWidth > 1100 ? 1920 : 1280, x[4]);
    el.innerHTML = `<div class="lb-bg" data-lb="x"></div><figure><img src="${esc(big)}" alt="${esc(p.name)}" data-f="${esc(x[0])}" data-w="${window.innerWidth > 1100 ? 1920 : 1280}"${x[4] ? ` data-ow="${x[4]}"` : ''}><figcaption><b>${esc(p.name)}</b>${x[3] ? ` <em>· ${esc(x[3])}</em>` : ''}<small>Фото: ${esc(x[1])} · ${esc(x[2])} · <a href="${YCON.page(x[0])}" target="_blank" rel="noopener">Commons ↗</a></small></figcaption></figure>
      ${ph.length > 1 ? `<button class="lb-n lb-p" data-lb="p" aria-label="Назад">‹</button><button class="lb-n lb-nx" data-lb="n" aria-label="Вперёд">›</button><div class="lb-dots">${ph.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>` : ''}<button class="lb-x" data-lb="x" aria-label="Закрыть">✕</button>
      <button class="btn sm go lb-map" data-lb="m">🗺️ На карте</button>`;
    el.classList.add('open'); el.dataset.pid = pid; el.dataset.i = i; YCON.fix(el); YCON.keep(YCON.rawUrl(x[0], window.innerWidth > 1100 ? 1920 : 1280, x[4]));
    const im = $('img', el); im.onerror = () => { im.replaceWith(Object.assign(document.createElement('div'), { className: 'lb-na', textContent: navigator.onLine ? 'Фото не загрузилось' : 'Нет интернета — это фото ещё не скачано для офлайна' })); };
    el.onclick = (e) => { const b = e.target.closest('[data-lb]'); if (!b) return; const k = b.dataset.lb; if (k === 'x') { el.classList.remove('open'); return; } if (k === 'm') { el.classList.remove('open'); ui.poi = pid; ui.stage = poiStage(p); go('route'); return; } YS.soft(); lightbox(pid, (i + (k === 'n' ? 1 : ph.length - 1)) % ph.length); };
    let sx = null; el.ontouchstart = (e) => { sx = e.touches[0].clientX; }; el.ontouchend = (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 50 && ph.length > 1) lightbox(pid, (i + (dx < 0 ? 1 : ph.length - 1)) % ph.length); };
  }
  // загрузка фото для офлайна
  function photoUrls(points, sizes) { const out = []; points.forEach(p => phOf(p).forEach((x, k) => (sizes || [330, 960]).forEach(w => { if (k < 4) out.push(YCON.rawUrl(x[0], w, x[4])); }))); return out; }
  async function dlPhotos(points, label, heroStage) {
    if (!YCON) return; const urls = photoUrls(points);
    if (heroStage) sceneList(heroStage).forEach(sc => { const I = sceneInfo(sc); if (I.f) urls.push(YCON.rawUrl(I.f, 1280)); else if (I.src && /^https?:/.test(I.src)) urls.push(I.src); });
    toast(`⬇ ${label}: ${urls.length} фото…`);
    try { const r = await YCON.download(urls, (d, t) => { const el = $('#toast'); if (el && t) { el.innerHTML = `<span>⬇ ${esc(label)}: ${d}/${t}</span>`; el.classList.add('show'); } });
      toast(`✓ ${label}: сохранено ${r.ok} (${(r.bytes / 1048576).toFixed(1)} МБ)${r.already ? `, уже было ${r.already}` : ''}${r.fail ? `, ошибок ${r.fail}` : ''}`); YS.ok(); if (ui.tab === 'settings') render(); }
    catch (e) { toast('Не удалось: ' + e.message); YS.err(); }
  }

  // ---------- файлы ----------
  async function download(name, text, type) {
    const blob = new Blob([text], { type });
    try { const file = new File([blob], name, { type }); if (navigator.canShare && navigator.canShare({ files: [file] }) && /Android|iPhone|iPad/i.test(navigator.userAgent)) { await navigator.share({ files: [file], title: name }); return; } } catch (e) { if (e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function exportCSV() {
    const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = [['Дата', 'Группа', 'Категория', 'Описание', 'Сумма', 'Валюта', 'Курс', 'Сумма ₽', 'Место', 'Источник']];
    spends().slice().reverse().forEach(s => { const c = catById(s.cat); const e = s.src === 'exp' ? state.expenses.find(x => x.id === s.id) : null; rows.push([s.date, D.GROUPS[c.group].name, c.name, s.desc, String(s.amount).replace('.', ','), s.cur, e ? String(e.rate).replace('.', ',') : 1, String(Math.round(s.rub * 100) / 100).replace('.', ','), s.place || '', { exp: 'расход', fuel: 'заправка', service: 'ТО' }[s.src]]); });
    rows.push([]); rows.push(['Заправки']); rows.push(['Дата', 'Одометр', 'Литры', '₽/л', 'Сумма', 'Полный', 'АЗС', 'л/100']);
    const fs = fuelStats(); fs.F.forEach(f => rows.push([f.date, f.odo, String(f.liters).replace('.', ','), String(f.price).replace('.', ','), String(f.total).replace('.', ','), f.full ? 'да' : 'нет', f.station, fs.per[f.id] ? fmt1(fs.per[f.id]) : '']));
    download(`yaris-rashody-${today()}.csv`, '\ufeff' + rows.map(r => r.map(q).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
  }
  function importFile(file) {
    const rd = new FileReader(); rd.onload = () => { const data = safeJSON(rd.result); if (!data || (data.schema !== 2 && data.schema !== 3)) return toast('Это не файл Yaris Trip');
      sheet('Импорт данных', `<p>Файл: <b>${esc(file.name)}</b><br>${live(data.expenses || []).length} расходов, ${live(data.fuel || []).length} заправок.</p><label class="sw-row"><input type="radio" name="mode" value="merge" checked> <span><b>Объединить</b> — добавить новое и обновить изменённое (рекомендуется)</span></label><label class="sw-row"><input type="radio" name="mode" value="replace"> <span><b>Заменить</b> — стереть данные на этом устройстве</span></label>`,
        (fd) => { state = fd.mode === 'replace' ? normalize(data) : merge(state, data); commit('Импортировано'); }, { ok: 'Импортировать', noFocus: true }); };
    rd.readAsText(file);
  }

  // ---------- демо ----------
  function loadDemo() {
    const PST = { 'Владивосток': 'vlad', 'Хабаровск': 'khab', 'Белогорск': 'blag', 'Благовещенск': 'blag', 'Сковородино': 'chita', 'Могоча': 'chita', 'Чита': 'chita', 'Улан-Удэ': 'uude', 'Байкал': 'baikal', 'Слюдянка': 'baikal' };
    const E = (date, cat, desc, amount, cur, place) => { const r = cur === 'RUB' ? 1 : rate(cur); return touch({ id: uid(), demo: true, date, cat, desc: '[демо] ' + desc, amount, cur, rate: r, rub: Math.round(amount * r), place: place || '', stage: PST[place] || '' }); };
    const ex = [E('2027-03-18', 'lot', 'Лот USS Tokyo, Z Adventure гибрид', 2235000, 'JPY'), E('2027-03-18', 'aucfee', 'Аукционный сбор', 20000, 'JPY'), E('2027-03-19', 'agent', 'Комиссия агента', 50000, 'JPY'), E('2027-03-20', 'bank', 'SWIFT перевод + комиссия банка', 14500, 'RUB'),
      E('2027-03-22', 'jpdeliv', 'Доставка до порта Тояма', 15000, 'JPY'), E('2027-06-30', 'jpstore', 'Стоянка в Японии 3 мес. (ждём проходную)', 30000, 'JPY'), E('2027-07-10', 'freight', 'Фрахт Тояма → Владивосток', 900, 'USD'),
      E('2027-07-20', 'duty', 'Пошлина (3–5 лет)', 229000, 'RUB', 'Владивосток'), E('2027-07-20', 'util', 'Утильсбор', 5200, 'RUB', 'Владивосток'), E('2027-07-20', 'customsfee', 'Таможенный сбор', 12000, 'RUB', 'Владивосток'),
      E('2027-07-21', 'broker', 'Брокер', 8000, 'RUB', 'Владивосток'), E('2027-07-22', 'sbkts', 'СБКТС + ЭПТС', 12000, 'RUB', 'Владивосток'), E('2027-07-22', 'svh', 'СВХ 5 дней', 7500, 'RUB', 'Владивосток'),
      E('2027-07-19', 'flight', 'Перелёт Барнаул → Владивосток', 23800, 'RUB'), E('2027-07-23', 'osago', 'ОСАГО', 7600, 'RUB', 'Владивосток'), E('2027-07-15', 'ozon', 'Плёнка, коврики, ароматизатор (Озон)', 9800, 'RUB', 'Владивосток'),
      E('2027-07-23', 'hotel', 'Хостел у вокзала', 3200, 'RUB', 'Владивосток'), E('2027-07-23', 'food', 'Гребешок и краб на Спортивной гавани', 2900, 'RUB', 'Владивосток'), E('2027-07-24', 'hotel', 'Гостиница', 3900, 'RUB', 'Хабаровск'),
      E('2027-07-24', 'food', 'Уха из сазана', 1600, 'RUB', 'Хабаровск'), E('2027-07-25', 'food', 'Китайский ужин с видом на Хэйхэ', 2100, 'RUB', 'Благовещенск'), E('2027-07-25', 'hotel', 'Гостиница на набережной', 4200, 'RUB', 'Благовещенск'),
      E('2027-07-26', 'hotel', 'Мотель на трассе', 2500, 'RUB', 'Сковородино'), E('2027-07-27', 'hotel', 'Мотель', 2300, 'RUB', 'Могоча'), E('2027-07-28', 'food', 'Позы в Чите', 950, 'RUB', 'Чита'), E('2027-07-28', 'hotel', 'Гостиница', 3600, 'RUB', 'Чита'),
      E('2027-07-29', 'fun', 'Иволгинский дацан', 500, 'RUB', 'Улан-Удэ'), E('2027-07-29', 'food', 'Буузы и бухлёр', 1200, 'RUB', 'Улан-Удэ'), E('2027-07-30', 'food', 'Омуль копчёный', 900, 'RUB', 'Байкал'), E('2027-07-30', 'hotel', 'Гостевой дом у Байкала', 4500, 'RUB', 'Слюдянка')];
    const odo0 = 17200; const fu = [[0, '2027-07-23', 0, 36, 62.5, true, 'Владивосток'], [1, '2027-07-24', 760, 33.8, 63.1, true, 'Хабаровск'], [2, '2027-07-25', 1290, 28.1, 64.2, true, 'Белогорск'], [3, '2027-07-26', 1720, 18.0, 66, false, 'Сковородино'],
      [4, '2027-07-27', 2210, 30.5, 67.4, true, 'Могоча'], [5, '2027-07-28', 2860, 34.9, 65.8, true, 'Чита'], [6, '2027-07-29', 3510, 35.6, 64.9, true, 'Улан-Удэ'], [7, '2027-07-30', 3830, 17.2, 66.3, true, 'Слюдянка']]
      .map(r => touch({ id: uid(), demo: true, date: r[1], odo: odo0 + r[2], liters: r[3], price: r[4], total: Math.round(r[3] * r[4] * 100) / 100, full: r[5], station: '[демо] ' + r[6], stage: PST[r[6]] || '' }));
    const sv = [touch({ id: uid(), demo: true, date: '2027-07-22', odo: odo0, kind: 'oil', desc: '[демо] Масло 0W-16 + фильтр перед перегоном', cost: 4800 }), touch({ id: uid(), demo: true, date: '2027-07-28', odo: odo0 + 2860, kind: 'wash', desc: '[демо] Мойка после трассы', cost: 700 })];
    state.expenses.push(...ex); state.fuel.push(...fu); state.service.push(...sv);
    const r = state.reminders.find(x => x.id === 'oil'); if (r && !r.lastKm) { r.lastKm = odo0; touch(r); }
    const doneIds = []; stagesSorted().slice(0, 6).forEach(s => { if (!s.done) { s.done = true; touch(s); doneIds.push(s.id); } });
    Object.assign(state.settings, { demoDone: doneIds }); if (!state.settings.car.odo) state.settings.car.odo = odo0; touch(state.settings);
    commit('Загружены демо-данные');
  }
  function demoOff() { ['expenses', 'fuel', 'service'].forEach(k => state[k].forEach(x => { if (x.demo && !x.deleted) { x.deleted = true; touch(x); } }));
    (state.settings.demoDone || []).forEach(id => { const s = state.stages.find(x => x.id === id); if (s) { s.done = false; touch(s); } }); state.settings.demoDone = []; touch(state.settings); commit('Демо-данные убраны'); }

  // ---------- тосты ----------
  let toastT;
  function toast(msg, undo) { const t = $('#toast'); t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button>Отменить</button>' : ''}`; t.classList.add('show'); clearTimeout(toastT);
    if (undo) $('button', t).onclick = () => { undo(); t.classList.remove('show'); }; toastT = setTimeout(() => t.classList.remove('show'), undo ? 5000 : 2600); }

  // ---------- события ----------

  async function changePass() {
    const a = ($('#pass-new') || {}).value || '', b = ($('#pass-new2') || {}).value || '';
    if (!a) return toast('Введите новый пароль');
    if (a !== b) return toast('Пароли не совпадают');
    if (a.length < 4) return toast('Слишком короткий пароль');
    const old = tripPass();
    localStorage.setItem(PKEY, await passHash(a));
    sessionStorage.setItem('yaris-pass', a); sessionStorage.setItem('yaris-unlocked', '1');
    if (patGet() && old && YCLOUD) {
      try { await syncNow(false); toast('Пароль сменён, файл на GitHub перешифрован'); }
      catch (e) { toast('Пароль на устройстве сменён, облако не перешифровалось: ' + e.message); return; }
    } else toast('Пароль сменён на этом устройстве');
  }
  function bindGate() {
    const g = $('#gate'); if (!g) return;
    const go = async () => {
      const v = (($('#gate-pass') || {}).value || '').trim();
      if (!(await passMatches(v))) { toast('Неверный пароль'); return; }
      sessionStorage.setItem('yaris-unlocked', '1'); sessionStorage.setItem('yaris-pass', v);
      g.hidden = true; document.body.classList.remove('gated'); startApp();
    };
    g.addEventListener('submit', ev => { ev.preventDefault(); go(); });
    const b = $('[data-act=gate-go]', g); if (b) b.addEventListener('click', ev => { ev.preventDefault(); go(); });
  }

  function go(tab) { ui.tab = tab; if (location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }

  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab],[data-act],[data-filter],[data-map],[data-color],[data-themem],[data-preview],[data-prov]'); if (!t || t.closest('#sheet .sheet-p') && !t.dataset.act) return;
    if (!['lightbox', 'scene-next'].includes(t.dataset.act)) YS.tap(); helloOnce();
    if (t.dataset.prov) { sync.provider = 'github'; saveSync(); render(); return; }
    if (t.dataset.tab) { if (mapFsOn()) mapFs(false); go(t.dataset.tab); if (t.dataset.sub) setTimeout(() => { const el = $('#' + t.dataset.sub); el && el.scrollIntoView({ behavior: 'smooth' }); }, 80); return; }
    if (t.dataset.filter) { ui.filter = t.dataset.filter; render(); return; }
    if (t.dataset.map) { ui.mapMode = t.dataset.map; render(); return; }
    if (t.dataset.color) { state.settings.car.color = t.dataset.color; touch(state.settings); commit(); return; }
    if (t.dataset.themem) { state.settings.themeMode = t.dataset.themem; touch(state.settings); lastScene = ''; commit(); return; }
    if (t.dataset.preview) { const st = stagesSorted().find(s => s.theme === t.dataset.preview); ui.stage = st ? st.id : null; ui.poi = null; applyTheme(); toast('Тема: ' + D.THEMES[t.dataset.preview].name); return; }
    const id = t.dataset.id, a = t.dataset.act; const find = (k) => state[k].find(x => x.id === id);
    const acts = {
      'add-exp': () => viewMode() ? toast('Режим просмотра') : expenseForm(), 'edit-exp': () => expenseForm(find('expenses')), 'add-fuel': () => viewMode() ? toast('Режим просмотра') : fuelForm(), 'edit-fuel': () => fuelForm(find('fuel')),
      'add-service': () => serviceForm(), 'edit-service': () => serviceForm(find('service')), 'add-rem': () => remForm(), 'edit-rem': () => remForm(find('reminders')),
      'edit-car': carForm, 'add-cat': () => catForm(), 'edit-cat': () => catForm(find('categories')),
      'sel-stage': () => selectStage(id), 'goto-stage': () => { ui.stage = id; go('route'); }, 'toggle-stage': () => { const s = find('stages'); s.done = !s.done; upsert('stages', s); if (s.done) { YS.chime(); diaryAdd({ kind: 'stage', name: 'Этап пройден: ' + s.name, stage: s.id, ref: s.id, lat: s.lat, lng: s.lng }); } else live(state.diary).filter(d => d.kind === 'stage' && d.ref === s.id).forEach(d => { d.deleted = true; touch(d); }); commit(s.done ? `✓ ${s.name} пройден!` : ''); },
      'edit-stage': () => stageForm(find('stages')), 'add-poi': () => poiForm({ stage: t.dataset.stage, kind: 'view', lat: '', lng: '' }), 'edit-poi': () => { e.stopPropagation(); poiForm(find('pois')); },
      'hide-poi': () => { const p = poiById(id); if (!p) return; const o = state.pois.find(x => x.id === id) || { id, ref: true }; o.deleted = true; upsert('pois', o); persist(); if (map) map.closePopup(); ui.poi = null; render(); toast(`«${p.name}» скрыто`, () => { o.deleted = false; touch(o); persist(); render(); }); },
      'layer': () => toggleLayer(id), 'layers-all': setAllLayers, 'gps': () => locate(false), 'follow': () => locate(true),
      'cf': () => { ui.cf = ui.cf === id ? null : id; render(); }, 'cf-clear': () => { ui.cf = null; render(); }, 'cf-open': () => { ui.filter = ui.cf || 'all'; go('expenses'); },
      'sel-poi': () => { if (e.target.closest('a,.link,.vis-b')) return; const p = poiById(id); if (!p) return; if (ui.poi === id && infoId === id) { closeMapInfo(); ui.poi = null; mapSelKey = selKey(); return; } if (!layerOn(p.layer)) { cache.layers = cache.layers || {}; cache.layers[p.layer] = true; } showPoiOnMap(p); },
      'visit-poi': () => { e.stopPropagation(); const p = poiById(id); if (!p) return; const o = state.pois.find(x => x.id === id) || { id, ref: true }; o.visited = !p.visited; upsert('pois', o);
        if (o.visited) { diaryAdd({ kind: 'visit', ref: id, name: p.name, lat: p.lat, lng: p.lng, stage: poiStage(p) }); YS.pin(); } else live(state.diary).filter(d => d.kind === 'visit' && d.ref === id).forEach(d => { d.deleted = true; touch(d); });
        persist(); if (map) map.closePopup(); render(); toast(o.visited ? '✓ Были здесь — записано в дневник' : 'Отметка снята'); },
      'poi-more': () => { const p = poiById(id); if (!p) return; if (mapFsOn()) mapFs(false); closeMapInfo(); ui.poi = id; ui.stage = poiStage(p); mapSelKey = selKey(); if (map) map.closePopup(); if (ui.tab !== 'route') go('route'); else render(); setTimeout(() => { const el = $('#poi-inset'); el && el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 120); },
      'lightbox': () => { e.stopPropagation(); lightbox(id, t.dataset.i); },
      'exp-map': () => { e.stopPropagation(); const x = spends().find(z => z.id === id); if (!x || !x.geo) return; ui.focus = { id, lat: x.geo.lat, lng: x.geo.lng }; ui.stage = spendStage(x) || null; ui.poi = null; ui.mapMode = 'map'; cache.layers = cache.layers || {}; cache.layers.spend = true; go('route'); },
      'flt': () => { ui.filter = id; ui.q = ''; go('expenses'); },
      'checkin': checkin, 'add-note': noteForm,
      'trk-last': () => { const T = trackPts(), l = T[T.length - 1]; if (!l) return toast('Трека пока нет'); cache.layers = cache.layers || {}; cache.layers.track = true; ui.focus = { id: 'last', lat: l.lat, lng: l.lng }; ui.mapMode = 'map'; ui.stage = null; ui.poi = null; go('route'); },
      'dia-go': () => { const d = state.diary.find(x => x.id === id); if (!d) return; if (d.ref && poiById(d.ref)) { ui.poi = d.ref; ui.stage = poiStage(poiById(d.ref)); render(); return; } if (isFinite(d.lat) && map) map.setView([d.lat, d.lng], 13); else if (d.stage) selectStage(d.stage); },
      'dl-stage': () => { const pts = allPois().filter(p => poiStage(p) === id && phOf(p).length); dlPhotos(pts, 'Участок «' + ((state.stages.find(x => x.id === id) || {}).name || id) + '»', id); },
      'dl-all': () => { const pts = allPois().filter(p => phOf(p).length); dlPhotos(pts, 'Весь маршрут'); stagesSorted().forEach(st => sceneList(st.id)); },
      'cache-clear': async () => { if (!confirm('Удалить скачанные фото? Их можно будет загрузить снова при наличии интернета.')) return; await YCON.clear(); toast('Кэш фото очищен'); render(); },
      'trip-create': () => toast('Данные теперь хранятся на GitHub — см. настройки'),
      'trip-join': () => toast('Достаточно пароля входа и кнопки синхронизации'),
      'trip-leave': () => toast('Локальные данные всегда на устройстве. Ключ GitHub можно удалить в настройках.'),
      'share-view': () => { const u = (YCON && YCON.SITE) || location.href.split('#')[0]; navigator.clipboard.writeText(u).then(() => toast('Ссылка на приложение скопирована. Пароль сообщите отдельно.'), () => toast(u)); },
      'share-full': () => toast('Пароль входа сообщите лично. Ключ GitHub не пересылайте без нужды.'),
      'pat-save': () => { const v = ($('#gh-pat') || {}).value || ''; if (!v.trim()) return toast('Вставьте ключ'); patSet(v); toast('Ключ GitHub сохранён только на этом устройстве'); render(); },
      'pat-clear': () => { patSet(''); toast('Ключ удалён с устройства'); render(); },
      'pass-change': () => changePass(),
      'map-fs': () => mapFs(!mapFsOn()), 'map-info-x': () => { closeMapInfo(); ui.poi = null; mapSelKey = selKey(); },
      'list-toggle': () => { ui.listOpen = !ui.listOpen; const lay = $('#map-layout'), rail = $('#route-rail');
        if (lay) lay.classList.toggle('list-on', ui.listOpen), lay.classList.toggle('list-off', !ui.listOpen);
        if (rail) rail.classList.toggle('open', ui.listOpen);
        const b = $('[data-act=list-toggle].btn'); if (b) b.classList.toggle('on', ui.listOpen);
        if (ui.listOpen) setTimeout(scrollRail, 80);
        [40, 200, 400].forEach(t => setTimeout(() => map && map.invalidateSize(false), t)); },
      'list-close': () => { ui.listOpen = false; const lay = $('#map-layout'), rail = $('#route-rail'); if (lay) { lay.classList.remove('list-on'); lay.classList.add('list-off'); } if (rail) rail.classList.remove('open'); [40, 200].forEach(t => setTimeout(() => map && map.invalidateSize(false), t)); },
      'list-poi': () => { const p = poiById(id); if (p) showPoiOnMap(p); },
      'goto-cloud': () => { closeSheet(); go('settings'); setTimeout(() => { const el = $('#sync'); el && el.scrollIntoView({ behavior: 'smooth' }); }, 80); },
      'quick-sync': () => quickSheet(),
      'update-pack': () => updatePack(true),
      'reset-all': () => resetAllForm(),
      'reset-run': () => {},
      'install': doInstall, 'inst-hide': () => { localStorage.setItem('yaris-inst-hide', '1'); const b = $('#inst'); if (b) b.remove(); },
      'share-app': () => { const u = (YCON && YCON.SITE) || location.href.split('#')[0]; if (navigator.share && /Android|iPhone|iPad/i.test(navigator.userAgent)) navigator.share({ title: 'Yaris Cross — путешествие', url: u }).catch(() => { }); else navigator.clipboard.writeText(u).then(() => toast('Ссылка скопирована'), () => prompt('Ссылка на приложение:', u)); },
      'sound-toggle': () => { const on = YS.toggle(); toast(on ? '🔊 Звуки включены' : '🔇 Звуки выключены'); renderSoundBtn(); },
      'pick-cancel': () => { ui.pickPoi = null; render(); }, 'osrm': osrm,
      'scene-next': () => { const n = sceneList(id).length; if (n < 2) return; YS.whoosh(); ui.sceneT = now(); ui.alt = ui.alt || {}; const cur = sceneList(id).indexOf(lastScene); ui.alt[id] = (cur + 1) % n; applyTheme(); const rc = $('.rc-photo'); if (rc && placeStage() === id) rc.style.backgroundImage = `url('${sceneSrc(id, isDark())}')`; },
      'theme-toggle': () => { state.settings.themeMode = isDark() ? 'light' : 'dark'; touch(state.settings); commit(); },
      'sel-exp': () => { ui.selExp = ui.selExp === id ? null : id; render(); },
      'del-row': () => { e.stopPropagation(); const coll = { exp: 'expenses', fuel: 'fuel', service: 'service' }[t.dataset.src] || 'expenses'; ui.selExp = null; softDelete(coll, id, 'Запись удалена'); },
      'hero-stage': () => { ui.stage = ui.stage === id ? null : id; ui.poi = null; applyTheme(); render(); const h = $('#hero'); if (h && h.getBoundingClientRect().bottom < 0) window.scrollTo({ top: 0, behavior: 'smooth' }); },
      'goto-map': () => { if (id) ui.stage = id; go('route'); },
      'demo': loadDemo, 'demo-off': demoOff,
      'clear': () => { if (!confirm('Удалить все ваши расходы, заправки и записи ТО? Это нельзя отменить (сделайте экспорт JSON).')) return; ['expenses', 'fuel', 'service'].forEach(k => state[k].forEach(x => { if (!x.deleted) { x.deleted = true; touch(x); } })); stagesSorted().forEach(s => { if (s.done) { s.done = false; touch(s); } }); commit('Данные очищены'); },
      'export-json': () => download(`yaris-trip-${today()}.json`, JSON.stringify(state), 'application/json'), 'export-csv': exportCSV, 'import': () => $('#file-in').click(),
      'sync-now': () => syncNow(true), 'gen-code': () => { sync.code = 'yaris-' + uid() + uid().slice(0, 6); saveSync(); render(); },
      'share-code': () => { const txt = `Yaris Trip — синхронизация\nURL: ${sync.url}\nKey: ${sync.key}\nКод поездки: ${sync.code}`; if (navigator.share) navigator.share({ text: txt }).catch(() => { }); else navigator.clipboard.writeText(txt).then(() => toast('Скопировано — отправьте подруге')); },
      'copy-sql': () => navigator.clipboard.writeText(SQL).then(() => toast('SQL скопирован')),
      'rates-cbr': () => updateRates(true),
      'recalc': () => { if (!confirm('Пересчитать рубли во всех валютных записях по текущим курсам?')) return; live(state.expenses).forEach(x => { if (x.cur !== 'RUB') { x.rate = rate(x.cur); x.rub = Math.round(x.amount * x.rate * 100) / 100; touch(x); } }); commit('Пересчитано'); }
    };
    if (acts[a]) acts[a]();
  });
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'file-in' && t.files[0]) { importFile(t.files[0]); t.value = ''; }
    if (t.dataset.plan) { const c = state.categories.find(x => x.id === t.dataset.plan); c.plan = num(t.value); upsert('categories', c); persist(); render(); }
    if (t.dataset.set === 'fxFee') { const v = num(t.value); if (v >= 0 && v < 50) { state.settings.fxFee = v; touch(state.settings); commit('Комиссия сохранена'); } }
    if (t.dataset.set === 'budget') { state.settings.budget = num(t.value) || 2000000; touch(state.settings); commit('Бюджет обновлён'); }
    if (t.dataset.set === 'placeTheme') { state.settings.placeTheme = t.checked; touch(state.settings); lastScene = ''; commit(); }
    if (t.dataset.rate) { const v = num(t.value) / num(t.dataset.mul); if (v > 0) { state.settings.rates[t.dataset.rate] = v; touch(state.settings); commit('Курс сохранён'); } }
    if (t.dataset.sync) { sync[t.dataset.sync] = t.value.trim(); sync.error = ''; saveSync(); renderHero(); }
    if (t.hasAttribute('data-sync-auto')) { sync.auto = t.checked; saveSync(); }
    if (t.hasAttribute('data-sync-track')) { sync.track = t.checked; saveSync(); trackWatch(); toast(t.checked ? '🛰️ Трек пишется, пока приложение открыто' : 'Запись трека выключена'); }
    if (t.hasAttribute('data-sound')) { YS.muted = !t.checked; renderSoundBtn(); if (t.checked) YS.ok(); }
    if (t.hasAttribute('data-cbase') && YCON) { YCON.setBase(t.value); toast(t.value ? 'Зеркало фото задано' : 'Фото — из Wikimedia Commons'); render(); }
  });
  document.addEventListener('input', (e) => { if (e.target.hasAttribute('data-q')) { ui.q = e.target.value; const pos = e.target.selectionStart; render(); const s = $('[data-q]'); s.focus(); s.setSelectionRange(pos, pos); } });
  document.addEventListener('keydown', (e) => { const lb = $('#lightbox.open'); if (lb) { const k = { Escape: '.lb-x', ArrowRight: '.lb-nx', ArrowLeft: '.lb-p' }[e.key]; if (k) { e.preventDefault(); const b = $(k, lb); b && b.click(); } return; }
    if (e.key === 'Escape') { if ($('#sheet.open')) closeSheet(); else if (mapFsOn()) mapFs(false); else if (infoId) closeMapInfo(); } if (e.key === 'n' && !e.target.closest('input,textarea,select') && !$('#sheet.open')) { e.preventDefault(); expenseForm(); } });
  window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (h && h !== ui.tab && TABS.some(t => t[0] === h)) { ui.tab = h; render(); } });
  window.addEventListener('storage', (e) => { if (e.key === KEY) { state = normalize(safeJSON(e.newValue)); render(); } });
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (map) map.invalidateSize(); }, 150); });

  // service worker (только если открыто с сервера)
  if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !window.YARIS_SINGLE) {
    const had = !!navigator.serviceWorker.controller; let reloaded = false;
    navigator.serviceWorker.register('sw.js').then(r => { r.update().catch(() => { }); setInterval(() => r.update().catch(() => { }), 3600e3);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') r.update().catch(() => { }); }); }).catch(() => { });
    // новая версия активировалась — тихо перезагружаемся (если не открыта форма)
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had || reloaded) return; if ($('#sheet.open')) { toast('Доступно обновление — оно применится при следующем открытии'); return; } reloaded = true; sessionStorage.setItem('yaris-updated', '1'); location.reload(); });
  }

  window.YarisApp = { get state() { return state; }, get map() { return map; }, render, fuelStats, totals, merge, loadDemo };
  tick(); setInterval(tick, 15000);
  const onScroll = () => { document.body.classList.toggle('scrolled', window.scrollY > 40); }; window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
  // лёгкий параллакс фото и машины от курсора (только мышь)
  const hero = $('#hero'); hero.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; const r = hero.getBoundingClientRect(); hero.style.setProperty('--mx', ((e.clientX - r.left) / r.width - .5).toFixed(3)); hero.style.setProperty('--my', ((e.clientY - r.top) / r.height - .5).toFixed(3)); });
  hero.addEventListener('pointerleave', () => { hero.style.setProperty('--mx', 0); hero.style.setProperty('--my', 0); });
  // ---------- установка как приложение (PWA) ----------
  let bip = null;
  const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const iosHint = () => /CriOS|FxiOS|EdgiOS|YaBrowser/.test(navigator.userAgent) ? 'Откройте эту ссылку в <b>Safari</b>, затем «Поделиться» <b>⬆︎</b> → <b>«На экран „Домой“»</b>.' : 'Нажмите «Поделиться» <b>⬆︎</b> внизу Safari → <b>«На экран „Домой“»</b>.';
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); bip = e; installBanner(false); if (ui.tab === 'settings') render(); });
  window.addEventListener('appinstalled', () => { bip = null; const b = $('#inst'); if (b) b.remove(); toast('📲 Приложение установлено — ищите значок на экране'); });
  function installBanner(force) {
    if (standalone() || !location.protocol.startsWith('http') || $('#inst')) return; if (!force && localStorage.getItem('yaris-inst-hide')) return; if (!bip && !isIOS()) return;
    const b = document.createElement('div'); b.id = 'inst'; b.className = 'inst-b';
    b.innerHTML = `<img src="icon-192.png" alt=""><div><b>Yaris Cross на экран телефона</b><small>${bip ? 'Откроется как приложение и будет работать без интернета.' : iosHint()}</small></div>${bip ? '<button class="btn go sm" data-act="install">Установить приложение</button>' : ''}<button class="ib" data-act="inst-hide" aria-label="Скрыть">✕</button>`;
    document.body.appendChild(b); requestAnimationFrame(() => b.classList.add('on')); }
  async function doInstall() {
    if (bip) { bip.prompt(); try { const r = await bip.userChoice; if (r.outcome === 'accepted') { const b = $('#inst'); if (b) b.remove(); } } catch (e) { } bip = null; return; }
    if (isIOS()) { installBanner(true); toast('Safari: «Поделиться» → «На экран „Домой“»'); return; }
    toast(location.protocol.startsWith('http') ? 'Меню браузера ⋮ → «Установить приложение» / «Добавить на главный экран»' : 'Откройте приложение по ссылке ' + ((YCON && YCON.SITE) || '') + ' — там его можно установить');
  }
  function installCard() {
    const site = (YCON && YCON.SITE) || '', http = location.protocol.startsWith('http'), same = http && site && location.href.startsWith(site);
    const f = (n) => same ? n : site + n;
    return `<div class="card" id="install"><h3>📲 Установка и файлы</h3>
      ${standalone() ? '<p class="small"><b>✓ Приложение установлено.</b> Обновления приходят сами при открытии с интернетом.</p>' : `<p class="muted small">Одна ссылка — и приложение на телефоне: <a href="${esc(site)}" target="_blank" rel="noopener">${esc(site.replace(/^https:\/\//, ''))}</a>. После установки работает без интернета и обновляется само.</p>
      <div class="btns">${bip ? '<button class="btn go" data-act="install">📲 Установить приложение</button>' : isIOS() ? `<p class="small">${iosHint()}</p>` : '<button class="btn go" data-act="install">📲 Как установить</button>'}<button class="btn sm ghost" data-act="share-app">🔗 Поделиться ссылкой</button></div>`}
      <p class="muted small">Или скачать один файл и открывать его без сайта:</p>
      <div class="btns"><a class="btn sm" href="${esc(f('yaris-tracker.html'))}" download="yaris-tracker.html">⬇ Лёгкий файл (≈0,9 МБ)</a><a class="btn sm ghost" href="${esc(f('yaris-tracker-offline-full.html'))}" download="yaris-tracker-offline-full.html">⬇ Полный офлайн (≈8 МБ)</a></div>
      <p class="muted small">Данные хранятся в том браузере/приложении, где вы их вводите. Чтобы перенести — облако или экспорт JSON.</p></div>`;
  }
  async function updateRates(manual) {
    if (!navigator.onLine) { if (manual) toast('Нет интернета — курс не обновлён'); return; }
    try { const r = await fetch('https://www.cbr-xml-daily.ru/daily_json.js'); const j = await r.json();
      ['JPY', 'USD', 'EUR', 'CNY'].forEach(k => { const v = j.Valute[k]; if (v) state.settings.rates[k] = v.Value / v.Nominal; });
      cache.ratesAt = now(); cache.ratesDate = j.Date; try { localStorage.setItem(CKEY, JSON.stringify(cache)); } catch (e) { }
      touch(state.settings); YS.ok(); commit('Курсы ЦБ на ' + new Date(j.Date).toLocaleDateString('ru-RU')); renderHero(); }
    catch (err) { if (manual) toast('Не удалось загрузить курсы — введите вручную'); }
  }
  async function updatePack(manual) {
    if (!YCON || !YCON.remotePack) { if (manual) toast('Обновление справочника недоступно'); return; }
    if (!navigator.onLine) { if (manual) toast('Нет интернета'); return; }
    if (manual) toast('Проверяю обновления справочника…');
    try { const j = await YCON.remotePack(true);
      if (!j) { if (manual) toast('Справочник мест актуален'); return; }
      const newer = (j.built || '') > (PK.built || '');
      if (!newer && manual && !confirm('На сервере та же сборка (' + (j.built || 'без даты') + '). Заменить всё равно?')) return;
      YCON.applyPack(j); cache.packAt = now(); cache.packBuilt = j.built; try { localStorage.setItem(CKEY, JSON.stringify(cache)); } catch (e) { }
      poiCache = null; scCache = {}; YS.ok(); commit('Справочник мест обновлён' + (j.built ? ' (' + j.built + ')' : '')); if (map) { drawPois(); refreshMapInfo(); } }
    catch (err) { if (manual) toast('Не удалось обновить справочник'); }
  }
  function quickSheet() {
    const cloud = syncOn(), write = cloud && tripP() && tripP().mode === 'write';
    sheet('Обновление и сервер', `
      <div class="qsync">
        <div class="qsync-r"><div><b>💱 Курс валют ЦБ РФ</b><small>${cache.ratesAt ? 'Обновлён ' + ago(cache.ratesAt) : 'Ещё не запрашивали'}${state.settings.rates.JPY ? ' · 100 ¥ = ' + (state.settings.rates.JPY * 100).toFixed(2).replace('.', ',') + ' ₽' : ''}</small></div><button type="button" class="btn go sm" data-act="rates-cbr">Обновить курс</button></div>
        <div class="qsync-r"><div><b>☁️ Облако</b><small>${cloud ? (syncing ? 'Идёт обмен…' : 'Последний обмен: ' + ago(sync.last)) + (sync.error ? ' · ошибка: ' + esc(sync.error) : '') : 'Не подключено — создайте поездку в настройках'}</small></div>
          ${cloud ? `<div class="btns">${write ? '<button type="button" class="btn sm" data-act="sync-now">⬆ Отправить на сервер</button>' : ''}<button type="button" class="btn sm go" data-act="sync-now">☁️ Синхронизировать сейчас</button></div>` : '<button type="button" class="btn sm" data-act="goto-cloud">Открыть настройки облака</button>'}</div>
        <div class="qsync-r"><div><b>📦 Данные маршрута</b><small>Места, описания и факты этапов. ${cache.packAt ? 'Обновлены ' + ago(cache.packAt) : 'Сейчас встроена сборка ' + esc(PK.built || 'v4')}</small></div><button type="button" class="btn sm" data-act="update-pack">Обновить данные</button></div>
      </div>`, () => true, { noFocus: true, hideOk: true });
  }
  function resetAllForm() {
    const cloud = syncOn() && tripP() && tripP().mode === 'write';
    sheet('Сбросить всё', `
      <p>Будут стёрты <b>все данные на этом устройстве</b>: траты, заправки, трек, дневник, настройки, кэш фото и служебные записи. Это нельзя отменить.</p>
      <div class="btns"><button type="button" class="btn" data-act="export-json">⬇ Сначала сохранить копию JSON</button></div>
      ${cloud ? '<label class="sw-row"><input type="checkbox" name="cloud"> <span>Также удалить данные этой поездки <b>в облаке</b></span></label><p class="muted small">По умолчанию облако не трогаем — на другом телефоне записи останутся.</p>' : '<p class="muted small">Облако не подключено с правом записи — сброс только на этом устройстве.</p>'}
      <label class="fld"><span>Чтобы подтвердить, введите слово <b>СБРОС</b> заглавными буквами</span><input name="phrase" autocomplete="off" placeholder="СБРОС"></label>
    `, (fd) => { if ((fd.phrase || '').trim() !== 'СБРОС') { toast('Введите слово СБРОС заглавными буквами'); return false; }
      if (!confirm('Точно сбросить всё на этом устройстве? Окно закроется и приложение перезапустится.')) return false;
      doReset({ cloud: !!fd.cloud }); return false; }, { noFocus: true, ok: 'Сбросить всё', danger: true });
  }
  async function doReset(opts) {
    toast('Сбрасываю…');
    try {
      if (opts && opts.cloud && tripP() && tripP().mode === 'write') {
        const empty = { schema: 3, settings: { id: 'settings', budget: 2000000, rates: {}, updatedAt: now() }, expenses: [], fuel: [], service: [], stages: [], pois: [], categories: [], reminders: [], track: [], diary: [] };
        try { if (YCLOUD && patGet() && tripPass()) { const rem = await YCLOUD.getFile(sync.repo || YCLOUD.DEF_REPO, sync.file || YCLOUD.DEF_FILE, patGet()); const payload = await YCLOUD.seal({ v: 2, ts: now(), by: sync.device, state: empty }, tripPass()); await YCLOUD.putFile(sync.repo || YCLOUD.DEF_REPO, sync.file || YCLOUD.DEF_FILE, payload, rem.sha, patGet(), 'Yaris: очистка облака'); } } catch (e) { toast('Облако не очистилось: ' + e.message + '. Сбрасываю только устройство.'); }
      }
      if (YCON && YCON.clear) await YCON.clear();
      if (typeof caches !== 'undefined') { const ks = await caches.keys(); await Promise.all(ks.filter(k => /^yaris-/.test(k)).map(k => caches.delete(k))); }
      if (typeof indexedDB !== 'undefined' && indexedDB.databases) { const dbs = await indexedDB.databases(); await Promise.all((dbs || []).map(d => d && d.name ? new Promise(res => { const r = indexedDB.deleteDatabase(d.name); r.onsuccess = r.onerror = r.onblocked = () => res(); }) : null)); }
      Object.keys(localStorage).filter(k => /^yaris/.test(k)).forEach(k => localStorage.removeItem(k));
      sessionStorage.clear();
    } catch (e) { Object.keys(localStorage).filter(k => /^yaris/.test(k)).forEach(k => localStorage.removeItem(k)); }
    location.hash = '#overview'; location.reload();
  }
  function renderSoundBtn() { const b = $('[data-act=sound-toggle]'); if (b) { b.textContent = YS.muted ? '🔇' : '🔊'; b.title = YS.muted ? 'Звуки выключены' : 'Звуки включены'; } }
  let helloDone = false; function helloOnce() { if (helloDone) return; helloDone = true; if (!sessionStorage.getItem('yaris-hello')) { sessionStorage.setItem('yaris-hello', 1); YS.hello(); } }
  document.addEventListener('pointerdown', helloOnce, { once: true });
  // ссылка вида …#trip=YV1.… — подключиться к поездке
  (() => { const m = location.hash.match(/trip=((?:YT1|YV1)\.[a-f0-9]{32}\.[A-Za-z0-9_-]{43})/); if (!m) return; history.replaceState(null, '', location.pathname + '#overview'); ui.tab = 'overview';
    if (sync.trip === m[1]) return; setTimeout(() => { if (confirm(m[1].startsWith('YV1') ? 'Открыть поездку для просмотра (история, трек, где сейчас)?' : 'Подключить эту поездку с полным доступом?')) joinTrip(m[1]); }, 300); })();
  // фоновая смена пейзажей участка на главной (каждые 25 с), если не просили «меньше движения»
  setInterval(() => { if (ui.tab !== 'overview' || document.visibilityState !== 'visible' || !navigator.onLine || $('#sheet.open') || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; if (ui.sceneT && now() - ui.sceneT < 40000) return;
    const id = state.settings.placeTheme ? placeStage() : 'vlad', L0 = sceneList(id); if (L0.length < 2) return; ui.alt = ui.alt || {}; ui.alt[id] = (L0.indexOf(lastScene) + 1) % L0.length; applyTheme(); }, 25000);
  function startApp() {
    if (window.__yarisStarted) return; window.__yarisStarted = true;
    renderSoundBtn(); trackWatch(); setTimeout(() => installBanner(false), 1500);
    if (sessionStorage.getItem('yaris-updated')) { sessionStorage.removeItem('yaris-updated'); setTimeout(() => toast('✨ Приложение обновлено'), 900); }
    render(); if (sync.auto && tripPass()) syncNow(false);
  }
  bindGate();
  if (sessionStorage.getItem('yaris-unlocked') === '1' && tripPass()) startApp();
  else { const g = $('#gate'); if (g) { g.hidden = false; document.body.classList.add('gated'); } else startApp(); }
})();
