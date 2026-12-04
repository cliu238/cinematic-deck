# Scene API reference

Read this before writing or editing any scene. Everything here matches `engine/*.js`; if they disagree, the code wins. Fix this file when you notice a mismatch.

## Contents

1. Coordinate system and render order
2. Scene definition
3. Beats
4. The state object `s`
5. The context object `ctx`
6. Text
7. Shapes and custom shaders
8. 3D scenes
9. Post settings
10. Transitions
11. Sound
12. deck.config.json
13. Runtime: URL options, keyboard, `window.__deck`
14. The determinism rule

## 1. Coordinate system and render order

- Units are **design pixels** of a 1920×1080 frame. Origin is the **centre** of the screen, **+y is up**.
- The 1920×1080 safe frame is always fully visible. On other aspect ratios the visible area grows: `ctx.view.w ≥ 1920`, `ctx.view.h ≥ 1080`. Full-bleed backgrounds should use `ctx.background`, which tracks the view.
- Keep text inside about ±880 × ±500 for margins.
- Each scene renders three layers in this order: `ctx.bgScene` (backgrounds, orthographic) → `ctx.world` (with `ctx.camera`, orthographic unless you call `use3d`) → `ctx.hud` (orthographic overlay). Depth is cleared between layers.
- Anti-aliasing: backgrounds, shapes, lines and text anti-alias in their shaders. Only the world layer of a scene that calls `use3d` is drawn with 4x MSAA (see `msaa` in section 2), because real 3D geometry has hard polygon edges.
- Inside a layer, creation order is draw order: what you create later draws on top.

## 2. Scene definition

A scene file default-exports one object:

```js
export default {
  id: 'curve',                 // required, /^[a-z][a-z0-9]*$/ (no hyphen: "-" is the beat separator in #curve-2)
  title: '真实的曲线',           // overview grid and notes window
  bg: '#0a0c11',               // clear colour; also picks tone mapping when post.tone is 'auto'
  transition: 'dissolve',      // transition INTO this scene going forward: name or { type, dur }. Default 'fade'
  ambient: 'wind',             // ambient bed while this scene is on: 'drone' | 'wind' | 'room' | null
  post: { bloom: 0.6 },        // overrides of deck-wide post settings (section 9)
  msaa: false,                 // optional. 4x MSAA for the world layer: on by default after use3d(), off otherwise.
                               // Set false for a 3D scene of soft points or sprites only; it saves the MSAA pass
  beats: [ { dur: 1.4, notes: '…', sfx: 'tick' }, … ],
  create(ctx) {                // may be async; called once at load
    // build objects here
    return { update(s) { /* set properties from s every frame */ } };
  },
};
```

Going backward always uses a 0.45 s fade, whatever `transition` says.

## 3. Beats

A beat is one press of → (or a click). Each beat animates its own progress `p[i]` from 0 to 1 over `dur` seconds.

| Field | Default | Meaning |
|---|---|---|
| `dur` | 1 | seconds for `p[i]` to go 0 → 1 |
| `delay` | 0 (first beat on entry: 40% of the transition) | seconds to wait before `p[i]` starts |
| `hold` | 2.5 | autoplay (A key) waits this long after the beat finishes |
| `notes` | '' | speaker notes for this step (N panel, P window) |
| `sfx` | none | `'name'`, `{ name, at, ...opts }`, or an array of those; fires when the beat starts going forward, `at` seconds later |

Navigation: pressing → while a beat is still animating completes it instantly and starts the next one. Going back animates the current beat back to 0 in 0.45 s. Entering a scene backward shows it fully built (every beat at 1).

## 4. The state object `s`

`update(s)` receives:

| Member | Meaning |
|---|---|
| `s.t` | seconds since this scene was entered; keeps running during holds. Use for ambient motion |
| `s.dt` | seconds since last frame (0 during captures). Do not integrate with it (section 14) |
| `s.beat` | current beat index |
| `s.n` | number of beats |
| `s.p` | `Float32Array` of linear beat progress, 0..1 |
| `s.k(i, a = 0, b = 1, e = ease.inOutCubic)` | eased progress of beat `i`, remapped so it runs from fraction `a` to `b` of that beat. The workhorse: `title.reveal = s.k(0, 0.2, 0.8)` |
| `s.at(i)` | seconds elapsed inside beat `i` |
| `s.on(i)` | `p[i] > 0` |
| `s.enter` | 0 → 1 while the transition into this scene runs; 1 when settled |
| `s.exit` | 0 → 1 while the transition out runs |
| `s.view` | `{ w, h, aspect }` visible area in design units |
| `s.post` | this frame's post settings; reset to the scene's base every frame, so set it from `s` |

