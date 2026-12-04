// Text: laid out with Canvas 2D (CJK-aware wrapping, [[accent]] markup), one mesh per line so
// reveals can move lines independently. Positions are design units (1920x1080 frame, origin centre, y up).
import * as THREE from 'three';
import { clamp, ease } from './util.js';

const CJK_SANS = '"PingFang SC","Hiragino Sans GB","Noto Sans SC","Noto Sans CJK SC","Source Han Sans SC","Microsoft YaHei"';
const CJK_SERIF = '"Songti SC","STSong","Noto Serif SC","Source Han Serif SC","SimSun"';
const BASE = {
  display: `-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,${CJK_SANS},system-ui,sans-serif`,
  body: `-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,${CJK_SANS},system-ui,sans-serif`,
  serif: `"Iowan Old Style","New York",Georgia,"Times New Roman",${CJK_SERIF},serif`,
  mono: `ui-monospace,"SF Mono",Menlo,Consolas,"Liberation Mono",${CJK_SANS},monospace`,
};
export function fontStack(role, roles = {}) {
  const fam = roles[role];
  const base = BASE[role] || BASE.body;
  if (fam && fam !== 'system') return `"${fam}",${base}`;
  if (!BASE[role]) return `"${role}",${base}`; // a literal family name
  return base;
}

const OPEN = '([{‘“《〈「『【〔（［｛';
const CLOSE = ')]}’”》〉」』】〕）］｝，。、；：！？,.;:!?…%‰°';
function isCJK(ch) {
  const c = ch.codePointAt(0);
  return (c >= 0x2e80 && c <= 0x9fff) || (c >= 0xac00 && c <= 0xd7af) || (c >= 0xf900 && c <= 0xfaff) ||
    (c >= 0xff00 && c <= 0xffef) || (c >= 0x20000 && c <= 0x2ffff);
}

// -> units: [{parts:[{ch,acc}]}] or {br:true}
function tokenize(str) {
  const chars = [];
  let acc = false;
  for (let i = 0; i < str.length;) {
    if (str.startsWith('[[', i)) { acc = true; i += 2; continue; }
    if (str.startsWith(']]', i)) { acc = false; i += 2; continue; }
    const ch = String.fromCodePoint(str.codePointAt(i));
    chars.push({ ch, acc }); i += ch.length;
  }
  const units = [];
  let cur = null;
  const push = () => { if (cur && cur.parts.length) units.push(cur); cur = null; };
  for (const c of chars) {
    if (c.ch === '\n') { push(); units.push({ br: true }); continue; }
    if (isCJK(c.ch) && !CLOSE.includes(c.ch) && !OPEN.includes(c.ch)) { push(); units.push({ parts: [c] }); continue; }
    if (OPEN.includes(c.ch)) { push(); units.push({ parts: [c] }); continue; }
    if (c.ch === ' ') { (cur ||= { parts: [] }).parts.push(c); push(); continue; }
    (cur ||= { parts: [] }).parts.push(c);
  }
  push();
  // Kinsoku: closing punctuation never starts a line, opening punctuation never ends one.
  const out = [];
  for (const u of units) {
    const prev = out[out.length - 1];
    if (!u.br && prev && !prev.br && CLOSE.includes(u.parts[0].ch)) { prev.parts.push(...u.parts); continue; }
    out.push(u);
  }
  for (let i = out.length - 2; i >= 0; i--) {
    const u = out[i], nx = out[i + 1];
    if (u.br || nx.br) continue;
    if (u.parts.every(p => OPEN.includes(p.ch))) { nx.parts.unshift(...u.parts); out.splice(i, 1); }
  }
  return out;
}

const runsOf = parts => {
  const runs = [];
  for (const p of parts) {
    const last = runs[runs.length - 1];
    if (last && last.acc === p.acc) last.str += p.ch; else runs.push({ str: p.ch, acc: p.acc });
  }
  return runs;
};

