/* Лёгкие SVG-графики без библиотек */
window.YC = (function () {
  const fmt = (v) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(v);
  const short = (v) => Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(2).replace('.', ',') + ' млн' : Math.abs(v) >= 1e3 ? Math.round(v / 1e3) + ' т' : fmt(v);
  function empty(msg) { return `<div class="chart-empty">${msg || 'Пока нет данных'}</div>`; }

  function donut(items, opts = {}) {
    const total = items.reduce((a, b) => a + b.value, 0);
    if (!total) return empty(opts.empty);
    const R = 70, r = 46, cx = 90, cy = 90; let a0 = -Math.PI / 2; let paths = '';
    items.forEach((it, i) => {
      const frac = it.value / total; const a1 = a0 + frac * Math.PI * 2 - (items.length > 1 ? 0.012 : 0);
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const p = (ang, rad) => `${cx + rad * Math.cos(ang)} ${cy + rad * Math.sin(ang)}`;
      const d = frac >= 0.9999 ? `M${cx} ${cy - R} A${R} ${R} 0 1 1 ${cx - 0.01} ${cy - R} L${cx - 0.01} ${cy - r} A${r} ${r} 0 1 0 ${cx} ${cy - r} Z`
        : `M${p(a0, R)} A${R} ${R} 0 ${large} 1 ${p(a1, R)} L${p(a1, r)} A${r} ${r} 0 ${large} 0 ${p(a0, r)} Z`;
      const dim = opts.sel && opts.sel !== it.key ? ' dim' : '', act = opts.act && it.key ? ` data-act="${opts.act}" data-id="${it.key}"` : '';
      paths += `<path d="${d}" fill="${it.color}" class="seg${dim}${opts.sel === it.key ? ' hot' : ''}"${act} style="animation-delay:${i * 40}ms;transform-origin:90px 90px" data-tip="${it.label}: ${fmt(it.value)} ${opts.unit || '₽'} (${Math.round(frac * 100)}%)"><title>${it.label}: ${fmt(it.value)} ${opts.unit || '₽'} (${Math.round(frac * 100)}%)</title></path>`;
      a0 = a0 + frac * Math.PI * 2;
    });
    const legend = items.slice(0, opts.legend || 8).map(it => `<li class="${opts.sel && opts.sel !== it.key ? 'dim' : ''}"${opts.act && it.key ? ` data-act="${opts.act}" data-id="${it.key}"` : ''}><i style="background:${it.color}"></i><span>${it.label}</span><b>${short(it.value)}${opts.pct ? ` <small>${Math.round(it.value / total * 100)}%</small>` : ''}</b></li>`).join('');
    const sel = opts.sel && items.find(i => i.key === opts.sel);
    return `<div class="donut-wrap"><svg viewBox="0 0 180 180" class="donut">${paths}<text x="90" y="86" text-anchor="middle" class="donut-v">${short(sel ? sel.value : total)}</text><text x="90" y="104" text-anchor="middle" class="donut-l">${sel ? Math.round(sel.value / total * 100) + '% · ' + String(sel.label).slice(0, 12) : (opts.center || '₽ всего')}</text></svg><ul class="legend">${legend}</ul></div>`;
  }

  // series: [{name,color,points:[{x:Date|number,y}]}]
  function line(series, opts = {}) {
    const pts = series.flatMap(s => s.points);
    if (pts.length < (opts.min || 2)) return empty(opts.empty);
    const W = opts.wide ? 1000 : 600, H = opts.wide ? 250 : 220, L = 48, Rr = 12, T = 14, B = 28;
    const xs = pts.map(p => +p.x), ys = pts.map(p => p.y);
    let x0 = Math.min(...xs), x1 = Math.max(...xs); if (x0 === x1) { x0 -= 864e5; x1 += 864e5; }
    let y0 = opts.zero === false ? Math.min(...ys) : Math.min(0, ...ys), y1 = Math.max(...ys);
    if (opts.zero === false) { const pad = (y1 - y0) * 0.2 || 1; y0 -= pad; y1 += pad; }
    if (y1 === y0) y1 = y0 + 1;
    const X = (x) => L + (x - x0) / (x1 - x0) * (W - L - Rr), Y = (y) => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);
    let g = '';
    for (let i = 0; i <= 4; i++) { const v = y0 + (y1 - y0) * i / 4, y = Y(v); g += `<line x1="${L}" x2="${W - Rr}" y1="${y}" y2="${y}" class="gl"/><text x="${L - 6}" y="${y + 4}" text-anchor="end" class="ax">${opts.fmtY ? opts.fmtY(v) : short(v)}</text>`; }
    const nT = 4; for (let i = 0; i <= nT; i++) { const v = x0 + (x1 - x0) * i / nT; g += `<text x="${X(v)}" y="${H - 8}" text-anchor="middle" class="ax">${opts.fmtX ? opts.fmtX(v) : new Date(v).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}</text>`; }
    let body = '';
    series.forEach((s, si) => {
      const P = s.points.slice().sort((a, b) => a.x - b.x); if (!P.length) return;
      const d = P.map((p, i) => (i ? 'L' : 'M') + X(+p.x).toFixed(1) + ' ' + Y(p.y).toFixed(1)).join(' ');
      if (s.area !== false) body += `<path d="${d} L${X(+P[P.length - 1].x)} ${Y(Math.max(y0, 0))} L${X(+P[0].x)} ${Y(Math.max(y0, 0))} Z" style="fill:${s.color}" opacity=".14"/>`;
      body += `<path d="${d}" fill="none" style="stroke:${s.color}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" class="draw" ${s.dash ? 'stroke-dasharray="6 6"' : ''}/>`;
      if (P.length < 60) body += P.map(p => `<circle cx="${X(+p.x)}" cy="${Y(p.y)}" r="3.6" style="fill:${s.color}" class="dot"><title>${p.label || ''} ${opts.fmtY ? opts.fmtY(p.y) : fmt(p.y)}</title></circle>`).join('');
    });
    const leg = series.length > 1 ? `<div class="chart-leg">${series.map(s => `<span><i style="background:${s.color}"></i>${s.name}</span>`).join('')}</div>` : '';
    return `<svg viewBox="0 0 ${W} ${H}" class="line-chart">${g}${body}</svg>${leg}`;
  }

  function bars(items, opts = {}) {
    if (!items.length) return empty(opts.empty);
    const W = 600, H = 220, L = 48, T = 14, B = 30;
    const max = Math.max(...items.map(i => i.value), 1);
    const bw = (W - L - 10) / items.length;
    let g = '';
    for (let i = 0; i <= 4; i++) { const v = max * i / 4, y = T + (1 - i / 4) * (H - T - B); g += `<line x1="${L}" x2="${W - 10}" y1="${y}" y2="${y}" class="gl"/><text x="${L - 6}" y="${y + 4}" text-anchor="end" class="ax">${short(v)}</text>`; }
    const every = Math.ceil(items.length / 8);
    items.forEach((it, i) => {
      const h = (it.value / max) * (H - T - B), x = L + i * bw + bw * 0.15, y = H - B - h;
      const act = opts.act && it.key ? ` data-act="${opts.act}" data-id="${it.key}"` : '', dim = opts.sel && opts.sel !== it.key ? ' dim' : '';
      if (it.parts && it.parts.length) { let yy = H - B; g += `<g class="bar${dim}"${act} style="animation-delay:${i * 25}ms">`; it.parts.forEach(p => { const ph = (p.value / max) * (H - T - B); yy -= ph; g += `<rect x="${x}" y="${yy}" width="${bw * 0.7}" height="${Math.max(ph, .5)}" style="fill:${p.color}"><title>${it.label} · ${p.label}: ${fmt(p.value)} ₽</title></rect>`; }); g += `<rect x="${x}" y="${y}" width="${bw * 0.7}" height="${Math.max(h, 1)}" fill="transparent"><title>${it.label}: ${fmt(it.value)} ₽</title></rect></g>`; }
      else g += `<rect x="${x}" y="${y}" width="${bw * 0.7}" height="${Math.max(h, 1)}" rx="${Math.min(6, bw * 0.2)}" style="fill:${it.color || 'var(--accent)'};animation-delay:${i * 25}ms" class="bar${dim}"${act}><title>${it.label}: ${fmt(it.value)} ₽</title></rect>`;
      if (opts.values && h > 14) g += `<text x="${x + bw * 0.35}" y="${y - 4}" text-anchor="middle" class="ax">${short(it.value)}</text>`;
      if (i % every === 0) g += `<text x="${x + bw * 0.35}" y="${H - 10}" text-anchor="middle" class="ax">${it.short || it.label}</text>`;
    });
    return `<svg viewBox="0 0 ${W} ${H}" class="bar-chart">${g}</svg>`;
  }
  // план/факт: горизонтальные пары полос
  function planFact(items, opts = {}) {
    if (!items.length) return empty(opts.empty);
    const max = Math.max(...items.map(i => Math.max(i.plan || 0, i.fact || 0)), 1);
    return `<div class="pfc">${items.map(it => { const over = it.plan && it.fact > it.plan;
      return `<div class="pfc-r ${opts.sel && opts.sel !== it.key ? 'dim' : ''}"${opts.act ? ` data-act="${opts.act}" data-id="${it.key}"` : ''}><div class="pfc-l"><span>${it.label}</span><b class="${over ? 'neg' : ''}">${short(it.fact)} <small>/ ${short(it.plan || 0)}</small></b></div>
      <div class="pfc-t"><i class="pl" style="width:${(it.plan || 0) / max * 100}%"></i><i class="fa ${over ? 'over' : ''}" style="width:${it.fact / max * 100}%;background:${it.color}"></i></div></div>`; }).join('')}</div>`;
  }

  // плавная кривая (Catmull-Rom → Безье) без выбросов за соседние точки
  function smooth(P) {
    const f = (v) => v.toFixed(1);
    if (P.length < 3) return P.map((p, i) => (i ? 'L' : 'M') + f(p[0]) + ' ' + f(p[1])).join(' ');
    let d = `M${f(P[0][0])} ${f(P[0][1])}`;
    for (let i = 0; i < P.length - 1; i++) {
      const p0 = P[i - 1] || P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || p2;
      const lo = Math.min(p1[1], p2[1]), hi = Math.max(p1[1], p2[1]), cl = (v) => Math.max(lo, Math.min(hi, v));
      d += ` C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(cl(p1[1] + (p2[1] - p0[1]) / 6))} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(cl(p2[1] - (p3[1] - p1[1]) / 6))} ${f(p2[0])} ${f(p2[1])}`;
    }
    return d;
  }
  let gid = 0;
  // динамика по месяцам: rows [{k:'2027-03', plan, fact}], две серии с градиентом и подсказкой при наведении
  function trend(rows, opts = {}) {
    if (!rows || !rows.length) return empty(opts.empty);
    const S = opts.series || [{ key: 'plan', name: 'План', color: '#3b82f6' }, { key: 'fact', name: 'Факт', color: '#22c55e' }];
    const W = 640, H = 240, L = 56, R = 16, T = 18, B = 30, id = 'tg' + (++gid);
    const max = Math.max(...rows.flatMap(r => S.map(s => r[s.key] || 0)), 1) * 1.1, n = rows.length;
    const X = (i) => n === 1 ? (L + W - R) / 2 : L + i * (W - L - R) / (n - 1), Y = (v) => T + (1 - v / max) * (H - T - B);
    const mon = (k, i) => { const d = new Date(k + '-15T12:00'); const m = d.toLocaleDateString('ru-RU', { month: 'short' }).replace('.', ''); return (i === 0 || d.getMonth() === 0) ? m + ' ’' + String(d.getFullYear()).slice(2) : m; };
    let g = `<defs>${S.map((s, i) => `<linearGradient id="${id}-${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.color}" stop-opacity=".42"/><stop offset="1" stop-color="${s.color}" stop-opacity="0"/></linearGradient>`).join('')}</defs>`;
    for (let i = 0; i <= 4; i++) { const v = max * i / 4, y = Y(v); g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" class="gl"/><text x="${L - 8}" y="${y + 4}" text-anchor="end" class="ax">${short(v)}</text>`; }
    const every = Math.ceil(n / 8);
    rows.forEach((r, i) => { if (i % every === 0 || i === n - 1) g += `<text x="${X(i)}" y="${H - 8}" text-anchor="middle" class="ax">${mon(r.k, i)}</text>`; });
    S.forEach((s, si) => {
      const P = rows.map((r, i) => [X(i), Y(r[s.key] || 0)]); if (n === 1) P.unshift([L, Y(0)]);
      const d = smooth(P);
      g += `<path d="${d} L${P[P.length - 1][0]} ${Y(0)} L${P[0][0]} ${Y(0)} Z" fill="url(#${id}-${si})" class="t-area"/>`;
      g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="3" stroke-linecap="round" class="draw t-line" ${s.dash ? 'stroke-dasharray="7 6"' : ''}/>`;
    });
    const cw = n > 1 ? (W - L - R) / (n - 1) : W - L - R;
    rows.forEach((r, i) => {
      const x = X(i), tx = Math.min(W - R - 150, Math.max(L, x - 75)), lines = S.map(s => `${s.name}: ${fmt(Math.round(r[s.key] || 0))} ₽`);
      const extra = opts.tip ? opts.tip(r) : '';
      g += `<g class="tcol" tabindex="0"><rect x="${x - cw / 2}" y="${T}" width="${cw}" height="${H - T - B}" class="hit"/><line x1="${x}" x2="${x}" y1="${T}" y2="${H - B}" class="vl"/>${S.map(s => `<circle cx="${x}" cy="${Y(r[s.key] || 0)}" r="5" fill="${s.color}" class="tdot"/>`).join('')}
        <g class="tip"><rect x="${tx}" y="${T + 2}" width="150" height="${22 + lines.length * 17 + (extra ? 17 : 0)}" rx="10"/><text x="${tx + 12}" y="${T + 20}" class="tt-h">${new Date(r.k + '-15T12:00').toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })}</text>${lines.map((l, j) => `<text x="${tx + 12}" y="${T + 38 + j * 17}" class="tt" fill="${S[j].color}">● <tspan>${l}</tspan></text>`).join('')}${extra ? `<text x="${tx + 12}" y="${T + 38 + lines.length * 17}" class="tt">${extra}</text>` : ''}</g></g>`;
    });
    const leg = `<div class="chart-leg">${S.map(s => `<span><i style="background:${s.color}"></i>${s.name}</span>`).join('')}</div>`;
    return `<svg viewBox="0 0 ${W} ${H}" class="line-chart trend">${g}</svg>${leg}`;
  }
  return { donut, line, bars, planFact, trend, smooth, fmt, short };
})();
