/* Yaris Trip — облако без регистрации: textdb.dev + сквозное шифрование AES-GCM (ключ только в коде поездки).
   Код поездки: YT1.<id>.<ключ>  — полный доступ (запись);  YV1.<id>.<ключ> — только просмотр (для близких).
   Сервер видит лишь зашифрованный текст; без ключа данные прочитать нельзя. */
(function () {
  'use strict';
  const API = 'https://textdb.dev/api/data/';
  const b64u = {
    enc: (buf) => btoa(String.fromCharCode.apply(null, new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
    dec: (s) => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  };
  const b64 = { enc: (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }, dec: (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; } };
  const ok = () => !!(window.crypto && crypto.subtle);
  function parse(code) {
    const m = String(code || '').trim().match(/(YT1|YV1)\.([a-f0-9]{32})\.([A-Za-z0-9_-]{43})/);
    return m ? { mode: m[1] === 'YT1' ? 'write' : 'view', id: m[2], key: m[3], code: m[0] } : null;
  }
  function create() {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16))).map(b => b.toString(16).padStart(2, '0')).join('');
    const key = b64u.enc(crypto.getRandomValues(new Uint8Array(32)));
    return 'YT1.' + id + '.' + key;
  }
  const viewCode = (code) => { const p = parse(code); return p ? 'YV1.' + p.id + '.' + p.key : ''; };
  async function k(keyStr) { return crypto.subtle.importKey('raw', b64u.dec(keyStr), 'AES-GCM', false, ['encrypt', 'decrypt']); }
  async function gz(u8, dir) {
    if (typeof CompressionStream === 'undefined') return null;
    const s = new Blob([u8]).stream().pipeThrough(dir ? new CompressionStream('gzip') : new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  async function seal(obj, keyStr) {
    let data = new TextEncoder().encode(JSON.stringify(obj)), z = 0;
    const c = await gz(data, true); if (c) { data = c; z = 1; }
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await k(keyStr), data));
    return 'YX1:' + z + ':' + b64u.enc(iv) + ':' + b64.enc(ct);
  }
  async function open(text, keyStr) {
    const m = String(text || '').trim().match(/^YX1:(\d):([A-Za-z0-9_-]+):([A-Za-z0-9+/=]+)$/); if (!m) return null;
    let pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64u.dec(m[2]) }, await k(keyStr), b64.dec(m[3])));
    if (m[1] === '1') pt = await gz(pt, false);
    return JSON.parse(new TextDecoder().decode(pt));
  }
  async function get(code) {
    const p = parse(code); if (!p) throw new Error('неверный код поездки');
    const r = await fetch(API + p.id, { cache: 'no-store' }); if (!r.ok) throw new Error('сервер ответил ' + r.status);
    const t = await r.text(); if (!t.trim()) return null;
    try { return await open(t, p.key); } catch (e) { throw new Error('не удалось расшифровать — проверьте код'); }
  }
  async function put(code, obj) {
    const p = parse(code); if (!p) throw new Error('неверный код поездки'); if (p.mode !== 'write') throw new Error('код только для просмотра');
    const body = await seal(obj, p.key); if (body.length > 950000) throw new Error('данных слишком много для бесплатного хранилища (' + Math.round(body.length / 1024) + ' КБ)');
    const r = await fetch(API + p.id, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body }); if (!r.ok) throw new Error('сервер ответил ' + r.status);
    return body.length;
  }
  window.YCLOUD = { ok, parse, create, viewCode, seal, open, get, put, API };
})();