function layout(g, str, maxW) {
  const units = tokenize(str);
  const W = s => g.measureText(s).width;
  const lines = [[]];
  let w = 0;
  for (const u of units) {
    if (u.br) { lines.push([]); w = 0; continue; }
    const s = u.parts.map(p => p.ch).join('');
    const full = W(s), bare = W(s.replace(/\s+$/, ''));
    if (maxW > 0 && w > 0 && w + bare > maxW) {
      lines.push([]); w = 0;
      if (!s.trim()) continue;
    }
    lines[lines.length - 1].push(...u.parts); w += full;
  }
  return lines.map(parts => {
    while (parts.length && parts[parts.length - 1].ch === ' ') parts.pop();
    const runs = runsOf(parts);
    let width = 0;
    for (const r of runs) { r.w = W(r.str); width += r.w; }
    return { runs, width };
  });
}

const TEXT_FRAG = /* glsl */ `
uniform sampler2D tA; uniform vec3 uTint; uniform float uAlpha, uGlow, uWipe, uSoft; uniform vec2 uRange;
varying vec2 vUv;
void main(){
  vec4 t = texture(tA, vUv);
  float m = 1.;
  if (uWipe < 1.) { float x = (vUv.x - uRange.x) / max(uRange.y - uRange.x, 1e-4); float e = uWipe * (1. + uSoft) - uSoft; m = 1. - smoothstep(e, e + uSoft, x); }
  gl_FragColor = vec4(t.rgb * uTint * uGlow, t.a * uAlpha * m);
}`;
const TEXT_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;

