// One scene definition -> one runtime: its own THREE scenes, cameras, beat state and ctx API.
import * as THREE from 'three';
import { COMMON } from './glsl.js';
import { makeText } from './text.js';
import * as shapes from './shapes.js';
import { clamp, mix, seg, ease, rng } from './util.js';

export const POST_DEFAULTS = {
  exposure: 1, bloom: 0.35, threshold: 0.9, radius: 0.85, tone: 'auto',
  contrast: 1, saturation: 1, vignette: 0.25, grain: 0.035, ca: 0, lift: [0, 0, 0], gain: [1, 1, 1],
};

function luminance(hex) {
  const c = new THREE.Color(hex); // linear
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

export class SceneRT {
  constructor(def, index, env) {
    this.def = def; this.index = index; this.env = env;
    this.id = def.id; this.title = def.title || def.id;
    const beats = def.beats && def.beats.length ? def.beats : [{ dur: 1 }];
    this.beats = beats.map(b => ({ dur: 1, hold: 2.5, ...b }));
    this.n = this.beats.length;
    this.bgScene = new THREE.Scene();
    this.world = new THREE.Scene();
    this.hud = new THREE.Scene();
    this.orthoW = new THREE.OrthographicCamera(-960, 960, 540, -540, -10000, 10000);
    this.hudCam = new THREE.OrthographicCamera(-960, 960, 540, -540, -10000, 10000);
    this.camera = this.orthoW;
    this.persp = null; this.fov = 35;
    this.msaa = def.msaa === true; // 4x MSAA for the world layer; switched on by use3d() unless def.msaa === false
    const bgHex = def.bg || '#0b0c10';
    this.bg = new THREE.Color(bgHex);
    const post = { ...POST_DEFAULTS, ...(env.cfg.post || {}), ...(def.post || {}) };
    if (post.tone === 'auto') post.tone = luminance(bgHex) > 0.35 ? 'none' : 'agx';
    this.postBase = post;
    this.post = { ...post, lift: [...post.lift], gain: [...post.gain] };
    this.timeUniforms = [];
    this.onFit = [];
    this.order = 0;
    this.p = new Float32Array(this.n);
    this.target = new Float32Array(this.n);
    this.t = 0; this.wait = 0; this.curBeat = 0;
    this.s = this.makeState();
    this.inst = {};
  }

  makeState() {
    const rt = this;
    return {
      t: 0, dt: 0, beat: 0, n: rt.n, p: rt.p, enter: 1, exit: 0,
      view: rt.env.view, post: rt.post,
      // Eased progress of beat i, remapped so it runs from a to b of that beat.
      k(i, a = 0, b = 1, e = ease.inOutCubic) { return e(seg(rt.p[i] ?? 0, a, b)); },
      at(i) { return (rt.p[i] ?? 0) * (rt.beats[i]?.dur ?? 0); },
      on(i) { return (rt.p[i] ?? 0) > 0; },
    };
  }

  makeCtx() {
    const rt = this, env = this.env;
    const loadTexture = async name => {
      const url = ctx.asset(name);
      const tex = await new THREE.TextureLoader().loadAsync(url);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      return tex;
    };
    const ctx = {
      id: rt.id, lang: env.cfg.lang || 'en', THREE,
      world: rt.world, hud: rt.hud, bgScene: rt.bgScene,
      get camera() { return rt.camera; },
      view: env.view, post: rt.post, glsl: COMMON,
      get dist() { return (env.view.h / 2) / Math.tan((rt.fov * Math.PI) / 360); },
      rand: rng, ease, clamp, mix, seg,
      color: hex => new THREE.Color(hex),
      use3d({ fov = 35, near = 10, far = 40000 } = {}) {
        rt.fov = fov;
        const cam = new THREE.PerspectiveCamera(fov, env.view.aspect, near, far);
        cam.position.set(0, 0, ctx.dist);
        rt.persp = cam; rt.camera = cam;
        if (rt.def.msaa !== false) rt.msaa = true;
        return cam;
      },
      text: (str, o) => makeText(rt, str, o),
      background: (frag, u, o) => shapes.background(rt, frag, u, o),
      quad: (frag, u, o) => shapes.quad(rt, frag, u, o),
      rect: o => shapes.rect(rt, o),
      circle: o => shapes.circle(rt, o),
      line: (pts, o) => shapes.line(rt, pts, o),
      material: o => shapes.material(rt, o),
      texture: loadTexture,
      image: async (name, o) => shapes.image(rt, await loadTexture(name), o),
      asset: name => (window.__ASSETS && window.__ASSETS[name]) || `assets/${name}`,
      sfx: (name, o) => env.audio && env.audio.sfx(name, o),
    };
    return ctx;
  }

  fitCamera() {
    const v = this.env.view;
    for (const c of [this.orthoW, this.hudCam]) {
      c.left = -v.w / 2; c.right = v.w / 2; c.top = v.h / 2; c.bottom = -v.h / 2;
      c.updateProjectionMatrix();
    }
    if (this.persp) { this.persp.aspect = v.aspect; this.persp.updateProjectionMatrix(); }
    for (const f of this.onFit) f();
  }

  async init() {
    this.ctx = this.makeCtx();
    const inst = await (this.def.create ? this.def.create(this.ctx) : null);
    this.inst = inst || {};
    this.fitCamera();
  }

  update(dt) {
    const base = this.postBase, post = this.post;
    Object.assign(post, base);
    post.lift = [...base.lift]; post.gain = [...base.gain];
    const s = this.s;
    s.t = this.t; s.dt = dt; s.beat = this.curBeat;
    for (const u of this.timeUniforms) u.value = this.t;
    if (this.inst.update) this.inst.update(s);
  }

  // Seconds of animation up to and including beat b (used for captures).
  timeTo(b) { let t = 0; for (let i = 0; i <= b; i++) t += (this.beats[i].delay || 0) + this.beats[i].dur; return t; }
}
