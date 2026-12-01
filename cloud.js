/* Yaris Trip — общее хранилище без регистрации: textdb.dev, обычный JSON без шифрования.
   Идентификатор хранилища считается из пароля входа (SHA-256), так что два телефона
   с одним паролем сразу работают с одной копией. Коды и ключи GitHub не нужны. */
(function () {
  'use strict';
  const API = 'https://textdb.dev/api/data/';
  const NS = 'yaris-tracker:iona1234:v1:';
  const ok = () => !!(window.crypto && crypto.subtle);
  const text = (s) => new TextEncoder().encode(s);
  async function sha256hex(s) {
    const b = await crypto.subtle.digest('SHA-256', text(s));
    return Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, '0')).join('');
  }
  async function storeId(pass) {
    if (!pass) throw new Error('нет пароля');
    return (await sha256hex(NS + pass)).slice(0, 32);
  }
  async function get(pass) {
    const id = await storeId(pass);
    const r = await fetch(API + id, { cache: 'no-store' });
    if (!r.ok) throw new Error('сервер ответил ' + r.status);
    const t = await r.text();
    if (!t.trim()) return null;
    try { return JSON.parse(t); } catch (e) { throw new Error('в облаке лежит не JSON'); }
  }
  async function put(pass, obj) {
    const id = await storeId(pass);
    const body = JSON.stringify(obj);
    if (body.length > 950000) throw new Error('данных слишком много для бесплатного хранилища (' + Math.round(body.length / 1024) + ' КБ)');
    const r = await fetch(API + id, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body });
    if (!r.ok) throw new Error('сервер ответил ' + r.status);
    return body.length;
  }
  window.YCLOUD = { ok, sha256hex, storeId, get, put, API };
})();