export function makeText(rt, str, o = {}) {
  const opt = {
    x: 0, y: 0, z: 0, size: 64, font: 'body', weight: 400, style: 'normal', color: '#ffffff', accent: null,
    align: 'left', valign: 'top', maxWidth: 0, leading: 1.25, tracking: 0,
    reveal: 'none', stagger: 0.18, glow: 1, alpha: 1, layer: 'hud', ...o,
  };
  const env = rt.env;
  const group = new THREE.Group();
  group.position.set(opt.x, opt.y, opt.z);
  rt[opt.layer === 'world' ? 'world' : 'hud'].add(group);
  const order = rt.order++;

  const text = {
    group, opt, lines: 0, width: 0, height: 0, _str: null, _meshes: [], _reveal: 1, _alpha: opt.alpha, _glow: opt.glow,
    get x() { return group.position.x; }, set x(v) { group.position.x = v; },
    get y() { return group.position.y; }, set y(v) { group.position.y = v; },
    get z() { return group.position.z; }, set z(v) { group.position.z = v; },
    get scale() { return group.scale.x; }, set scale(v) { group.scale.setScalar(v); },
    get rotation() { return group.rotation.z; }, set rotation(v) { group.rotation.z = v; },
    get visible() { return group.visible; }, set visible(v) { group.visible = v; },
    get alpha() { return this._alpha; }, set alpha(v) { this._alpha = v; this._apply(); },
    get reveal() { return this._reveal; }, set reveal(v) { this._reveal = clamp(v); this._apply(); },
    get glow() { return this._glow; }, set glow(v) { this._glow = v; for (const m of this._meshes) m.material.uniforms.uGlow.value = v; },
    set tint(hex) { for (const m of this._meshes) m.material.uniforms.uTint.value.set(hex); },
    set(s) { if (s !== this._str) this._build(String(s)); return this; },
    dispose() { this._clear(); group.removeFromParent(); },
    _clear() {
      for (const m of this._meshes) { m.geometry.dispose(); m.material.dispose(); group.remove(m); }
      if (this._tex) this._tex.dispose();
      this._meshes = [];
    },
    _build(s) {
      this._clear();
      this._str = s;
      const cv = document.createElement('canvas');
      const g = cv.getContext('2d');
      const font = `${opt.style} ${opt.weight} ${opt.size}px ${fontStack(opt.font, env.cfg.roles)}`;
      const setFont = () => { g.font = font; if ('letterSpacing' in g) g.letterSpacing = `${opt.tracking * opt.size}px`; };
      setFont();
      const lines = layout(g, s, opt.maxWidth);
      const lineH = opt.size * opt.leading, pad = Math.ceil(opt.size * 0.3), rowH = lineH + pad * 2;
      const maxLW = Math.max(1, ...lines.map(l => l.width));
      let S = env.textScale;
      S = Math.min(S, 4096 / (maxLW + pad * 2), 4096 / (rowH * lines.length));
      cv.width = Math.ceil((maxLW + pad * 2) * S);
      cv.height = Math.ceil(rowH * lines.length * S);
      g.scale(S, S); setFont();
      g.textBaseline = 'alphabetic';
      const base = pad + (lineH - opt.size) / 2 + opt.size * 0.86;
      const xs = [];
      lines.forEach((ln, i) => {
        let x = pad + (opt.align === 'center' ? (maxLW - ln.width) / 2 : opt.align === 'right' ? maxLW - ln.width : 0);
        xs.push(x);
        for (const r of ln.runs) {
          g.fillStyle = r.acc && opt.accent ? opt.accent : opt.color;
          g.fillText(r.str, x, i * rowH + base);
          x += r.w;
        }
      });
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      this._tex = tex;
      const L = lines.length, planeW = maxLW + pad * 2;
      const H = lineH * L;
      const ax = opt.align === 'center' ? -maxLW / 2 : opt.align === 'right' ? -maxLW : 0;
      const ay = opt.valign === 'middle' ? H / 2 : opt.valign === 'bottom' ? H : 0;
      lines.forEach((ln, i) => {
        const geo = new THREE.PlaneGeometry(planeW, rowH);
        const uv = geo.attributes.uv;
        const vTop = 1 - i / L, vBot = 1 - (i + 1) / L;
        for (let k = 0; k < uv.count; k++) uv.setY(k, uv.getY(k) > 0.5 ? vTop : vBot);
        const mat = new THREE.ShaderMaterial({
          vertexShader: TEXT_VERT, fragmentShader: TEXT_FRAG,
          uniforms: {
            tA: { value: tex }, uTint: { value: new THREE.Color(1, 1, 1) }, uAlpha: { value: 1 }, uGlow: { value: this._glow },
            uWipe: { value: 1 }, uSoft: { value: 0.12 },
            uRange: { value: new THREE.Vector2(xs[i] / planeW, (xs[i] + ln.width) / planeW) },
          },
          transparent: true, depthTest: opt.layer === 'world', depthWrite: false, side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.frustumCulled = false;
        mesh.renderOrder = order;
        mesh.userData.baseY = ay - (i * lineH + lineH / 2);
        mesh.position.set(ax + planeW / 2 - pad, mesh.userData.baseY, 0);
        group.add(mesh);
        this._meshes.push(mesh);
      });
      this.lines = L; this.width = maxLW; this.height = H;
      this._apply();
    },
    _apply() {
      const L = this._meshes.length, r = this._reveal, mode = opt.reveal, st = opt.stagger;
      this._meshes.forEach((m, i) => {
        const u = m.material.uniforms;
        let a = 1, dy = 0, wipe = 1;
        if (mode === 'rise') {
          const q = ease.outCubic(clamp(r * (1 + st * (L - 1)) - i * st));
          a = q; dy = -(1 - q) * opt.size * 0.5;
        } else if (mode === 'wipe') {
          const q = clamp(r * L - i);
          wipe = q; a = q > 0 ? 1 : 0;
        } else if (mode === 'fade') a = r;
        u.uAlpha.value = a * this._alpha;
        u.uWipe.value = wipe;
        m.position.y = m.userData.baseY + dy;
      });
    },
  };
  text._build(String(str));
  return text;
}
