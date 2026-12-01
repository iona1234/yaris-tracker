/* Yaris Trip — общее хранилище на GitHub: AES-GCM, ключ из пароля поездки (PBKDF2).
   Репозиторий по умолчанию iona1234/yaris-tracker-data (файл trip.json), публичный: читать можно без токена.
   Для записи один раз вставьте на устройство fine-grained PAT с правом Contents на этот репозиторий.
   Пароль, PAT и ключи ИИ никогда не попадают в репозиторий. */
(function () {
  'use strict';
  const DEF_REPO = 'iona1234/yaris-tracker-data';
  const DEF_FILE = 'trip.json';
  const ITER = 120000;
  const b64u = {
    enc: (buf) => btoa(String.fromCharCode.apply(null, new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
    dec: (s) => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  };
  const b64 = { enc: (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }, dec: (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; } };
  const ok = () => !!(window.crypto && crypto.subtle);
  const text = (s) => new TextEncoder().encode(s);

  async function derive(pass, salt, iter) {
    const base = await crypto.subtle.importKey('raw', text(pass), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter || ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function gz(u8, dir) {
    if (typeof CompressionStream === 'undefined') return null;
    const s = new Blob([u8]).stream().pipeThrough(dir ? new CompressionStream('gzip') : new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  async function seal(obj, pass) {
    let data = text(JSON.stringify(obj)), z = 0;
    const c = await gz(data, true); if (c) { data = c; z = 1; }
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await derive(pass, salt, ITER);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
    return JSON.stringify({ v: 2, alg: 'AES-GCM', kdf: 'PBKDF2-SHA256', iter: ITER, z, salt: b64u.enc(salt), iv: b64u.enc(iv), ct: b64.enc(ct) });
  }
  async function open(raw, pass) {
    const o = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!o || !o.ct) throw new Error('в файле нет шифра');
    const key = await derive(pass, b64u.dec(o.salt), o.iter || ITER);
    let pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64u.dec(o.iv) }, key, b64.dec(o.ct)));
    if (o.z) pt = await gz(pt, false);
    return JSON.parse(new TextDecoder().decode(pt));
  }
  async function sha256hex(s) {
    const b = await crypto.subtle.digest('SHA-256', text(s));
    return Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, '0')).join('');
  }

  function apiUrl(repo, path) {
    return 'https://api.github.com/repos/' + repo + '/contents/' + path.split('/').map(encodeURIComponent).join('/');
  }
  function headers(pat, json) {
    const h = { 'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    if (pat) h.Authorization = 'Bearer ' + pat;
    if (json) h['Content-Type'] = 'application/json';
    return h;
  }
  async function getFile(repo, path, pat) {
    const r = await fetch(apiUrl(repo || DEF_REPO, path || DEF_FILE) + '?ts=' + Date.now(), { headers: headers(pat), cache: 'no-store' });
    if (r.status === 404) return { sha: null, text: '', json: null };
    if (!r.ok) throw new Error('GitHub ответил ' + r.status);
    const j = await r.json();
    const bin = b64.dec((j.content || '').replace(/\n/g, ''));
    const t = new TextDecoder().decode(bin);
    let parsed = null; try { parsed = JSON.parse(t); } catch (e) { }
    return { sha: j.sha, text: t, json: parsed, bytes: bin.length };
  }
  async function putFile(repo, path, text, sha, pat, message) {
    if (!pat) throw new Error('Нужен ключ доступа GitHub (PAT) для записи');
    const body = { message: message || 'Yaris: обновление поездки', content: b64.enc(new TextEncoder().encode(text)), sha: sha || undefined };
    const r = await fetch(apiUrl(repo || DEF_REPO, path || DEF_FILE), { method: 'PUT', headers: headers(pat, true), body: JSON.stringify(body) });
    if (r.status === 409 || r.status === 422) { const err = new Error('конфликт'); err.conflict = true; throw err; }
    if (!r.ok) throw new Error('GitHub ответил ' + r.status + (r.status === 401 || r.status === 403 ? ' — проверьте PAT' : ''));
    const j = await r.json();
    return { sha: (j.content && j.content.sha) || sha, bytes: text.length };
  }

  // совместимость со старым кодом, больше не используем textdb-коды как основное хранилище
  function parse(code) {
    const m = String(code || '').trim().match(/(YT1|YV1)\.([a-f0-9]{32})\.([A-Za-z0-9_-]{43})/);
    return m ? { mode: m[1] === 'YT1' ? 'write' : 'view', id: m[2], key: m[3], code: m[0] } : null;
  }
  function create() { return ''; }
  const viewCode = () => '';

  window.YCLOUD = { ok, seal, open, derive, sha256hex, getFile, putFile, parse, create, viewCode, DEF_REPO, DEF_FILE, ITER };
})();
