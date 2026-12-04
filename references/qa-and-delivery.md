# QA, fonts and delivery

Read this when reviewing captures, embedding fonts, or handing the deck over.

## Contents

1. The capture loop
2. Review checklist
3. Known visual bugs and their fixes
4. Fonts
5. Size budget
6. Delivery
7. Performance

## 1. The capture loop

```bash
SK=<skill-dir>      # this skill's folder, e.g. ~/.claude/skills/cinematic-deck
node $SK/scripts/build.mjs <deckDir>                       # writes dist/<name>.html, prints size breakdown
node $SK/scripts/capture.mjs <deckDir>                     # every beat of every scene + contact sheet
node $SK/scripts/capture.mjs <deckDir> --scene curve       # just one scene (comma-separate several)
node $SK/scripts/capture.mjs <deckDir> --beats last --transitions   # final beats + each transition at 50%
node $SK/scripts/build.mjs <deckDir> --open                # open in Chrome for a live click-through (macOS)
node $SK/scripts/bench.mjs <deckDir> --size 2880x1620      # frame cost per scene on the real GPU (section 7)
```

- Read `shots/contact.jpg` first: one row per scene, one column per beat.
- Then open full-size frames (`shots/NN-id-B.png`) for anything that looks off at thumbnail size: edges, small text, glows.
- The script exits with code 2 and lists console errors or warnings when there are any. "console: clean" is required before delivery.
- Captures render each beat's finished state (`t` = time to the end of that beat + 1.5 s). They are exact frames, not real-time playback.

## 2. Review checklist

Check every frame:

- [ ] Nothing important crosses the 1920×1080 frame unintentionally; text within ±880 × ±500.
- [ ] No text overlaps geometry, other text, or the glow of the main element.
- [ ] No grey or dark rectangles around glows, circles or soft shapes (section 3, bug 1).
- [ ] Small text near the corners is sharp and single-coloured (bug 2).
- [ ] The accent colour appears only on the word or element that carries the point.
- [ ] Light scenes look like paper, not grey (bug 3).
- [ ] The first beat of each scene already reads as a composition (it is what the audience sees after the transition).
- [ ] The last beat is the strongest frame of the scene.
- [ ] Transitions at 50% look intentional, not like a glitch.
- [ ] Notes exist for every beat that the speaker needs.
- [ ] Console clean; total size printed by build.mjs is acceptable (section 5).
- [ ] bench.mjs at 2880x1620: no scene over 12 ms/frame, `programs 0` in the play-through, no churn warning (section 7).

## 3. Known visual bugs and their fixes

1. **Grey box around a glow.** A glow that is still about 0.02 (linear) at the quad edge becomes about 40/255 after sRGB encoding. Engine shapes and lines window their glow to exactly zero; in custom shaders multiply the glow by `(1 - d / pad)²` (shader-recipes.md section 2).
2. **Rainbow fringes on small text.** Chromatic aberration grows towards the corners: at `ca: 0.004` channels separate by about 3.5 px at the top-left, which destroys 30 px text. Keep `ca ≤ 0.0015` on scenes with text.
3. **White turns grey.** AgX tone mapping maps 1.0 to about 0.8. `tone: 'auto'` switches it off for light backgrounds; if you force `agx` on a light scene, expect grey.
4. **3D object overflows the frame.** At distance `ctx.dist`, z = 0 is 1 unit = 1 design pixel: a 64 × 22 = 1408-unit wall is taller than 1080. Size in design units, or move the camera back.
5. **Shader compiles nowhere.** `glslVersion: THREE.GLSL3` removes `gl_FragColor` in three r187. Leave the default.
6. **Text looks like the fallback font.** A font that has not loaded when the text is created is rasterised with the fallback. The engine loads embedded fonts before `create`; never create text at module scope or in a timeout.
7. **Characters missing from the embedded font.** The subset only contains characters present when subset-font.py ran. Re-run it after text changes; runtime strings (counters) need `--extra`.
8. **Fat, blown-out lines.** `glow` near 1 plus `boost` above 1.5 on a 5 px line plus bloom 0.6 adds up. Lower one of them.
9. **Animation jumps when navigating back or opening a #hash.** `update` accumulated state. Rewrite it as a function of `s` (scene-api.md section 14).

