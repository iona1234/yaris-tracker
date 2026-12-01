/* Yaris Trip — звуки, синтез WebAudio (без файлов). Выключение уважается всегда. */
(function () {
  'use strict';
  const K = 'yaris-sound';
  let ctx = null, master = null, greeted = false;
  const muted = () => localStorage.getItem(K) === '0';
  function ac() {
    if (muted()) return null;
    try {
      if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; ctx = new C(); master = ctx.createGain(); master.gain.value = 0.32; master.connect(ctx.destination); }
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    } catch (e) { return null; }
  }
  // одна нота: частота, начало, длительность, тип, громкость, глиссандо
  function note(f, t0, dur, type, vol, f2) {
    const c = ac(); if (!c) return; const t = c.currentTime + t0;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.3, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  const YS = {
    get muted() { return muted(); },
    set muted(v) { localStorage.setItem(K, v ? '0' : '1'); if (v && ctx) { try { ctx.suspend(); } catch (e) { } } },
    toggle() { YS.muted = !muted(); if (!muted()) YS.ok(); return !muted(); },
    tap() { note(880, 0, 0.05, 'triangle', 0.12, 660); },
    soft() { note(520, 0, 0.06, 'sine', 0.1); },
    ok() { note(660, 0, 0.09, 'sine', 0.2); note(990, 0.07, 0.14, 'sine', 0.18); },
    err() { note(220, 0, 0.18, 'sawtooth', 0.08, 160); },
    // приветствие: мягкий мажорный арпеджио «дорога зовёт»
    hello() { if (greeted) return; greeted = true; [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => note(f, i * 0.11, 0.5, 'sine', 0.16)); note(261.6, 0, 0.9, 'triangle', 0.08); },
    // прибытие на этап: колокольчик
    chime() { [1318.5, 1568, 2093].forEach((f, i) => { note(f, i * 0.16, 1.1, 'sine', 0.14); note(f * 2.01, i * 0.16, 0.6, 'sine', 0.03); }); },
    // отметка «был здесь» / чек-ин
    pin() { note(740, 0, 0.08, 'triangle', 0.16); note(1110, 0.06, 0.18, 'sine', 0.14); },
    whoosh() { const c = ac(); if (!c) return; const len = 0.35, b = c.createBuffer(1, c.sampleRate * len, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2);
      const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); f.type = 'bandpass'; f.frequency.setValueAtTime(400, c.currentTime); f.frequency.exponentialRampToValueAtTime(2400, c.currentTime + len); g.gain.value = 0.18; s.buffer = b; s.connect(f); f.connect(g); g.connect(master); s.start(); }
  };
  window.YS = YS;
})();