Easings (`import { ease } from '@engine'`): `linear inQuad outQuad inCubic outCubic inOutCubic outQuint inExpo outExpo inOutExpo inOutSine outBack`. Also exported: `clamp(x, a=0, b=1)`, `mix(a, b, t)`, `seg(x, a, b)` (remap to 0..1, clamped), `smooth(t)`, `rng(seed)`, `GLSL` (the shared fragment chunk), `GLSL_VERT` (its vertex-safe part), `TRANSITIONS`, `SFX_NAMES`, `BED_NAMES`.

## 5. The context object `ctx`

| Member | Meaning |
|---|---|
| `ctx.world`, `ctx.hud`, `ctx.bgScene` | the three `THREE.Scene` layers |
| `ctx.camera` | current world camera (orthographic, or perspective after `use3d`) |
| `ctx.use3d({ fov = 35, near = 10, far = 40000 })` | switch the world layer to a `PerspectiveCamera` at `z = ctx.dist`; returns it |
| `ctx.dist` | camera distance at which the z = 0 plane shows 1 unit = 1 design pixel |
| `ctx.view` | live `{ w, h, aspect }` |
| `ctx.post` | same object as `s.post` |
| `ctx.text(str, opts)` | text block (section 6) |
| `ctx.background(frag, uniforms, { blend })` | full-bleed shader behind everything |
| `ctx.quad(frag, uniforms, opts)` | shader on a rectangle |
| `ctx.rect(opts)`, `ctx.circle(opts)` | SDF shapes with fill, stroke, glow |
| `ctx.line(points, opts)` | anti-aliased polyline with progress, dash, glow |
| `ctx.material({ vertex, fragment, uniforms, ...ShaderMaterial options })` | ShaderMaterial for your own meshes; GLSL chunk prepended (the vertex stage gets it without `aaFill`, because `fwidth` only exists in fragment shaders), `uTime` driven |
| `ctx.texture(name)` | `Promise<THREE.Texture>` for an image in `assets/` |
| `ctx.image(name, { w, h, x, y, ... })` | `Promise<Sprite>` showing that image |
| `ctx.asset(name)` | data URL of an embedded asset |
| `ctx.sfx(name, opts)` | play a sound now (prefer beat `sfx`) |
| `ctx.rand(seed)` | seeded PRNG function returning [0, 1) |
| `ctx.color(hex)` | `THREE.Color` (converted to linear) |
| `ctx.ease`, `ctx.clamp`, `ctx.mix`, `ctx.seg` | same helpers as the exports |
| `ctx.glsl` | the shared GLSL chunk as a string |
| `ctx.THREE` | the three.js module (you can also `import * as THREE from 'three'`) |
| `ctx.lang`, `ctx.id` | deck language, scene id |

## 6. Text

```js
const t = ctx.text('人工智能的[[未来]]', {
  x: 0, y: 120,                // anchor position (design units)
  size: 120,                   // font size in design px
  font: 'display',             // 'display' | 'body' | 'serif' | 'mono' (mapped via config roles) or a literal family name
  weight: 700, style: 'normal',
  color: '#ffffff', accent: '#ff7a3d',   // [[...]] spans use accent
  align: 'center',             // 'left' | 'center' | 'right' (also horizontal anchor)
  valign: 'middle',            // 'top' | 'middle' | 'bottom' (vertical anchor of the whole block)
  maxWidth: 1400,              // wrap width; 0 = no wrap. CJK wraps per character, with kinsoku rules
  leading: 1.25, tracking: 0,  // line height multiple; letter spacing in em
  reveal: 'rise',              // 'none' | 'rise' (lines rise and fade in, staggered) | 'wipe' (line-by-line soft wipe) | 'fade'
  stagger: 0.18, glow: 1, alpha: 1, layer: 'hud',   // layer: 'hud' | 'world'
});
```

Markup: `[[accent]]`, `\n` for a forced break. Properties: `x y z scale rotation visible alpha reveal glow` (all settable), `tint = '#hex'` (multiplies the colour), `width height lines` (read-only, design units), `group`, `set(str)` (re-rasterises only when the string changed: use for counters), `dispose()`.

`reveal` starts at 1 (fully shown). Animate it from `update`: `t.reveal = s.k(0)`. `glow` above 1 pushes the text into HDR so bloom catches it.

Text is rasterised once with Canvas 2D at the screen's pixel density (capped at 2.5× and at 4096 px per side). Very long blocks get soft: split them.

