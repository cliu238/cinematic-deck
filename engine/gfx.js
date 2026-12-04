// Renderer, render targets, full-screen passes and the post chain.
// Pipeline per scene: bg + world + hud -> HDR target (linear) -> bloom -> grade/tone -> LDR (sRGB).
// MSAA only for scenes that draw real 3D geometry (rt.msaa): the world layer goes through a 4x target that is
// resolved once; shapes, lines and text anti-alias analytically and never need it.
// Transitions mix two LDR frames; present() adds grain + dither and writes to the screen.
import * as THREE from 'three';
import { COMMON, TONE } from './glsl.js';

const FS_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;

export function toUniformValue(v) {
  if (v == null) return null;
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  if (typeof v === 'string') return new THREE.Color(v); // '#rrggbb' -> linear colour
  if (Array.isArray(v) && typeof v[0] === 'number') {
    if (v.length === 2) return new THREE.Vector2(...v);
    if (v.length === 3) return new THREE.Vector3(...v);
    if (v.length === 4) return new THREE.Vector4(...v);
  }
  return v;
}
export function wrapUniforms(src = {}) {
  const out = {};
  for (const [k, v] of Object.entries(src)) out[k] = { value: toUniformValue(v) };
  return out;
}

const DOWN = /* glsl */ `
uniform sampler2D tA; uniform vec2 uPx; uniform float uFirst, uThr;
vec3 s(vec2 uv){ return texture(tA, uv).rgb; }
void main(){
  vec2 d = uPx;
  vec3 c = s(vUv) * .5 + (s(vUv + vec2(-d.x, -d.y)) + s(vUv + vec2(d.x, -d.y)) + s(vUv + vec2(-d.x, d.y)) + s(vUv + vec2(d.x, d.y))) * .125;
  if (uFirst > .5) {
    float br = max(c.r, max(c.g, c.b)); float k = .5;
    float soft = clamp(br - uThr + k, 0., 2. * k); soft = soft * soft / (4. * k + 1e-4);
    c *= max(soft, br - uThr) / max(br, 1e-4); c = min(c, vec3(64.));
  }
  gl_FragColor = vec4(c, 1.);
}`;
const UP = /* glsl */ `
uniform sampler2D tA, tB; uniform vec2 uPx; uniform float uR;
void main(){
  vec2 d = uPx; vec3 c = vec3(0.);
  c += texture(tA, vUv + vec2(-d.x, -d.y)).rgb + texture(tA, vUv + vec2(d.x, -d.y)).rgb + texture(tA, vUv + vec2(-d.x, d.y)).rgb + texture(tA, vUv + vec2(d.x, d.y)).rgb;
  c += 2. * (texture(tA, vUv + vec2(0., -d.y)).rgb + texture(tA, vUv + vec2(0., d.y)).rgb + texture(tA, vUv + vec2(-d.x, 0.)).rgb + texture(tA, vUv + vec2(d.x, 0.)).rgb);
  c += 4. * texture(tA, vUv).rgb;
  gl_FragColor = vec4(texture(tB, vUv).rgb + c / 16. * uR, 1.);
}`;
const COMP = /* glsl */ `
uniform sampler2D tA, tB; uniform float uExp, uBloom, uTone, uCon, uSat, uVig, uCA; uniform vec3 uLift, uGain;
void main(){
  vec2 uv = vUv; vec3 c;
  if (uCA > 0.) { vec2 d = (uv - .5) * uCA; c = vec3(texture(tA, uv - d).r, texture(tA, uv).g, texture(tA, uv + d).b); }
  else c = texture(tA, uv).rgb;
  c += texture(tB, uv).rgb * uBloom;
  c *= uExp;
  c = uTone > 1.5 ? acesFit(c) : uTone > .5 ? agxTone(c) : clamp(c, 0., 1.);
  float l = dot(c, vec3(.2126, .7152, .0722)); c = max(mix(vec3(l), c, uSat), 0.);
  c = c * uGain + uLift * (1. - c);
  vec3 s = toSrgb(clamp(c, 0., 1.));
  s = clamp((s - .5) * uCon + .5, 0., 1.);
  vec2 q = (uv - .5) * vec2(uRes.x / uRes.y, 1.);
  s *= 1. - uVig * smoothstep(.45, 1.25, length(q) * 1.15);
  gl_FragColor = vec4(s, 1.);
}`;
const PRESENT = /* glsl */ `
uniform sampler2D tA; uniform float uGrain, uBlack;
void main(){
  vec3 c = texture(tA, vUv).rgb;
  float t = fract(uTime * 1.37) * 61.;
  float n = hash13(vec3(gl_FragCoord.xy, t)) + hash13(vec3(gl_FragCoord.xy, t + 7.)) - 1.;
  float l = dot(c, vec3(.299, .587, .114));
  c += n * uGrain * (.45 + .55 * (1. - l));
  c += n / 255.;
  gl_FragColor = vec4(c * (1. - uBlack), 1.);
}`;
const COPY = /* glsl */ `uniform sampler2D tA; void main(){ gl_FragColor = texture(tA, vUv); }`;

