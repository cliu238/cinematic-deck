// Deck controller: navigation, beat timing, transitions, render loop, captures and thumbnails.
import { createGfx } from './gfx.js';
import { SceneRT } from './scene.js';
import { TRANSITIONS } from './transitions.js';
import { clamp } from './util.js';

export async function createDeck({ canvas, defs, cfg, headless, audio, transitions: extra = {}, onProgress }) {
  const gfx = createGfx(canvas, { headless });
  const view = { w: 1920, h: 1080, aspect: 16 / 9 };
  const env = { gfx, cfg, audio, view, textScale: 1 };
  const scenes = [];

  function fit() {
    const W = headless ? window.innerWidth : canvas.clientWidth || window.innerWidth;
    const H = headless ? window.innerHeight : canvas.clientHeight || window.innerHeight;
    const a = W / H;
    if (a >= 16 / 9) { view.h = 1080; view.w = 1080 * a; } else { view.w = 1920; view.h = 1920 / a; }
    view.aspect = a;
    let dpr = headless ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    dpr = Math.min(dpr, (cfg.maxWidth || 2880) / W); // cap the drawing buffer on very large screens
    gfx.resize(W, H, dpr);
    env.textScale = clamp(gfx.h / view.h, 1, 2.5);
    for (const rt of scenes) rt.fitCamera();
  }
  fit();

  for (let i = 0; i < defs.length; i++) {
    const rt = new SceneRT(defs[i], i, env);
    await rt.init();
    scenes.push(rt);
    onProgress && onProgress(((i + 1) / defs.length) * 0.5);
  }

  const allT = { ...TRANSITIONS, ...extra };
  const passCache = {};
  function transitionFor(spec) {
    const name = typeof spec === 'string' ? spec : spec?.type || 'fade';
    const def = allT[name] || allT.fade;
    if (!allT[name]) console.warn(`[deck] unknown transition "${name}", using fade`);
    if (!passCache[name]) passCache[name] = gfx.pass(def.frag, { tA: null, tB: null, p: 0, uAspect: 1, ...(def.uniforms || {}) });
    return { pass: passCache[name], dur: (typeof spec === 'object' && spec.dur) || def.dur || 0.8 };
  }

  let cur = 0, beat = 0, trans = null, black = 0, blackOn = false, auto = false, autoT = 0, clock = 0, keepWarm = 0;
  const listeners = new Set();
  const thumbs = [];

  function applyBeat(rt, b, mode) {
    for (let i = 0; i < rt.n; i++) {
      if (i < b) { rt.p[i] = 1; rt.target[i] = 1; }
      else if (i === b) { rt.target[i] = 1; if (mode === 'snap') rt.p[i] = 1; else if (mode === 'restart') rt.p[i] = 0; }
      else { rt.target[i] = 0; if (mode !== 'back' || i > b + 1) rt.p[i] = 0; }
    }
    rt.curBeat = b;
  }
  function fireSfx(rt, b) {
    const spec = rt.beats[b].sfx;
    if (!spec || !audio) return;
    const list = Array.isArray(spec) ? spec : [spec];
    const delay = rt.wait > 0 ? rt.wait : 0;
    for (const it of list) {
      const o = typeof it === 'string' ? { name: it } : it;
      audio.sfx(o.name, { ...o, at: (o.at || 0) + delay });
    }
  }
  function info() {
    const rt = scenes[cur];
    return {
      scene: rt.id, title: rt.title, beat, n: rt.n, index: cur, total: scenes.length,
      notes: rt.beats[beat].notes || '', auto, muted: audio ? audio.muted : true,
      scenes: scenes.map(r => ({ id: r.id, title: r.title, n: r.n })),
    };
  }
  function emit() {
    const i = info();
    for (const f of listeners) f(i);
    if (!headless) {
      try { history.replaceState(null, '', `#${i.scene}${i.beat ? `-${i.beat + 1}` : ''}`); } catch { /* sandboxed */ }
    }
  }

  function enterScene(i, b, dir, instant = false) {
    const to = scenes[i];
    const spec = dir > 0 ? to.def.transition || 'fade' : { type: 'fade', dur: 0.45 };
    const tr = transitionFor(spec);
    to.t = 0;
    if (dir > 0) {
      applyBeat(to, b, 'restart');
      to.wait = to.beats[b].delay ?? (instant ? 0 : tr.dur * 0.4);
      fireSfx(to, b);
    } else { applyBeat(to, b, 'snap'); to.wait = 0; }
    if (audio) audio.bed(to.def.ambient || null);
    trans = instant ? null : { from: cur, p: 0, ...tr };
    cur = i; beat = b; autoT = 0;
  }
  function finishTransition() { trans = null; }

  const deck = {
    scenes, gfx, view, thumbs,
    info, on(f) { listeners.add(f); return () => listeners.delete(f); },
    next() {
      if (trans) finishTransition();
      const rt = scenes[cur];
      if (beat < rt.n - 1) {
        beat++; applyBeat(rt, beat, 'forward'); rt.wait = rt.beats[beat].delay || 0; fireSfx(rt, beat); autoT = 0;
      } else if (cur < scenes.length - 1) enterScene(cur + 1, 0, 1);
      else return;
      emit();
    },
    prev() {
      if (trans) finishTransition();
      const rt = scenes[cur];
      if (beat > 0) { beat--; applyBeat(rt, beat, 'back'); rt.wait = 0; autoT = 0; }
      else if (cur > 0) enterScene(cur - 1, scenes[cur - 1].n - 1, -1);
      else return;
      emit();
    },
    jump(id, b = 0, { instant = false } = {}) {
      const i = typeof id === 'number' ? id : scenes.findIndex(r => r.id === id);
      if (i < 0) return;
      const rt = scenes[i];
      b = clamp(b | 0, 0, rt.n - 1);
      if (i === cur && !instant) { beat = b; applyBeat(rt, b, 'snap'); emit(); return; }
      enterScene(i, b, 1, instant);
      if (b > 0) applyBeat(scenes[i], b, 'snap');
      emit();
    },
    start(id, b = 0) { deck.jump(id, b, { instant: true }); },
    setAuto(v) { auto = v; autoT = 0; emit(); return auto; },
    toggleBlack() { blackOn = !blackOn; return blackOn; },
    resize() { fit(); },

    tick(dt) {
      clock += dt;
      const step = rt => {
        rt.t += dt;
        if (rt.wait > 0) { rt.wait -= dt; }
        for (let i = 0; i < rt.n; i++) {
          const tg = rt.target[i];
          if (rt.p[i] < tg) { if (i === rt.curBeat && rt.wait > 0) continue; rt.p[i] = Math.min(tg, rt.p[i] + dt / Math.max(0.001, rt.beats[i].dur)); }
          else if (rt.p[i] > tg) rt.p[i] = Math.max(tg, rt.p[i] - dt / 0.45);
        }
      };
      step(scenes[cur]);
      if (trans) { step(scenes[trans.from]); trans.p += dt / trans.dur; if (trans.p >= 1) trans = null; }
      black = clamp(black + (blackOn ? dt : -dt) / 0.35);
      if (auto && !trans) {
        const rt = scenes[cur];
        if (rt.p[beat] >= 1) { autoT += dt; if (autoT > rt.beats[beat].hold) { autoT = 0; deck.next(); } }
      }
    },

    render(dt = 0) {
      const T = gfx.T, B = scenes[cur];
      let out, grain;
      if (black >= 1) { gfx.present(T.ldrA.texture, 0, 1, clock); return; } // blacked out: skip the scene
      if (trans) {
        const A = scenes[trans.from];
        A.s.exit = trans.p; A.s.enter = 1; B.s.enter = trans.p; B.s.exit = 0;
        A.update(dt); gfx.renderPipeline(A, T.ldrA);
        B.update(dt); gfx.renderPipeline(B, T.ldrB);
        const ps = trans.pass;
        ps.u.tA.value = T.ldrA.texture; ps.u.tB.value = T.ldrB.texture; ps.u.p.value = trans.p; ps.u.uAspect.value = gfx.w / gfx.h;
        ps.u.uTime.value = clock;
        ps.render(T.ldrM);
        out = T.ldrM; grain = A.post.grain + (B.post.grain - A.post.grain) * trans.p;
      } else {
        // A 3D neighbour's MSAA buffer goes cold while 2D scenes play; its first frame then stalls for about
        // 100 ms (measured). Rendering it off-screen every 20 frames keeps it ready. Before B: it overwrites T.hdr.
        if (!B.msaa && ++keepWarm % 20 === 0) {
          const nb = [scenes[cur + 1], scenes[cur - 1]].find(rt => rt && rt.msaa && rt.world.children.length);
          if (nb) gfx.renderScene(nb);
        }
        B.s.enter = 1; B.s.exit = 0;
        B.update(dt); gfx.renderPipeline(B, T.ldrA);
        out = T.ldrA; grain = B.post.grain;
      }
      gfx.present(out.texture, grain, black, clock);
    },

    // maxFps (deck.config.json, default 60, 0 = display rate) halves GPU work and power on 120 Hz screens.
    loop() {
      const fps = cfg.maxFps ?? 60, minGap = fps > 0 ? 1000 / fps - 3 : 0;
      let last = performance.now();
      const frame = now => {
        requestAnimationFrame(frame);
        if (now - last < minGap) return;
        const dt = Math.min(0.1, (now - last) / 1000); last = now;
        deck.tick(dt); deck.render(dt);
      };
      requestAnimationFrame(frame);
    },

    // Render every scene once at its finished state: compiles shaders, fills thumbs[].
    async warmAll(progress) {
      for (let i = 0; i < scenes.length; i++) {
        const rt = scenes[i];
        const saved = { p: rt.p.slice(), target: rt.target.slice(), t: rt.t, b: rt.curBeat, wait: rt.wait };
        applyBeat(rt, rt.n - 1, 'snap'); rt.t = rt.timeTo(rt.n - 1) + 1.5; rt.s.enter = 1; rt.s.exit = 0;
        rt.update(0); gfx.renderPipeline(rt, gfx.T.ldrA);
        if (!headless) thumbs[i] = gfx.thumb(gfx.T.ldrA);
        rt.p.set(saved.p); rt.target.set(saved.target); rt.t = saved.t; rt.curBeat = saved.b; rt.wait = saved.wait;
        progress && progress(0.5 + ((i + 1) / scenes.length) * 0.5);
        await new Promise(r => setTimeout(r, 0));
      }
      // Render one real frame of every transition used (and the quick fade used when going back) before the
      // talk starts. First use of a shader, a render target or the screen pass otherwise stalls that frame
      // by 40 to 170 ms (measured), which shows as a hitch at the first transition.
      const specs = new Set(['fade', ...scenes.map(rt => rt.def.transition).filter(Boolean)]);
      const keep = { cur, trans };
      for (const spec of specs) { trans = { from: 0, ...transitionFor(spec), p: 0.5 }; deck.render(0); }
      cur = keep.cur; trans = keep.trans;
    },

    // Deterministic frame for screenshots: scene `id` with beats 0..b finished, scene clock at t.
    capture(id, b, t) {
      const i = scenes.findIndex(r => r.id === id);
      if (i < 0) throw new Error(`no scene "${id}"`);
      const rt = scenes[i];
      b = b == null ? rt.n - 1 : clamp(b, 0, rt.n - 1);
      cur = i; beat = b; trans = null; black = 0;
      applyBeat(rt, b, 'snap'); rt.wait = 0;
      rt.t = t ?? rt.timeTo(b) + 1.5;
      clock = rt.t;
      rt.s.enter = 1; rt.s.exit = 0;
      rt.update(0); gfx.renderPipeline(rt, gfx.T.ldrA);
      gfx.present(gfx.T.ldrA.texture, rt.post.grain, 0, clock);
      return { id, beat: b, t: rt.t };
    },
    // Frame of the transition into scene `toId` at progress p (outgoing = previous scene, finished).
    captureTransition(toId, p = 0.5) {
      const i = scenes.findIndex(r => r.id === toId);
      if (i <= 0) throw new Error(`no scene before "${toId}"`);
      const A = scenes[i - 1], B = scenes[i];
      applyBeat(A, A.n - 1, 'snap'); A.t = A.timeTo(A.n - 1) + 1.5;
      applyBeat(B, 0, 'restart'); B.t = 0;
      const tr = transitionFor(B.def.transition || 'fade');
      cur = i; beat = 0; trans = { from: i - 1, ...tr, p };
      deck.render(0);
      trans = null;
      return { id: toId, p };
    },
  };
  return deck;
}