## 4. Fonts

- System fonts (PingFang, Hiragino, Microsoft YaHei, SF) are the default and cost nothing, but the deck then looks different on Windows and Mac. **Never embed them**: their licences forbid redistribution.
- For identical rendering everywhere, embed an OFL font subset. Good free CJK choices: Noto Sans SC / Source Han Sans (sans), Noto Serif SC / Source Han Serif (serif), LXGW WenKai (handwritten feel). Latin: Inter, Geist, IBM Plex, Newsreader, JetBrains Mono, Anton, Unbounded.
- Getting the font file is a download: tell the user the file name, source and size and get their OK first, or use a file they already have.
- Subset and register in one step:

```bash
python3 <skill-dir>/scripts/subset-font.py <deckDir> /path/NotoSansSC-Bold.otf \
  --family "Noto Sans SC" --weight 700 --role display
```

  It collects every character in `main.js` and `scenes/`, keeps ASCII and CJK punctuation, writes `fonts/<family>-<weight>-subset.woff2`, and adds the entry to `deck.config.json`. A typical Chinese talk ends up at 100 to 400 KB per weight. Run it once per weight; re-run after text changes.

## 5. Size budget

| Part | Typical |
|---|---|
| three.js + engine | about 780 KB minified |
| your scenes | 20 to 200 KB |
| fonts | 0 (system) or 100 to 400 KB per CJK weight subset, 30 to 60 KB per Latin font |
| images | as few as possible; each grows by a third in base64 |

Keep the file under about 5 MB for easy sharing (chat apps, email). Hosted artifacts on claude.ai cap at 16 MiB; build.mjs warns above 15 MiB. Do not embed thumbnails: the overview grid renders them at load.

## 6. Delivery

- Give the user: the path of `dist/<name>.html`, the size line from build.mjs, and the keyboard summary (→ / ← / F / N / P / O / A / M / `.`).
- The file runs offline from disk in Chrome, Edge, Safari and Firefox with WebGL 2. Phones work but are not the target.
- Presenting: open in Chrome, press F, press N to check notes, P opens notes in a separate window for a second screen (allow pop-ups).
- Publishing as a claude.ai artifact works (inline scripts and data-URI fonts are allowed). Inside the claude.ai viewer the P notes window is blocked; notes still work with N. Publishing is the user's call; offer it, do not do it unasked when the content is sensitive.
- Keep the deck folder: the scenes are the editable source, the HTML is the build output.

## 7. Performance

```bash
node <skill-dir>/scripts/bench.mjs <deckDir>                     # 1920x1080
node <skill-dir>/scripts/bench.mjs <deckDir> --size 2880x1620    # what a Retina or 4K screen draws (the engine's cap)
```

It runs the loading-screen warm-up, then reports per scene the steady frame cost at the final beat and p50 / p95 / max over a full play-through (beats, holds, transitions), plus WebGL objects created during the play-through. Numbers include a GPU sync per frame, so they are an upper bound; compare scenes and runs on the same machine, not absolute values across machines. Close other heavy apps first: background load (Spotlight indexing, builds) moves the numbers by 2x or more.

Reading the output:

- **Over 12 ms/frame at 2880x1620** on an M-series Mac: the scene will drop frames on weaker laptops. Cut fbm octaves or full-screen layers (shader-recipes.md section 6), or set `msaa: false` if its 3D content is soft points.
- **`programs` above 0**: a shader compiled during the talk (a material created in `update` or after start); that frame stalls 40 to 170 ms. Create it in `create`.
- **Churn warning** (buffers or textures created every frame): a geometry, attribute or texture is rebuilt per frame. `line.setPoints` with the same point count and `text.set` with an unchanged string are free; anything else should update in place.
- A single **max** spike that moves between runs is system noise; one that repeats on the same frame is real. Find it with `--json`.

Measured on the 4-scene template (M3 Pro, 2880x1620, interleaved A/B in one page): engine 1.1.0 draws a frame in 2 to 6 ms where 1.0.0 needed 12 to 16 ms. The difference is MSAA. 1.0.0 drew every layer of every scene into a 4x HalfFloat target that three resolves after each layer; 1.1.0 uses MSAA only for 3D world layers and resolves once.