export function createGfx(canvas, { headless = false } = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: false, alpha: false, stencil: false,
    powerPreference: 'high-performance', preserveDrawingBuffer: headless,
  });
  renderer.autoClear = false;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // we encode ourselves in COMP
  renderer.toneMapping = THREE.NoToneMapping;

  const fsScene = new THREE.Scene();
  const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const fsGeo = new THREE.BufferGeometry();
  fsGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const fsMesh = new THREE.Mesh(fsGeo);
  fsMesh.frustumCulled = false;
  fsScene.add(fsMesh);

  const gfx = { renderer, w: 2, h: 2, dpr: 1, T: { down: [], up: [], msaa: null } };

  gfx.pass = (frag, uniforms = {}) => {
    const mat = new THREE.ShaderMaterial({
      
      vertexShader: FS_VERT,
      fragmentShader: `varying vec2 vUv;\nuniform vec2 uRes;\nuniform float uTime;\n${COMMON}\n${TONE}\n${frag}`,
      uniforms: { uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, ...wrapUniforms(uniforms) },
      depthTest: false, depthWrite: false,
    });
    return {
      mat, u: mat.uniforms,
      render(target) {
        mat.uniforms.uRes.value.set(target ? target.width : gfx.w, target ? target.height : gfx.h);
        fsMesh.material = mat;
        renderer.setRenderTarget(target || null);
        renderer.render(fsScene, fsCam);
      },
      dispose() { mat.dispose(); },
    };
  };

  const down = gfx.pass(DOWN, { tA: null, uPx: [1, 1], uFirst: 0, uThr: 1 });
  const up = gfx.pass(UP, { tA: null, tB: null, uPx: [1, 1], uR: 0.85 });
  const comp = gfx.pass(COMP, { tA: null, tB: null, uExp: 1, uBloom: 0, uTone: 1, uCon: 1, uSat: 1, uVig: 0, uCA: 0, uLift: [0, 0, 0], uGain: [1, 1, 1] });
  const present = gfx.pass(PRESENT, { tA: null, uGrain: 0, uBlack: 0 });
  const copy = gfx.pass(COPY, { tA: null });

  // Draws a texture as the first (opaque) object of a 3D scene, so background + world share one MSAA pass.
  const blitMat = new THREE.ShaderMaterial({
    vertexShader: FS_VERT, fragmentShader: `varying vec2 vUv;\n${COPY}`, uniforms: { tA: { value: null } }, depthTest: false, depthWrite: false,
  });
  const blitMesh = new THREE.Mesh(fsGeo, blitMat);
  blitMesh.frustumCulled = false; blitMesh.renderOrder = -1e9;

  const ldr = (w, h) => new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, depthBuffer: false });
  const half = (w, h) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });

  gfx.resize = (cssW, cssH, dpr) => {
    gfx.dpr = dpr;
    renderer.setPixelRatio(dpr);
    renderer.setSize(cssW, cssH, false);
    const W = Math.max(2, Math.round(cssW * dpr)), H = Math.max(2, Math.round(cssH * dpr));
    gfx.w = W; gfx.h = H;
    const T = gfx.T;
    const hadMsaa = !!T.msaa;
    [T.hdr, T.msaa, T.ldrA, T.ldrB, T.ldrM, ...T.down, ...T.up].forEach(t => t && t.dispose());
    T.hdr = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: true });
    T.msaa = hadMsaa ? msaaTarget(W, H) : null;
    T.ldrA = ldr(W, H); T.ldrB = ldr(W, H); T.ldrM = ldr(W, H);
    T.down = []; T.up = [];
    let w = W >> 1, h = H >> 1;
    for (let i = 0; i < 6 && w >= 4 && h >= 4; i++) { T.down.push(half(w, h)); T.up.push(half(w, h)); w >>= 1; h >>= 1; }
  };

  const msaaTarget = (w, h) => new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType, samples: 4, depthBuffer: true, resolveDepthBuffer: false,
  });

  // Render one scene runtime (see scene.js) into the HDR target.
  // three resolves a multisampled target after every render() call, so the 3D path draws the finished
  // background as the first object of the world pass: one MSAA resolve per frame instead of three.
  gfx.renderScene = rt => {
    const T = gfx.T;
    renderer.setRenderTarget(T.hdr);
    renderer.setClearColor(rt.bg, 1);
    renderer.clear(true, true, false);
    renderer.render(rt.bgScene, rt.hudCam);
    if (rt.world.children.length) {
      if (rt.msaa) {
        if (!T.msaa) T.msaa = msaaTarget(gfx.w, gfx.h);
        renderer.setRenderTarget(T.msaa);
        renderer.clear(true, true, false);
        blitMat.uniforms.tA.value = T.hdr.texture;
        rt.world.add(blitMesh);
        renderer.render(rt.world, rt.camera); // three resolves into T.msaa.texture here
        rt.world.remove(blitMesh);
        copy.u.tA.value = T.msaa.texture; copy.render(T.hdr);
      } else {
        renderer.clearDepth();
        renderer.render(rt.world, rt.camera);
      }
    }
    if (rt.hud.children.length) {
      renderer.setRenderTarget(T.hdr);
      renderer.clearDepth();
      renderer.render(rt.hud, rt.hudCam);
    }
  };



  const TONES = { none: 0, agx: 1, aces: 2 };
  gfx.post = (out, P) => {
    const T = gfx.T, n = T.down.length;
    const bloom = P.bloom > 0 && n > 0;
    if (bloom) {
      let src = T.hdr;
      for (let i = 0; i < n; i++) {
        down.u.tA.value = src.texture; down.u.uPx.value.set(1 / src.width, 1 / src.height);
        down.u.uFirst.value = i ? 0 : 1; down.u.uThr.value = P.threshold;
        down.render(T.down[i]); src = T.down[i];
      }
      let acc = T.down[n - 1];
      for (let i = n - 2; i >= 0; i--) {
        up.u.tA.value = acc.texture; up.u.tB.value = T.down[i].texture;
        up.u.uPx.value.set(1 / acc.width, 1 / acc.height); up.u.uR.value = P.radius;
        up.render(T.up[i]); acc = T.up[i];
      }
      comp.u.tB.value = acc.texture;
    } else comp.u.tB.value = T.hdr.texture;
    const u = comp.u;
    u.tA.value = T.hdr.texture;
    u.uBloom.value = bloom ? (P.bloom / n) * 1.6 : 0;
    u.uExp.value = P.exposure; u.uTone.value = TONES[P.tone] ?? 1;
    u.uCon.value = P.contrast; u.uSat.value = P.saturation; u.uVig.value = P.vignette; u.uCA.value = P.ca;
    u.uLift.value.set(...P.lift); u.uGain.value.set(...P.gain);
    comp.render(out);
  };

  gfx.renderPipeline = (rt, out) => { gfx.renderScene(rt); gfx.post(out, rt.post); };

  gfx.present = (tex, grain, black, time) => {
    present.u.tA.value = tex; present.u.uGrain.value = grain; present.u.uBlack.value = black; present.u.uTime.value = time;
    present.render(null);
  };

  // Downscale an LDR target into a JPEG data URL (overview thumbnails).
  let thumbRT = null;
  gfx.thumb = (src, w = 384, h = 216) => {
    if (!thumbRT || thumbRT.width !== w) { thumbRT?.dispose(); thumbRT = ldr(w, h); }
    copy.u.tA.value = src.texture; copy.render(thumbRT);
    const px = new Uint8Array(w * h * 4);
    renderer.readRenderTargetPixels(thumbRT, 0, 0, w, h, px);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d'); const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) img.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(img, 0, 0);
    return cv.toDataURL('image/jpeg', 0.82);
  };

  return gfx;
}
