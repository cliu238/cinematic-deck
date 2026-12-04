---
name: cinematic-deck
description: "Use when the user wants a cinematic, animated presentation delivered as ONE self-contained HTML file drawn with WebGL and three.js - shader backgrounds, 3D and particle scenes, charts that draw and morph, custom transitions, bloom and film grain, synthesized sound effects, speaker notes and an overview - instead of PowerPoint or Keynote. WHENEVER the user asks for a film-like slide deck, a WebGL or three.js slideshow, a code-drawn or shader presentation, a movie-like keynote page, or wants an outline, script or existing slides turned into that kind of talk. Examples - make a cinematic HTML deck for my talk, turn this outline into a WebGL presentation, build slides with 3D scenes and animated transitions in a single HTML file, redo my keynote so it looks like a film. Do not use when the user wants a pptx, Keynote or Google Slides file, a plain static or text-heavy deck, a document or report, or a single chart or diagram."
---

# Cinematic deck

> **Version 1.1.0** · Pattern: Sequential Workflow · Type: Code Scaffolding & Templates

Builds a presentation in which every slide is a moving picture rendered in real time: a reusable WebGL engine (in `engine/`) plus one small JavaScript file per scene, bundled into a single offline HTML file of about 1 MB. The engine already handles navigation, beats, transitions, post-processing, text, sound, notes, overview, hash links and headless capture. Your job per deck is the story, the pictures and the scene code.

## Files

| Path | What it is | When to read |
|---|---|---|
| `references/design-playbook.md` | turning a talk into scenes, archetypes, type, colour, motion, sound, storyboard template | before the storyboard (step 2) |
| `references/scene-api.md` | the complete engine API: scene fields, beats, `s`, `ctx`, text, shapes, shader contract, 3D, post, transitions, sound, config, runtime | before writing any scene code (step 4), and whenever unsure of an option |
| `references/shader-recipes.md` | backgrounds, SDF and glow, particles with closed-form motion, morphs and counters, camera moves, performance budget | when a scene needs an effect beyond the template's |
| `references/qa-and-delivery.md` | capture loop, review checklist, known visual bugs, fonts and licensing, size budget, delivery | during step 6 and before step 8 |
| `template/` | a working 4-scene deck (title light field, morphing chart, 4,096-cube 3D scene, paper closing) | copy patterns from it; it is the worked example for every API |
| `scripts/new-deck.mjs` | scaffold a deck folder from the template | step 3 |
| `scripts/build.mjs` | bundle and inline everything into `dist/<name>.html`, print a size breakdown | step 5 |
| `scripts/capture.mjs` | headless Chrome screenshots of every beat, a contact sheet, console errors | step 6 |
| `scripts/bench.mjs` | frame cost per scene and over a full play-through on the real GPU, shader compiles and GPU-object churn during the talk | step 6, for 3D or shader-heavy decks |
| `scripts/subset-font.py` | subset an embeddable font to the deck's characters and register it | step 7 |

## One-time setup

`<skill-dir>` in the commands below is this skill's folder: the base directory Claude Code reports when the skill loads (for a personal install, `~/.claude/skills/cinematic-deck`). Substitute the real path.

```bash
cd <skill-dir> && npm install     # three, esbuild, playwright-core (about 15 MB, no browser download)
```

Capture uses the installed Google Chrome (`channel: chrome`); set `CHROME_PATH` for another Chromium. Font subsetting needs `fonttools` and `brotli` for Python.

## Workflow

1. **Intake.** Get the talk content: outline, script, notes, or existing slides. If the user gives only a topic, draft the narrative (one sentence and speaker notes per scene) and confirm it with them: the argument is theirs. Decide everything else yourself and state it: language from the content, about one scene per 1 to 2 minutes, sound on, dark cinematic look unless the subject suggests paper.
2. **Storyboard.** Read `references/design-playbook.md`. Write `storyboard.md` in the deck folder: per scene the id, title, point, picture, beats (duration, what changes, sfx, notes), transition and ambient bed. One visual idea per scene, drawn large; on-screen words label the picture and never repeat the speaker.
3. **Scaffold.**
   ```bash
   node <skill-dir>/scripts/new-deck.mjs <deckDir> --title "<talk title>" --lang zh
   ```
   Add `--empty` to start from one scene instead of the four examples. Put the deck in the user's project or a folder they name, not in the skill folder.
4. **Write scenes.** Read `references/scene-api.md` first. One file per scene in `scenes/`, default-exporting `{ id, title, bg, transition, ambient, post, beats, create(ctx) }`; list them in `main.js`. Start each scene from the closest template scene. Follow the hard rules below.
5. **Build.**
   ```bash
   node <skill-dir>/scripts/build.mjs <deckDir>
   ```
6. **Capture and review, repeat until clean.**
   ```bash
   node <skill-dir>/scripts/capture.mjs <deckDir>
   ```
   Read `shots/contact.jpg`, then the full-size frames of anything doubtful. Go through the checklist in `references/qa-and-delivery.md`. Fix, rebuild, recapture. Use `--scene id` to iterate on one scene and `--transitions` to check transitions. When the deck has 3D scenes or heavy shaders, also run `node <skill-dir>/scripts/bench.mjs <deckDir> --size 2880x1620` and read it with qa-and-delivery.md section 7. Do not report the deck as done before a capture with "console: clean" and a checklist pass.
