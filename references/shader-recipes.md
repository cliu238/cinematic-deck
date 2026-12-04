# Shader and motion recipes

Copy-and-adapt snippets for common effects. All fragment code follows the contract in scene-api.md section 7: linear colour out, `vUv`, `vP`, `uSize`, `uTime`, `uAlpha` and the GLSL chunk (`hash12 hash13 hash22 vnoise fbm sdBox sdRoundBox sdSegment aaFill toLin toSrgb PI`) are available.

## Contents

1. Backgrounds
2. SDF shapes and glow
3. Particles and instancing with closed-form motion
4. Morphs, counters, typing
5. Camera moves
6. Performance budget

## 1. Backgrounds

Light band / aurora (the template's title scene):

```glsl
uniform float uLight;
void main(){
  vec2 p = vP / uSize.y; float t = uTime * .05;
  float n = fbm(p * 2.2 + vec2(t, -t * .7)), n2 = fbm(p * 4.3 - vec2(t * 1.3, t));
  float band = exp(-pow((p.y + .06 - .22 * sin(p.x * 1.6 + t * 3.) - .14 * n) * 4.6, 2.));
  vec3 col = vec3(.010, .012, .020) + vec3(.10, .24, .60) * band * n2 * 1.8 * uLight + vec3(.65, .30, 1.) * pow(band, 4.) * n * 1.2 * uLight;
  gl_FragColor = vec4(col, 1.);
}
```

Starfield (stable, no flicker):

```glsl
void main(){
  vec3 col = vec3(.008, .009, .014);
  for (int l = 0; l < 3; l++) {
    float sc = 40. + float(l) * 35.;
    vec2 g = vP / uSize.y * sc + float(l) * 17.3, id = floor(g), f = fract(g) - .5;
    vec2 o = hash22(id) - .5; float h = hash12(id + 3.1);
    float d = length(f - o * .7);
    float tw = .6 + .4 * sin(uTime * (1. + h * 2.) + h * 40.);
    col += vec3(.8, .85, 1.) * smoothstep(.06, 0., d) * step(.86, h) * tw * (1.5 - float(l) * .4);
  }
  gl_FragColor = vec4(col, 1.);
}
```

Perspective grid floor (synthwave-style horizon, keep it subtle):

```glsl
void main(){
  vec2 p = vP / uSize.y; float hor = -.08;
  vec3 col = vec3(.01, .012, .02);
  if (p.y < hor) {
    float z = .35 / (hor - p.y); vec2 g = vec2(p.x * z * 4., z * 4. + uTime * .8);
    vec2 gd = abs(fract(g - .5) - .5) / max(fwidth(g), vec2(1e-4));   // distance to nearest line, in pixels
    float l = 1. - min(min(gd.x, gd.y), 1.);
    col += vec3(.15, .3, .8) * l * exp(-z * .25);
  }
  col += vec3(.2, .35, .9) * exp(-abs(p.y - hor) * 30.) * .4;
  gl_FragColor = vec4(col, 1.);
}
```

Paper (light scenes; the template's closing scene):

```glsl
uniform vec3 uPaper;
void main(){
  float fib = fbm(vP * vec2(.012, .05)) * .5 + fbm(vP * .08) * .5, spot = fbm(vP * .004 + 3.1);
  gl_FragColor = vec4(uPaper * (.955 + .05 * fib) * (.97 + .05 * spot), 1.);
}
```

## 2. SDF shapes and glow

Inside a `ctx.quad(frag, u, { w, h })`, `vP` is in design pixels from the quad centre, so SDFs are in pixels and `aaFill(d)` gives a one-pixel anti-aliased edge.

```glsl
uniform vec3 uColor; uniform float uProg;
void main(){
  float ring = abs(length(vP) - 120.) - 3.;                       // ring, 6 px thick
  float ang = atan(vP.y, vP.x) / (2. * PI) + .5;                   // 0..1 around
  float a = aaFill(ring) * step(ang, uProg);                       // arc that grows with uProg
  float pad = uSize.x * .5 - 130.;                                 // room left for glow inside the quad
  float win = 1. - clamp(max(ring, 0.) / pad, 0., 1.); win *= win; // fade glow to exactly 0 at the quad edge
  float g = .5 * exp(-max(ring, 0.) / 14.) * win * step(ang, uProg);
  gl_FragColor = vec4(uColor * 1.5, clamp(a + g, 0., 1.) * uAlpha);
}
```

Always window a glow to exactly zero before the quad boundary. A value of 0.02 linear becomes about 40/255 after sRGB encoding and shows up as a grey box.

## 3. Particles and instancing with closed-form motion

Position is a function of `(seed, t, progress)`, never accumulated:

```js
// create
const N = 3000, rand = ctx.rand(11);
const seeds = Array.from({ length: N }, () => [rand(), rand(), rand(), rand()]);
const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(3, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffd9a8' }), N);
ctx.world.add(mesh);
const m4 = new THREE.Matrix4(), v = new THREE.Vector3();
// update(s)
const gather = s.k(1);                                   // 0 = scattered, 1 = on the target shape
for (let i = 0; i < N; i++) {
  const [a, b, c, d] = seeds[i];
  const orbit = s.t * (0.2 + d * 0.3) + a * 6.283;
  const scatter = [Math.cos(orbit) * (300 + b * 600), (c - 0.5) * 700, Math.sin(orbit) * (300 + b * 600)];
  const target = targetPoint(i);                          // e.g. points sampled from a text mask or a logo
  v.set(...scatter).lerp(target, gather);
  m4.makeTranslation(v.x, v.y, v.z); mesh.setMatrixAt(i, m4);
}
mesh.instanceMatrix.needsUpdate = true;
```

Sampling a target shape from text: render the word to a 2D canvas, read its pixels once in `create`, keep the coordinates of opaque pixels (step 4 to 6 px), map them to design units. Seeded shuffle with `ctx.rand` so each particle has a fixed target.

Up to about 50k instances with CPU matrix updates stays smooth on a laptop. Beyond that, move the motion into a vertex shader via `ctx.material` and drive it with uniforms.

GPU-side motion for many instances:

```js
const mat = ctx.material({
  uniforms: { uGather: 0, uColor: '#ffd9a8' },
  vertex: `attribute vec4 aSeed; uniform float uGather; varying float vFade;
    void main(){
      float orbit = uTime * (.2 + aSeed.w * .3) + aSeed.x * 6.283;
      vec3 scatter = vec3(cos(orbit) * (300. + aSeed.y * 600.), (aSeed.z - .5) * 700., sin(orbit) * (300. + aSeed.y * 600.));
      vec3 target = vec3((aSeed.x - .5) * 800., (aSeed.y - .5) * 400., 0.);
      vec3 pos = mix(scatter, target, uGather) + position;
      vFade = .5 + .5 * aSeed.z;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.);
    }`,
  fragment: `uniform vec3 uColor; varying float vFade; void main(){ gl_FragColor = vec4(uColor * vFade, 1.); }`,
});
// geometry: an InstancedBufferGeometry or a mesh with an InstancedBufferAttribute 'aSeed' (itemSize 4)
```

## 4. Morphs, counters, typing

- Line morph: build both point sets with the same count, `line.setPoints(lerpPoints(a, b, s.k(2)))` each frame.
- Riding dot: `const [x, y] = line.pointAt(line.progress); dot.x = x; dot.y = y;`
- Counter: compute the label from progress; call `text.set(label)` only when it changes (each call re-rasterises).
- Typing: `text.set(full.slice(0, Math.floor(s.k(0, 0, 1, ease.linear) * full.length)))`. For more than about 40 characters prefer `reveal: 'wipe'`, which costs nothing per frame.
- Highlight one word later: two text objects in the same place, the second with only the accent word visible (others as spaces) and its `alpha` driven by a later beat.

## 5. Camera moves

```js
const a = s.k(1, 0, 1, ease.inOutCubic);
const orbit = s.t * 0.07;                                // slow idle drift
cam.position.set(Math.sin(orbit) * 160, 90 + 60 * a, ctx.dist * mix(1.25, 1.45, a));
cam.lookAt(0, 0, 0);
```

Dolly on beats (a change of `s.k`), drift with `s.t`. Never accumulate angles.

## 6. Performance budget

Target 60 fps at 2880×1620 (what Retina and 4K screens draw; the engine caps the drawing buffer at 2880 px wide, `maxWidth` in deck.config.json) on a laptop GPU. The engine caps the frame rate at 60 (`maxFps`). Measure with `scripts/bench.mjs` (qa-and-delivery.md section 7).

Frame cost on an M3 Pro at 2880×1620 (template): 2D scene with an fbm background, text and lines 2 to 4 ms; 3D scene with 8k instanced cubes and MSAA about 6 ms; a transition adds the second scene plus about 1 ms for the transition pass.

| Item | Budget |
|---|---|
| fbm calls per pixel in a full-screen background | ≤ 3 (each is 5 octaves) |
| full-screen shader layers per scene | ≤ 2 |
| instanced objects with CPU matrices | ≤ 50k |
| text objects re-rasterised per frame | ≤ 1 (counters only) |
| line `setPoints` per frame | ≤ 3 lines × 300 points |
| embedded images | ≤ 2 MB total; ≤ 2048 px wide; JPEG quality 80 |
| 3D scenes (`use3d`, 4x MSAA) | only where real polygons are on screen; `msaa: false` for soft points and sprites |
| materials created after `create` | 0 (each compiles on its first frame: 40 to 170 ms stall) |

The capture script prints the renderer (it uses the real GPU on macOS). For real-time feel, open the built file in Chrome (`build.mjs --open`) and click through once.

What the engine already does, so scenes need not: compiles every scene, transition and the screen pass on the loading screen; keeps the MSAA buffer of a neighbouring 3D scene warm (it otherwise stalls ~100 ms on first use after idle seconds); skips scene rendering while blacked out (`.` / B); rewrites line buffers in place when the point count is unchanged.
