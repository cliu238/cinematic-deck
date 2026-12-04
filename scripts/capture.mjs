#!/usr/bin/env node
// Screenshot a built deck with headless Chrome so the author can SEE it.
// Usage: node capture.mjs <deckDir> [--beats all|last] [--scene id[,id]] [--size 1920x1080] [--transitions] [--out shots]
// Writes <deckDir>/shots/NN-id-B.png, shots/contact.jpg (every capture on one sheet) and prints console errors.
// Uses the installed Google Chrome (playwright-core, channel "chrome"); set CHROME_PATH to use another binary.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : def; };
const VALUED = ['--beats', '--scene', '--size', '--out'];
const deckDir = path.resolve(args.find((a, i) => !a.startsWith('--') && !VALUED.includes(args[i - 1])) || '.');
const cfg = JSON.parse(fs.readFileSync(path.join(deckDir, 'deck.config.json'), 'utf8'));
const html = path.resolve(deckDir, cfg.output || `dist/${path.basename(deckDir)}.html`);
if (!fs.existsSync(html)) { console.error(`capture: ${html} not found. Run build.mjs first.`); process.exit(1); }
const [W, H] = opt('size', '1920x1080').split('x').map(Number);
const beatsMode = opt('beats', 'all');
const only = opt('scene', '') ? opt('scene', '').split(',') : null;
const outDir = path.resolve(deckDir, opt('out', 'shots'));
fs.mkdirSync(outDir, { recursive: true });
for (const f of fs.readdirSync(outDir)) if (/\.(png|jpg)$/.test(f)) fs.unlinkSync(path.join(outDir, f));

const launch = { headless: true, args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] };
if (process.env.CHROME_PATH) launch.executablePath = process.env.CHROME_PATH; else launch.channel = 'chrome';
const browser = await chromium.launch(launch).catch(e => { console.error(`capture: could not start Chrome (${e.message.split('\n')[0]}). Install Google Chrome or set CHROME_PATH.`); process.exit(1); });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const problems = [];
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') problems.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', e => problems.push(`[pageerror] ${e.message}`));

await page.goto(`${pathToFileURL(html).href}?headless`);
await page.waitForFunction(() => window.ready === true || window.__deckError, null, { timeout: 120000 });
const err = await page.evaluate(() => window.__deckError || null);
if (err) { console.error(`capture: deck failed to start:\n${err}`); problems.forEach(p => console.error(p)); await browser.close(); process.exit(1); }

const info = await page.evaluate(() => window.__deck.info());
const gl = await page.evaluate(() => { const c = document.createElement('canvas').getContext('webgl2'); const d = c && c.getExtension('WEBGL_debug_renderer_info'); return d ? c.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'unknown'; });
const shots = [];
const t0 = Date.now();
for (const [idx, sc] of info.scenes.entries()) {
  if (only && !only.includes(sc.id)) continue;
  const beats = beatsMode === 'last' ? [sc.n - 1] : [...Array(sc.n).keys()];
  for (const b of beats) {
    await page.evaluate(([id, bb]) => window.__deck.capture(id, bb), [sc.id, b]);
    const file = path.join(outDir, `${String(idx + 1).padStart(2, '0')}-${sc.id}-${b + 1}.png`);
    await page.screenshot({ path: file });
    shots.push({ file, label: `${idx + 1}. ${sc.title} · ${b + 1}/${sc.n}`, row: idx });
  }
  if (args.includes('--transitions') && idx > 0) {
    await page.evaluate(id => window.__deck.captureTransition(id, 0.5), sc.id);
    const file = path.join(outDir, `${String(idx + 1).padStart(2, '0')}-${sc.id}-0-transition.png`);
    await page.screenshot({ path: file });
    shots.push({ file, label: `→ ${sc.title} (transition 50%)`, row: idx });
  }
}

// Contact sheet: one row per scene.
const rows = [...new Set(shots.map(s => s.row))].map(r => shots.filter(s => s.row === r));
const cells = rows.map(r => `<div class="r">${r.map(s => `<figure><img src="${pathToFileURL(s.file).href}"><figcaption>${s.label.replace(/</g, '&lt;')}</figcaption></figure>`).join('')}</div>`).join('');
const sheet = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const sheetFile = path.join(outDir, 'contact.html');
fs.writeFileSync(sheetFile, `<meta charset="utf-8"><style>body{margin:0;background:#16181d;color:#c9ced8;font:13px -apple-system,"PingFang SC",sans-serif;padding:16px}.r{display:flex;gap:10px;margin-bottom:10px}figure{margin:0;width:380px}img{width:380px;display:block}figcaption{padding:4px 0}</style>${cells}`);
await sheet.goto(pathToFileURL(sheetFile).href, { waitUntil: 'load' });
const contact = path.join(outDir, 'contact.jpg');
await sheet.screenshot({ path: contact, fullPage: true, type: 'jpeg', quality: 80 });
await browser.close();

console.log(`capture: ${shots.length} frames at ${W}x${H} in ${((Date.now() - t0) / 1000).toFixed(1)}s (renderer: ${gl})`);
console.log(`  contact sheet: ${contact}`);
console.log(`  frames: ${outDir}`);
if (problems.length) { console.log(`  console problems (${problems.length}):`); [...new Set(problems)].slice(0, 30).forEach(p => console.log(`    ${p}`)); process.exitCode = 2; }
else console.log('  console: clean');
