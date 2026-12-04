// Procedural sound: every effect and ambient bed is synthesised with WebAudio, no audio files.
// Browsers block audio until a user gesture: the UI calls unlock() on the first key or click.
export const SFX_NAMES = ['whoosh', 'tick', 'thud', 'bell', 'pluck', 'riser', 'shimmer', 'glitch'];
export const BED_NAMES = ['drone', 'wind', 'room'];

export function createAudio({ enabled = true } = {}) {
  let ac = null, out = null, wet = null, muted = false, bedNodes = null, bedName = null, pendingBed;
  const buf = {};

  function noiseBuf(kind) {
    const n = ac.sampleRate * 3, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'white') d[i] = w * 0.5;
      else if (kind === 'pink') {
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
      } else { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    }
    return b;
  }
  function impulse(sec) {
    const n = Math.floor(ac.sampleRate * sec), b = ac.createBuffer(2, n, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2); }
    return b;
  }
  function init() {
    if (ac || !enabled) return ac;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ac = new AC({ latencyHint: 'interactive' }); } catch { return null; }
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3;
    out = ac.createGain(); out.gain.value = muted ? 0 : 0.9;
    out.connect(comp); comp.connect(ac.destination);
    const conv = ac.createConvolver(); conv.buffer = impulse(2.6);
    wet = ac.createGain(); wet.gain.value = 0.9; wet.connect(conv); conv.connect(out);
    buf.white = noiseBuf('white'); buf.pink = noiseBuf('pink'); buf.brown = noiseBuf('brown');
    if (pendingBed !== undefined) { const b = pendingBed; pendingBed = undefined; bed(b); }
    return ac;
  }

  const src = (kind, t, dur, loop = false) => {
    const s = ac.createBufferSource(); s.buffer = buf[kind]; s.loop = loop;
    s.start(t, Math.random() * 2); if (!loop) s.stop(t + dur + 0.05); return s;
  };
  const osc = (type, f, t, dur) => {
    const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
    o.start(t); if (dur) o.stop(t + dur + 0.05); return o;
  };
  const env = (t, atk, peak, rel, hold = 0) => {
    const g = ac.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + atk);
    g.gain.setValueAtTime(peak, t + atk + hold); g.gain.exponentialRampToValueAtTime(0.0001, t + atk + hold + rel);
    return g;
  };
  const filt = (type, f, q = 0.7) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  function route(node, { pan = 0, send = 0.2, gain = 1 } = {}) {
    const g = ac.createGain(); g.gain.value = gain;
    const p = ac.createStereoPanner(); p.pan.value = pan;
    node.connect(g); g.connect(p); p.connect(out);
    if (send > 0) { const s = ac.createGain(); s.gain.value = send; p.connect(s); s.connect(wet); }
    return p;
  }

  const SFX = {
    whoosh(t, o) {
      const d = o.dur ?? 0.9, n = src('pink', t, d), f = filt('bandpass', 250, 1.2);
      f.frequency.setValueAtTime(250, t); f.frequency.exponentialRampToValueAtTime(2600, t + d * 0.45); f.frequency.exponentialRampToValueAtTime(500, t + d);
      const g = env(t, d * 0.45, 0.9 * (o.gain ?? 1), d * 0.55); n.connect(f).connect(g);
      const p = route(g, { send: 0.25 }); p.pan.setValueAtTime(-0.6, t); p.pan.linearRampToValueAtTime(0.6, t + d);
    },
    tick(t, o) {
      const n = src('white', t, 0.03), g = env(t, 0.001, 0.35 * (o.gain ?? 1), 0.03);
      n.connect(filt('highpass', 3000)).connect(g); route(g, { send: 0.05, pan: o.pan ?? 0 });
      const s = osc('sine', o.freq ?? 2400, t, 0.05), g2 = env(t, 0.001, 0.12 * (o.gain ?? 1), 0.05); s.connect(g2); route(g2, { send: 0.05, pan: o.pan ?? 0 });
    },
    thud(t, o) {
      const s = osc('sine', o.freq ?? 110, t, 0.6); s.frequency.exponentialRampToValueAtTime(38, t + 0.35);
      const g = env(t, 0.004, 0.9 * (o.gain ?? 1), 0.5); s.connect(g); route(g, { send: 0.1 });
      const n = src('brown', t, 0.08), g2 = env(t, 0.002, 0.5 * (o.gain ?? 1), 0.08); n.connect(g2); route(g2, { send: 0.05 });
    },
    bell(t, o) {
      const f = o.freq ?? 660;
      for (const [m, a, d] of [[1, 0.5, 2.6], [2.76, 0.22, 1.7], [5.4, 0.1, 1.1], [8.93, 0.05, 0.7]]) {
        const s = osc('sine', f * m, t, d), g = env(t, 0.003, a * (o.gain ?? 1), d); s.connect(g); route(g, { send: 0.45, pan: o.pan ?? 0 });
      }
    },
    pluck(t, o) {
      const s = osc('triangle', o.freq ?? 440, t, 0.8), lp = filt('lowpass', 5000);
      lp.frequency.setValueAtTime(5000, t); lp.frequency.exponentialRampToValueAtTime(400, t + 0.4);
      const g = env(t, 0.003, 0.45 * (o.gain ?? 1), 0.7); s.connect(lp).connect(g); route(g, { send: 0.3, pan: o.pan ?? 0 });
    },
    riser(t, o) {
      const d = o.dur ?? 2, n = src('white', t, d), f = filt('bandpass', 200, 3);
      f.frequency.setValueAtTime(200, t); f.frequency.exponentialRampToValueAtTime(6000, t + d);
      const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5 * (o.gain ?? 1), t + d * 0.95); g.gain.linearRampToValueAtTime(0, t + d + 0.04);
      n.connect(f).connect(g); route(g, { send: 0.3 });
      const s = osc('sawtooth', 110, t, d); s.frequency.exponentialRampToValueAtTime(440, t + d);
      const g2 = ac.createGain(); g2.gain.setValueAtTime(0, t); g2.gain.linearRampToValueAtTime(0.06 * (o.gain ?? 1), t + d * 0.9); g2.gain.linearRampToValueAtTime(0, t + d + 0.04);
      s.connect(filt('lowpass', 1800)).connect(g2); route(g2, { send: 0.2 });
    },
    shimmer(t, o) {
      const d = o.dur ?? 2.2;
      [1, 1.5, 2, 2.5, 3, 4].forEach((m, i) => {
        const s = osc('sine', (o.freq ?? 1200) * m, t, d), g = ac.createGain();
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05 * (o.gain ?? 1), t + d * 0.3 + i * 0.05); g.gain.linearRampToValueAtTime(0, t + d);
        s.connect(g); route(g, { send: 0.7, pan: i / 5 - 0.5 });
      });
    },
    glitch(t, o) {
      const d = o.dur ?? 0.25, s = ac.createOscillator(); s.type = 'square';
      for (let k = 0; k < d / 0.03; k++) s.frequency.setValueAtTime(80 + Math.random() * 1800, t + k * 0.03);
      s.start(t); s.stop(t + d + 0.05);
      const g = env(t, 0.002, 0.12 * (o.gain ?? 1), d); s.connect(g); route(g, { send: 0.05 });
    },
  };

  const BEDS = {
    drone() {
      const g = ac.createGain(), lp = filt('lowpass', 420), nodes = [];
      lp.connect(g);
      [55, 55.35, 82.5, 110.2].forEach((f, i) => { const o = osc('sawtooth', f, ac.currentTime); const og = ac.createGain(); og.gain.value = i === 3 ? 0.25 : 0.5; o.connect(og).connect(lp); nodes.push(o); });
      const lfo = osc('sine', 0.05, ac.currentTime), lg = ac.createGain(); lg.gain.value = 180; lfo.connect(lg).connect(lp.frequency); nodes.push(lfo);
      return { g, nodes, level: 0.06 };
    },
    wind() {
      const g = ac.createGain(), nodes = [];
      const a = src('pink', ac.currentTime, 0, true), bp = filt('bandpass', 520, 0.8); a.connect(bp).connect(g); nodes.push(a);
      const lfo = osc('sine', 0.07, ac.currentTime), lg = ac.createGain(); lg.gain.value = 320; lfo.connect(lg).connect(bp.frequency); nodes.push(lfo);
      const b = src('white', ac.currentTime, 0, true), hp = filt('highpass', 2600), hg = ac.createGain(); hg.gain.value = 0.18; b.connect(hp).connect(hg).connect(g); nodes.push(b);
      return { g, nodes, level: 0.16 };
    },
    room() {
      const g = ac.createGain(), a = src('brown', ac.currentTime, 0, true); a.connect(filt('lowpass', 260)).connect(g);
      return { g, nodes: [a], level: 0.1 };
    },
  };

  function bed(name = null) {
    if (!ac) { pendingBed = name; return; }
    if (name === bedName) return;
    const t = ac.currentTime;
    if (bedNodes) {
      const old = bedNodes;
      old.g.gain.cancelScheduledValues(t); old.g.gain.setValueAtTime(old.g.gain.value, t); old.g.gain.linearRampToValueAtTime(0, t + 1.5);
      setTimeout(() => { old.nodes.forEach(n => { try { n.stop(); } catch { /* already stopped */ } }); old.g.disconnect(); }, 1800);
    }
    bedName = name; bedNodes = null;
    if (name && BEDS[name]) {
      const b = BEDS[name]();
      b.g.gain.setValueAtTime(0, t); b.g.gain.linearRampToValueAtTime(b.level, t + 2);
      route(b.g, { send: 0.35 }); bedNodes = b;
    } else if (name) console.warn(`[deck] unknown ambient bed "${name}". Known: ${BED_NAMES.join(', ')}`);
  }

  return {
    unlock() { const a = init(); if (a && a.state === 'suspended') a.resume(); },
    sfx(name, o = {}) {
      if (!ac || muted) return;
      const f = SFX[name];
      if (!f) { console.warn(`[deck] unknown sfx "${name}". Known: ${SFX_NAMES.join(', ')}`); return; }
      f(ac.currentTime + 0.01 + (o.at || 0), o);
    },
    bed,
    get muted() { return muted; },
    toggleMute() { muted = !muted; if (out) out.gain.setTargetAtTime(muted ? 0 : 0.9, ac.currentTime, 0.05); return muted; },
  };
}