## 7. Shapes and custom shaders

Every primitive returns a **Sprite**: `x y z scale rotation alpha visible` (settable), `u` (its uniforms: `sprite.u.uFoo.value = 1`), `mesh`, `dispose()`.

Common options for `quad`, `rect`, `circle`, `line`, `image`: `x y z rotation alpha layer ('hud' | 'world') blend ('normal' | 'add')`.

| Primitive | Extra options |
|---|---|
| `quad(frag, uniforms, o)` | `w` (400), `h` (400) |
| `rect(o)` | `w` (200), `h` (100), `radius`, `fill` (hex or null), `fillAlpha`, `stroke`, `strokeWidth`, `strokeAlpha`, `glow` (0..2), `glowR` |
| `circle(o)` | `r` (40) plus the rect paint options |
| `line(points, o)` | `width` (4), `color`, `progress` (0..1), `dash: [on, off]`, `glow`, `glowR` (default 1.5×width, min 4), `boost` (colour multiplier, >1 feeds bloom) |

A `line` sprite also has `.progress` (settable), `.setPoints(points)` (rebuild; fine every frame for a few hundred points, used for morphs), `.pointAt(f)` (position at fraction `f` of its length, for a dot that rides the line) and `.length`.

Fragment shader contract for `background` and `quad`:

```glsl
// provided: varying vec2 vUv;   (0..1 across the sprite / the view)
//           varying vec2 vP;    (design units from the sprite centre)
//           uniform vec2 uSize; (sprite size in design units; for background: the view size)
//           uniform float uTime, uAlpha;
//           GLSL chunk: hash12 hash13 hash22 vnoise fbm sdBox sdRoundBox sdSegment aaFill toLin toSrgb PI
uniform float uLight;            // your uniforms
void main(){
  vec3 col = vec3(.1, .2, .5) * uLight;   // LINEAR colour
  gl_FragColor = vec4(col, uAlpha);        // multiply your alpha by uAlpha
}
```

Uniform values convert automatically: number → float, `[x, y]` / `[x, y, z]` / `[x, y, z, w]` → vectors, `'#rrggbb'` → linear `Color` (vec3), a `THREE.Texture` → sampler2D.

Do not set `glslVersion: THREE.GLSL3` on any material: three r187 then stops defining `gl_FragColor`.

## 8. 3D scenes

```js
const cam = ctx.use3d({ fov: 30 });
ctx.world.add(new THREE.HemisphereLight('#b9c6ff', '#0b0b12', 0.9));
const key = new THREE.DirectionalLight('#ffffff', 2.4); key.position.set(500, 800, 900); ctx.world.add(key);
const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: '#dfe5f2' }), 4096);
// update(s): set every instance matrix from s, then mesh.instanceMatrix.needsUpdate = true
//            cam.position.set(..., ..., ctx.dist * 1.3); cam.lookAt(0, 0, 0);
```

- At `z = 0` and camera distance `ctx.dist`, sizes are design pixels: a 1408-unit-wide wall overflows the frame. Size objects in design units and check the capture.
- Lights use three.js physical units: hemisphere about 1, directional 2 to 3, point lights with `decay 0` about 1 to 2.
- Built-in materials work (they render linear into the HDR target). For custom looks use `ctx.material`; in an instanced vertex shader multiply by `instanceMatrix`.
- HUD text stays flat on top. Use `layer: 'world'` only for text that should sit in 3D space.
- Set the camera from `s` every frame (position and `lookAt`). The engine only updates its aspect on resize.
- `use3d` turns on 4x MSAA for the world layer. It is the most expensive part of a frame (about 1.5 ms at 1080p and 3 to 4 ms at 2880 px on an M3 Pro, more on weaker GPUs). Scenes without `use3d` never pay it.
- Create every material and geometry in `create`. One first created in `update` compiles on its first visible frame and stalls it for 40 to 170 ms.

## 9. Post settings

Deck-wide defaults in `deck.config.json` → `post`, per-scene overrides in the scene's `post`, per-frame changes via `s.post` in `update`.

| Key | Default | Notes |
|---|---|---|
| `exposure` | 1 | multiplies linear colour before tone mapping |
| `bloom` | 0.35 | glow strength; 0 disables the bloom passes |
| `threshold` | 0.9 | linear brightness where bloom starts (soft knee 0.5) |
| `radius` | 0.85 | bloom spread |
| `tone` | 'auto' | 'agx' (cinematic highlight roll-off), 'aces', 'none'. 'auto' = 'none' when `bg` is light (luminance > 0.35), else 'agx' |
| `contrast` | 1 | around mid-grey, in display space |
| `saturation` | 1 | |
| `vignette` | 0.25 | 0..1 |
| `grain` | 0.035 | film grain amount; dithering is always on |
| `ca` | 0 | chromatic aberration. Keep ≤ 0.0015 when the scene has text; 0.004 already smears 30 px text near the corners |
| `lift` | [0,0,0] | shadows tint |
| `gain` | [1,1,1] | highlights tint |

