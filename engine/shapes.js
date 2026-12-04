// Shader-drawn primitives: background, custom quad, rect, circle, line, image, plus ctx.material().
// Every primitive returns a Sprite: x, y, z, scale, rotation, alpha, visible, u (uniforms), mesh.
import * as THREE from 'three';
import { COMMON, COMMON_VERT } from './glsl.js';
import { wrapUniforms } from './gfx.js';

const SPRITE_VERT = /* glsl */ `
varying vec2 vUv; varying vec2 vP; uniform vec2 uSize;
void main(){ vUv = uv; vP = (uv - .5) * uSize; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const HEAD = `varying vec2 vUv;\nvarying vec2 vP;\nuniform vec2 uSize;\nuniform float uTime, uAlpha;\n${COMMON}\n`;

export class Sprite {
  constructor(mesh) { this.mesh = mesh; this.u = mesh.material.uniforms; }
  get x() { return this.mesh.position.x; } set x(v) { this.mesh.position.x = v; }
  get y() { return this.mesh.position.y; } set y(v) { this.mesh.position.y = v; }
  get z() { return this.mesh.position.z; } set z(v) { this.mesh.position.z = v; }
  get scale() { return this.mesh.scale.x; } set scale(v) { this.mesh.scale.setScalar(v); }
  get rotation() { return this.mesh.rotation.z; } set rotation(v) { this.mesh.rotation.z = v; }
  get visible() { return this.mesh.visible; } set visible(v) { this.mesh.visible = v; }
  get alpha() { return this.u.uAlpha.value; } set alpha(v) { this.u.uAlpha.value = v; }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.removeFromParent(); }
}

function spriteMat(rt, frag, uniforms, o, w, h) {
  const u = { uSize: { value: new THREE.Vector2(w, h) }, uTime: { value: 0 }, uAlpha: { value: o.alpha ?? 1 }, ...wrapUniforms(uniforms) };
  rt.timeUniforms.push(u.uTime);
  return new THREE.ShaderMaterial({
    vertexShader: SPRITE_VERT, fragmentShader: HEAD + frag, uniforms: u,
    transparent: true, depthTest: o.layer === 'world', depthWrite: false, side: THREE.DoubleSide,
    blending: o.blend === 'add' ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}
function place(rt, mesh, o) {
  mesh.frustumCulled = false;
  mesh.renderOrder = rt.order++;
  mesh.position.set(o.x || 0, o.y || 0, o.z || 0);
  if (o.rotation) mesh.rotation.z = o.rotation;
  rt[o.layer === 'world' ? 'world' : 'hud'].add(mesh);
  return new Sprite(mesh);
}

// Full-bleed shader behind everything. vUv spans the visible view; vP is design units from centre.
export function background(rt, frag, uniforms = {}, o = {}) {
  const v = rt.env.view;
  const mat = spriteMat(rt, frag, uniforms, { ...o, layer: 'hud' }, v.w, v.h);
  mat.transparent = !!o.blend; mat.depthTest = false;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = rt.order++;
  mesh.scale.set(v.w, v.h, 1);
  rt.bgScene.add(mesh);
  rt.onFit.push(() => { mesh.scale.set(v.w, v.h, 1); mat.uniforms.uSize.value.set(v.w, v.h); });
  return new Sprite(mesh);
}

export function quad(rt, frag, uniforms = {}, o = {}) {
  const w = o.w ?? 400, h = o.h ?? 400;
  return place(rt, new THREE.Mesh(new THREE.PlaneGeometry(w, h), spriteMat(rt, frag, uniforms, o, w, h)), o);
}

const SHAPE_FRAG = /* glsl */ `
uniform vec3 uFill, uStroke; uniform float uFillA, uStrokeA, uStrokeW, uRadius, uGlow, uGlowR, uKind, uPad; uniform vec2 uHalf;
void main(){
  float d = uKind > .5 ? length(vP) - uHalf.x : sdRoundBox(vP, uHalf, min(uRadius, min(uHalf.x, uHalf.y)));
  float fw = max(fwidth(d), 1e-4);
  float fill = clamp(.5 - d / fw, 0., 1.) * uFillA;
  float st = uStrokeW > 0. ? clamp(.5 - (abs(d) - uStrokeW * .5) / fw, 0., 1.) * uStrokeA : 0.;
  vec3 c = mix(uFill, uStroke, st); float a = max(fill, st);
  vec3 gc = uStrokeA > 0. ? uStroke : uFill;
  float win = 1. - clamp(max(d, 0.) / max(uPad, 1.), 0., 1.); win *= win;   // reaches exactly 0 at the quad edge
  float outside = clamp(d / fw + .5, 0., 1.);
  float g = uGlow > 0. ? uGlow * .6 * exp(-max(d, 0.) / max(uGlowR, 1.)) * win * outside * (1. - a) : 0.;
  float A = clamp(a + g, 0., 1.);
  gl_FragColor = vec4((c * a + gc * g * 1.4) / max(A, 1e-4), A * uAlpha);
}`;
function shape(rt, kind, o) {
  const hw = kind ? o.r ?? 40 : (o.w ?? 200) / 2, hh = kind ? hw : (o.h ?? 100) / 2;
  const glowR = o.glowR ?? Math.max(8, (o.strokeWidth ?? 0) * 4 + 12);
  const pad = 2 + (o.strokeWidth ?? 0) + (o.glow ? glowR * 4 : 0);
  const w = (hw + pad) * 2, h = (hh + pad) * 2;
  const u = {
    uFill: o.fill ?? '#ffffff', uStroke: o.stroke ?? '#ffffff', uFillA: o.fill === null || o.fill === undefined && o.stroke ? 0 : o.fillAlpha ?? 1,
    uStrokeA: o.stroke ? o.strokeAlpha ?? 1 : 0, uStrokeW: o.strokeWidth ?? (o.stroke ? 2 : 0), uRadius: o.radius ?? 0,
    uGlow: o.glow ?? 0, uGlowR: glowR, uKind: kind, uHalf: [hw, hh], uPad: pad - 1,
  };
  return place(rt, new THREE.Mesh(new THREE.PlaneGeometry(w, h), spriteMat(rt, SHAPE_FRAG, u, o, w, h)), o);
}
export const rect = (rt, o = {}) => shape(rt, 0, o);
export const circle = (rt, o = {}) => shape(rt, 1, o);

// Polyline drawn as an anti-aliased strip. .progress (0..1) draws it partially; .pointAt(f) follows it.
const LINE_VERT = /* glsl */ `
attribute float aDist; attribute float aSide; varying float vDist; varying float vSide;
void main(){ vDist = aDist; vSide = aSide; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const LINE_FRAG = /* glsl */ `
uniform vec3 uColor; uniform float uAlpha, uHalf, uLen, uProg, uDash, uGap, uGlow, uGlowR, uBoost, uPad;
varying float vDist; varying float vSide;
void main(){
  float end = uProg * uLen;
  if (vDist > end + 2.) discard;
  float d = abs(vSide) - uHalf; float fw = max(fwidth(vSide), 1e-4), fd = max(fwidth(vDist), 1e-4);
  float cap = clamp(vDist / fd + .5, 0., 1.) * clamp((end - vDist) / fd + .5, 0., 1.); // AA at both ends
  float a = clamp(.5 - d / fw, 0., 1.);
  if (uDash > 0.) { float m = mod(vDist, uDash + uGap); a *= clamp(min(m, uDash - m) / max(fwidth(vDist), 1e-4) + .5, 0., 1.); }
  a *= cap;
  float win = 1. - clamp(max(d, 0.) / max(uPad, 1.), 0., 1.); win *= win;
  float g = uGlow > 0. ? uGlow * .5 * exp(-max(d, 0.) / uGlowR) * win * cap : 0.;
  float A = clamp(a + g * (1. - a), 0., 1.);
  gl_FragColor = vec4(uColor * uBoost, A * uAlpha);
}`;
export function line(rt, pts, o = {}) {
  const width = o.width ?? 4, glowR = o.glowR ?? Math.max(4, width * 1.5);
  const pad = 1.5 + (o.glow ? glowR * 5 : 0);
  const geo = new THREE.BufferGeometry();
  const mat = new THREE.ShaderMaterial({
    vertexShader: LINE_VERT, fragmentShader: LINE_FRAG,
    uniforms: wrapUniforms({
      uColor: o.color ?? '#ffffff', uAlpha: o.alpha ?? 1, uHalf: width / 2, uLen: 1, uProg: o.progress ?? 1,
      uDash: o.dash ? o.dash[0] : 0, uGap: o.dash ? o.dash[1] : 0, uGlow: o.glow ?? 0, uGlowR: glowR, uBoost: o.boost ?? 1, uPad: pad,
    }),
    transparent: true, depthTest: o.layer === 'world', depthWrite: false, side: THREE.DoubleSide,
    blending: o.blend === 'add' ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  const sp = place(rt, mesh, o);
  let cum = [], P = [];
  sp.setPoints = points => {
    P = points; const n = points.length;
    // Same point count as before: rewrite the existing buffers in place (no new GPU buffers per frame).
    const same = geo.attributes.position && geo.attributes.position.count === n * 2;
    const pos = same ? geo.attributes.position.array : new Float32Array(n * 2 * 3);
    const dist = same ? geo.attributes.aDist.array : new Float32Array(n * 2);
    const side = same ? geo.attributes.aSide.array : new Float32Array(n * 2);
    cum = [0];
    for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    const hw = width / 2 + pad, CAP = 2; // the strip runs CAP units past both ends so the caps can be anti-aliased
    for (let i = 0; i < n; i++) {
      const a = points[Math.max(0, i - 1)], c = points[Math.min(n - 1, i + 1)];
      let b = points[i], ext = 0;
      if (n > 1 && (i === 0 || i === n - 1)) {
        const q = i === 0 ? points[1] : points[n - 2], tx = b[0] - q[0], ty = b[1] - q[1], tl = Math.hypot(tx, ty) || 1;
        b = [b[0] + tx / tl * CAP, b[1] + ty / tl * CAP]; ext = i === 0 ? -CAP : CAP;
      }
      let n1x = -(b[1] - a[1]), n1y = b[0] - a[0], n2x = -(c[1] - b[1]), n2y = c[0] - b[0];
      const l1 = Math.hypot(n1x, n1y) || 1, l2 = Math.hypot(n2x, n2y) || 1;
      n1x /= l1; n1y /= l1; n2x /= l2; n2y /= l2;
      if (i === 0) { n1x = n2x; n1y = n2y; } if (i === n - 1) { n2x = n1x; n2y = n1y; }
      let nx = n1x + n2x, ny = n1y + n2y; const ln = Math.hypot(nx, ny) || 1; nx /= ln; ny /= ln;
      const m = Math.min(4, 1 / Math.max(0.25, nx * n1x + ny * n1y));
      for (let s = 0; s < 2; s++) {
        const sg = s ? -1 : 1, k = (i * 2 + s);
        pos[k * 3] = b[0] + nx * hw * m * sg; pos[k * 3 + 1] = b[1] + ny * hw * m * sg; pos[k * 3 + 2] = 0;
        dist[k] = cum[i] + ext; side[k] = sg * hw * m;
      }
    }
    if (same) {
      for (const k of ['position', 'aDist', 'aSide']) geo.attributes[k].needsUpdate = true;
    } else {
      const idx = [];
      for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      geo.dispose(); // frees the old GPU buffers; three re-uploads on the next draw
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('aDist', new THREE.BufferAttribute(dist, 1).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1).setUsage(THREE.DynamicDrawUsage));
      geo.setIndex(idx);
    }
    mat.uniforms.uLen.value = cum[n - 1] || 1;
    sp.length = cum[n - 1] || 0;
    return sp;
  };
  sp.pointAt = f => {
    const target = Math.max(0, Math.min(1, f)) * (cum[cum.length - 1] || 0);
    let i = 1; while (i < cum.length - 1 && cum[i] < target) i++;
    const seg = cum[i] - cum[i - 1] || 1, t = (target - cum[i - 1]) / seg;
    return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t];
  };
  Object.defineProperty(sp, 'progress', { get: () => mat.uniforms.uProg.value, set: v => { mat.uniforms.uProg.value = v; } });
  sp.setPoints(pts);
  return sp;
}

export async function image(rt, tex, o = {}) {
  const ar = tex.image ? tex.image.width / tex.image.height : 1;
  const w = o.w ?? (o.h ? o.h * ar : 600), h = o.h ?? w / ar;
  const frag = `uniform sampler2D tA; void main(){ vec4 t = texture(tA, vUv); gl_FragColor = vec4(t.rgb, t.a * uAlpha); }`;
  return place(rt, new THREE.Mesh(new THREE.PlaneGeometry(w, h), spriteMat(rt, frag, { tA: tex }, o, w, h)), o);
}

// ShaderMaterial for your own meshes (e.g. InstancedMesh). The GLSL chunk is prepended to both stages
// (vertex gets the derivative-free part); uTime is driven.
export function material(rt, { vertex, fragment, uniforms = {}, ...rest } = {}) {
  const u = { uTime: { value: 0 }, ...wrapUniforms(uniforms) };
  rt.timeUniforms.push(u.uTime);
  return new THREE.ShaderMaterial({
    
    vertexShader: `uniform float uTime;\n${COMMON_VERT}\n${vertex || 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }'}`,
    fragmentShader: `uniform float uTime;\n${COMMON}\n${fragment}`,
    uniforms: u, ...rest,
  });
}
