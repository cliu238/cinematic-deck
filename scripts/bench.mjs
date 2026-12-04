#!/usr/bin/env node
// Measure a built deck's frame cost with headless Chrome on the real GPU.
// Usage: node bench.mjs <deckDir> [--size 1920x1080] [--frames 90] [--json]
// 1. steady: each scene at its final beat, N frames, GPU-synced per frame (upper bound of frame cost)
// 2. play:   the whole deck played through (beats, holds, transitions) at 60 fps simulated time,
//            reporting p50 / p95 / max frame time per scene and WebGL objects created per frame (leaks, churn).
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : d; };
const VALUED = ['--size', '--frames'];
const deckDir = path.resolve(args.find((a, i) => !a.startsWith('--') && !VALUED.includes(args[i - 1])) || '.');
const cfg = JSON.parse(fs.readFileSync(path.join(deckDir, 'deck.config.json'), 'utf8'));
const html = path.resolve(deckDir, cfg.output || `dist/${path.basename(deckDir)}.html`);
if (!fs.existsSync(html)) { console.error(`bench: ${html} not found. Run build.mjs first.`); process.exit(1); }
const [W, H] = opt('size', '1920x1080').split('x').map(Number);
const FRAMES = Number(opt('frames', 90));

const launch = { headless: true, args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] };
if (process.env.CHROME_PATH) launch.executablePath = process.env.CHROME_PATH; else launch.channel = 'chrome';
const browser = await chromium.launch(launch);
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const problems = [];
page.on('pageerror', e => problems.push(e.message));

const t0 = Date.now();
await page.goto(`${pathToFileURL(html).href}?headless`);
await page.waitForFunction(() => window.ready === true || window.__deckError, null, { timeout: 120000 });
const bootMs = Date.now() - t0;
const err = await page.evaluate(() => window.__deckError || null);
if (err) { console.error(err); process.exit(1); }

const result = await page.evaluate(async ({ FRAMES }) => {
  const deck = window.__deck, r = deck.gfx.renderer, gl = r.getContext();
  const px = new Uint8Array(4);
  const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  // count GL object creation
  const made = { buffer: 0, texture: 0, program: 0, framebuffer: 0 };
  for (const [fn, k] of [['createBuffer', 'buffer'], ['createTexture', 'texture'], ['createProgram', 'program'], ['createFramebuffer', 'framebuffer']]) {
    const orig = gl[fn].bind(gl); gl[fn] = (...a) => { made[k]++; return orig(...a); };
  }
  const snap = () => ({ ...made });
  const diff = (a, b) => Object.fromEntries(Object.keys(a).map(k => [k, b[k] - a[k]]));
  const pct = (arr, q) => { const s = [...arr].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
  const info = deck.info();
  await deck.warmAll();   // what the loading screen does before a real talk: compiles scenes and transitions

  // 1. steady state per scene
  const steady = [];
  for (const sc of info.scenes) {
    const rt = deck.scenes.find(x => x.id === sc.id);
    deck.capture(sc.id, sc.n - 1, 10); sync();               // warm
    const t = [], tu = [];
    for (let i = 0; i < FRAMES; i++) {
      const a = performance.now();
      rt.update(0); const b = performance.now();
      deck.capture(sc.id, sc.n - 1, 10 + i / 60); sync();
      t.push(performance.now() - a); tu.push(b - a);
    }
    steady.push({ id: sc.id, p50: pct(t, 0.5), p95: pct(t, 0.95), update: pct(tu, 0.5) });
  }

  // 2. play-through at simulated 60 fps
  const dt = 1 / 60, per = {}, before = snap();
  deck.jump(info.scenes[0].id, 0, { instant: true });
  let guard = 0, holdT = 0;
  const frame = () => { const a = performance.now(); deck.tick(dt); deck.render(dt); sync(); return performance.now() - a; };
  while (guard++ < 60 * 600) {
    const i = deck.info(), rt = deck.scenes[i.index];
    const ms = frame();
    (per[i.scene] ||= []).push(ms);
    if (rt.p[i.beat] >= 1) { holdT += dt; if (holdT > 0.3) { holdT = 0; const last = i.index === i.total - 1 && i.beat === i.n - 1; if (last) break; deck.next(); } }
  }
  const after = snap();
  const frames = Object.values(per).reduce((n, a) => n + a.length, 0);
  const play = Object.entries(per).map(([id, a]) => ({ id, frames: a.length, p50: pct(a, 0.5), p95: pct(a, 0.95), max: Math.max(...a) }));
  return { steady, play, created: diff(before, after), frames, gl: r.info.memory, size: [deck.gfx.w, deck.gfx.h] };
}, { FRAMES });
await browser.close();

if (args.includes('--json')) { console.log(JSON.stringify({ bootMs, ...result }, null, 1)); process.exit(0); }
const f = n => n.toFixed(2).padStart(6);
console.log(`bench: ${path.basename(html)} at ${result.size.join('x')} · boot ${bootMs} ms`);
console.log('  steady (final beat, GPU-synced ms/frame)   p50    p95  update');
for (const s of result.steady) console.log(`    ${s.id.padEnd(38)} ${f(s.p50)} ${f(s.p95)} ${f(s.update)}`);
console.log('  play-through (ms/frame)          frames    p50    p95    max');
for (const s of result.play) console.log(`    ${s.id.padEnd(30)} ${String(s.frames).padStart(6)} ${f(s.p50)} ${f(s.p95)} ${f(s.max)}`);
const c = result.created;
console.log(`  GL objects created during play-through (${result.frames} frames): buffers ${c.buffer}, textures ${c.texture}, programs ${c.program}, framebuffers ${c.framebuffer}`);
const slow = result.steady.filter(s => s.p95 > 12);
if (slow.length) console.log(`  warning: over 12 ms/frame at this size: ${slow.map(s => s.id).join(', ')}. See references/shader-recipes.md section 6.`);
if (c.buffer > result.frames || c.texture > result.frames / 2) console.log('  warning: WebGL objects are created every frame (leak or churn). Reuse buffers and textures.');
if (problems.length) console.log(`  page errors: ${problems.join(' | ')}`);