## 10. Transitions

| Name | Default dur | Look |
|---|---|---|
| `fade` | 0.8 | crossfade |
| `dissolve` | 1.3 | noise dissolve with a warm burning rim |
| `wipe` | 1.0 | soft diagonal wipe with a light bar |
| `zoom` | 1.1 | fly through: outgoing frame zooms past with radial blur |
| `flash` | 0.9 | burn to white, then reveal |
| `push` | 0.9 | horizontal push, outgoing frame darkens |

Custom: `runDeck({ scenes, transitions: { iris: { dur: 1, uniforms: {}, frag: '...' } } })`. The fragment gets `tA` (outgoing), `tB` (incoming), `p` (0..1 linear), `uAspect`, `vUv`, `uRes`, `uTime` and the GLSL chunk. Inputs and output are display-encoded (sRGB) colour.

## 11. Sound

All sound is synthesised; there are no audio files. Audio starts only after the first key press or click (browser rule), so the opening scene's first-beat sound is skipped when the deck starts. Put the first important sound on an advance.

| Effect | Options (all also accept `at` seconds and `gain`) |
|---|---|
| `whoosh` | `dur` (0.9) |
| `tick` | `freq` (2400), `pan` |
| `thud` | `freq` (110) |
| `bell` | `freq` (660), `pan` |
| `pluck` | `freq` (440), `pan` |
| `riser` | `dur` (2) |
| `shimmer` | `freq` (1200), `dur` (2.2) |
| `glitch` | `dur` (0.25) |

Ambient beds (`ambient` on a scene, crossfaded over about 2 s): `drone`, `wind`, `room`. M mutes. `sound: false` in the config removes audio entirely.

## 12. deck.config.json

| Key | Meaning |
|---|---|
| `title` | page title and aria label |
| `lang` | `zh…` gives Chinese UI strings (loader, help, toasts), anything else English |
| `output` | output path relative to the deck dir, e.g. `dist/my-talk.html` |
| `entry` | entry module, default `main.js` |
| `sound` | `false` disables audio |
| `fonts` | `[{ family, file, weight, style }]` embedded as base64 (subset-font.py fills this) |
| `roles` | `{ display, body, serif, mono }` → family name or `"system"` |
| `post` | deck-wide post defaults (section 9) |
| `maxFps` | frame-rate cap, default `60`; `0` renders at the display rate (doubles GPU work and power on 120 Hz screens) |
| `maxWidth` | cap on the drawing-buffer width in device pixels, default `2880`; lower it (e.g. `1920`) for a weak presenting laptop |

Images in `assets/` (jpg, png, webp, gif, svg) are embedded automatically.

## 13. Runtime

URL options: `#id` or `#id-3` (beat 3, 1-based) opens there; `?quick` skips the loader and warm-up; `?headless` is capture mode (no UI, no audio, no render loop, preserved drawing buffer).

Keyboard: → Space Enter PageDown or click = next; ← PageUp Backspace = previous; Home / End; F fullscreen; A autoplay; M sound; N notes panel; P notes window; O overview; `.` or B black screen; ? or H help; Esc closes panels. On touch screens a tap on the left 30% goes back.

`window.__deck` (for scripts and debugging): `next() prev() jump(id, beat) info() capture(id, beat, t) captureTransition(id, p) setAuto(bool) toggleBlack()`. `window.ready` becomes true when the deck is up; `window.__deckError` holds the stack if it failed to start.

## 14. The determinism rule

`update(s)` must compute everything from `s` (`s.p`, `s.k`, `s.t`) and constants, never from values it accumulated in earlier frames. Captures, overview thumbnails, jumping to `#id-3` and going backward all render frames out of order; accumulated state breaks all four.

- Wrong: `x += speed * s.dt`. Right: `x = x0 + speed * s.t`.
- Particles and physics: write positions as closed-form functions of `t` and a per-particle seed (see shader-recipes.md).
- Randomness: `ctx.rand(seed)` in `create`, never `Math.random()` in `update`.
- Caching is fine when it is a pure function of the input, e.g. `text.set(label)` only when `label` changes.