7. **Fonts (optional).** For identical rendering on every computer, embed a subset of an OFL font with `scripts/subset-font.py` (see qa-and-delivery.md section 4). Getting a font file is a download: name the file, source and size and ask first.
8. **Deliver.** Give the path of `dist/<name>.html`, the size line from build.mjs, the keyboard summary (→ / ← / F / N / P / O / A / M / `.`) and how to present (Chrome, F, N or P). Mention that the deck folder is the editable source. Offer, do not force, publishing it as an artifact.

## Hard rules

- `update(s)` is a pure function of `s` and constants: no `+= s.dt`, no `Math.random()` in `update`, no state carried between frames. Captures, the overview, `#id-3` links and going backward all depend on it.
- Scene ids match `/^[a-z][a-z0-9]*$/` and are unique.
- Create text and objects inside `create(ctx)`, never at module scope.
- Shaders output linear colour and multiply alpha by `uAlpha`; never set `glslVersion: THREE.GLSL3`.
- Positions and sizes are design pixels on a 1920×1080 frame, origin at the centre, y up.
- Draw pictures in code. Embed an image only when it cannot be drawn (a photo the talk needs); keep each under about 600 KB.
- Never embed operating-system fonts (PingFang, Hiragino, Microsoft YaHei, SF). Only OFL or otherwise embeddable fonts.
- Write your own scenes. Do not copy code or assets out of someone else's deck; reuse ideas, not their files.
- Sample data shown as data is labelled as sample data on the slide; real figures come from the user or a cited source.

## Gotchas

1. **`glslVersion: THREE.GLSL3` breaks every shader** in three r187: three stops defining `gl_FragColor` and compilation fails with "undeclared identifier". The engine leaves the default (GLSL ES 3.0 with compatibility defines); do the same in `ctx.material` and your own ShaderMaterials.
2. **Glows show a grey box** when they are still about 0.02 linear at the quad edge: sRGB encoding lifts that to about 40/255. Engine shapes and lines fade glow to exactly zero at the boundary; custom shaders must too (`(1 - d / pad)²`).
3. **Chromatic aberration destroys small text near the corners**: at `ca: 0.004` the channels separate by about 3.5 px at the top-left, enough to wash out an accent colour on 30 px text. Keep `ca ≤ 0.0015` on any scene with text.
4. **AgX turns white paper grey** (1.0 maps to about 0.8). `tone: 'auto'` disables tone mapping when `bg` is light; do not force `agx` on paper scenes.
5. **3D objects are sized in design pixels at `ctx.dist`**: a 64 × 22 cube wall (1408 units) overflowed the frame and covered the title in testing. Size in design units and check the capture.
6. **A literal `</script` in the bundle ends the inline script early.** build.mjs escapes it; keep the escape if you change the build.
7. **Contact sheets made with `page.setContent` cannot load `file://` screenshots** (about:blank origin). capture.mjs writes `contact.html` to disk and opens that.
8. **Audio cannot start before the first key or click.** The very first beat sound of the deck is skipped; put important sounds on an advance.
9. **Text is rasterised when created** with whatever font is loaded at that moment, and `text.set()` re-rasterises. Embedded fonts load before `create`; call `set` only when the string changes.
10. **Headless captures run on the real GPU but are single exact frames.** They prove layout and look, not motion. Click through once in Chrome (`build.mjs --open`) to judge pacing before delivering.
11. **The P notes window is blocked inside the claude.ai artifact viewer** and pop-up blockers in general; N (notes panel) always works.
12. **`fwidth` (and so `aaFill`) does not exist in vertex shaders.** `ctx.material` gives the vertex stage the chunk without them; keep derivative tricks in fragment code.
13. **MSAA is the most expensive thing in a frame.** Engine 1.0.0 drew every layer through a 4x HalfFloat target that three resolves after each layer: 12 to 16 ms per frame at 2880 px on an M3 Pro, against 2 to 6 ms now. MSAA now covers only the world layer of `use3d` scenes, resolved once. Do not add MSAA or extra full-resolution targets to 2D scenes: shapes, lines and text anti-alias in their shaders.
14. **The first GPU use of anything stalls that frame for 40 to 170 ms**: a shader compile, a new render target, or an MSAA buffer that went cold during a few idle seconds. The engine warms scenes, transitions and the screen pass on the loading screen, and keeps a neighbouring 3D scene's buffer warm during playback. Scenes must create every material in `create`, never in `update`; bench.mjs shows `programs` above 0 when one slips through.
15. **Headless GPU timing waits only for work the screen depends on.** Timing an off-screen pass with a readPixels sync reports about 0 ms, and background load (Spotlight, builds) moves numbers by 2x. bench.mjs times whole presented frames; in your own experiments present the result before syncing and interleave A/B runs in one page.

## Example session

User: "把这份大纲做成电影感的网页 PPT" with a 12-point outline →
storyboard.md with 12 scenes → `new-deck.mjs talk --title "…" --lang zh --empty` → scenes written one by one, each adapted from a template scene → build → capture → fix two overlaps and one glow → recapture clean → deliver `talk/dist/<name>.html` (1.1 MiB) with the key list.
