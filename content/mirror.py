#!/usr/bin/env python3
"""Зеркало фото контент-пакета Yaris Trip (необязательно).

Скачивает миниатюры Wikimedia Commons из pack.json в папку img/ с той же
структурой путей, что у Commons. Папку content/ можно затем выложить на любой
статический хостинг (GitHub Pages, свой сервер) и указать в приложении
«Настройки → Фото и офлайн → Адрес зеркала»:  https://<хост>/<путь>/img/thumb/

Запуск:  python3 mirror.py [--widths 330,960] [--out img] [--limit N]
Ничего никуда не публикует — только скачивает файлы локально.
"""
import json, os, sys, time, urllib.parse, urllib.request, argparse, hashlib

UA = 'YarisTripMirror/1.0 (personal offline cache; contact: owner)'
BASE = 'https://upload.wikimedia.org/wikipedia/commons/'

def rawenc(s):
    return urllib.parse.quote(s, safe="~-_.")  # совпадает с encodeURIComponent + !'()*

def thumb_rel(path, w, ow):
    parts = path.split('/'); raw = parts[-1]; d = '/'.join(parts[:-1])
    if ow and w >= ow:
        return None, f'{d}/{raw}', BASE + f'{d}/{rawenc(raw)}'
    tn = ('thumbnail' + os.path.splitext(raw)[1].lower()) if len(raw.encode()) > 160 else raw
    tnu = ('thumbnail' + os.path.splitext(raw)[1].lower()) if len(raw.encode()) > 160 else rawenc(raw)
    return w, f'thumb/{d}/{raw}/{w}px-{tn}', BASE + f'thumb/{d}/{rawenc(raw)}/{w}px-{tnu}'

def photos(pack):
    seen = {}
    for p in pack['points']:
        for x in p.get('ph', []): seen[x[0]] = x[4] if len(x) > 4 else 0
    for arr in pack.get('extra', {}).values():
        for x in arr: seen[x[0]] = x[4] if len(x) > 4 else 0
    return seen

def fetch(url, dst, tries=4):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=60) as r: data = r.read()
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            with open(dst, 'wb') as f: f.write(data)
            return len(data)
        except Exception as e:
            code = getattr(e, 'code', 0)
            if code == 404: return -404
            time.sleep(2 + i * 4 if code != 429 else 20)
    return -1

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--widths', default='330,960'); ap.add_argument('--out', default='img'); ap.add_argument('--limit', type=int, default=0)
    ap.add_argument('--pack', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pack.json'))
    a = ap.parse_args(); pack = json.load(open(a.pack)); P = photos(pack); ws = [int(x) for x in a.widths.split(',')]
    n = tot = fail = 0
    for f, ow in list(P.items())[: a.limit or None]:
        for w in ws:
            _, rel, url = thumb_rel(f, w, ow); dst = os.path.join(a.out, rel)
            if os.path.exists(dst): continue
            r = fetch(url, dst); n += 1
            if r > 0: tot += r
            else: fail += 1; print('FAIL', r, url, file=sys.stderr)
            time.sleep(0.25)
    print(f'файлов скачано: {n - fail}, ошибок: {fail}, объём: {tot/1048576:.1f} МБ → {a.out}/')
