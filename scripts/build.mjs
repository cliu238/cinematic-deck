#!/usr/bin/env node
// Bundle a deck project into ONE self-contained HTML file.
// Usage: node build.mjs <deckDir> [--open]
// Reads <deckDir>/deck.config.json and <deckDir>/main.js; embeds fonts (config.fonts) and every image in <deckDir>/assets.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const deckDir = path.resolve(args.find(a => !a.startsWith('--')) || '.');
const flag = f => args.includes(f);

const die = msg => { console.error(`build: ${msg}`); process.exit(1); };
const cfgPath = path.join(deckDir, 'deck.config.json');
if (!fs.existsSync(cfgPath)) die(`no deck.config.json in ${deckDir}`);
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
const entry = path.join(deckDir, cfg.entry || 'main.js');
if (!fs.existsSync(entry)) die(`entry ${entry} not found`);
if (!fs.existsSync(path.join(SKILL, 'node_modules', 'three'))) die(`dependencies missing: run "npm install" in ${SKILL}`);

const MIME = { '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml' };
const dataUrl = file => `data:${MIME[path.extname(file).toLowerCase()] || 'application/octet-stream'};base64,${fs.readFileSync(file).toString('base64')}`;
const kb = n => `${(n / 1024).toFixed(0)} KB`;

// 1. JS bundle
const result = await build({
  entryPoints: [entry], bundle: true, minify: true, format: 'iife', target: 'es2020', write: false,
  charset: 'utf8', legalComments: 'none', alias: { '@engine': path.join(SKILL, 'engine') },
  nodePaths: [path.join(SKILL, 'node_modules')], logLevel: 'warning',
  banner: { js: '/* Includes three.js - MIT License, Copyright (c) 2010-2026 three.js authors. Permission is hereby granted, free of charge, to any person obtaining a copy of this software, to deal in the Software without restriction, subject to including this notice. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND. */' },
}).catch(e => die(e.message));
let js = result.outputFiles[0].text;
// A literal "</script" inside the bundle would end the inline <script> early.
js = js.replace(/<\/(script)/gi, '<\\/$1');

// 2. fonts
const fonts = [];
let fontBytes = 0;
for (const f of cfg.fonts || []) {
  const file = path.resolve(deckDir, f.file);
  if (!fs.existsSync(file)) die(`font file not found: ${f.file}`);
  const src = dataUrl(file); fontBytes += src.length;
  fonts.push({ family: f.family, weight: f.weight || 'normal', style: f.style || 'normal', src });
}

// 3. images in assets/
const assets = {};
let assetBytes = 0;
const assetDir = path.join(deckDir, 'assets');
if (fs.existsSync(assetDir)) {
  for (const name of fs.readdirSync(assetDir).sort()) {
    const file = path.join(assetDir, name);
    if (!fs.statSync(file).isFile() || !MIME[path.extname(name).toLowerCase()] || name.startsWith('.')) continue;
    const size = fs.statSync(file).size;
    if (size > 600 * 1024) console.warn(`build: warning: assets/${name} is ${kb(size)}; it grows by a third when embedded. Prefer drawing it in a shader or compressing it.`);
    const src = dataUrl(file); assetBytes += src.length; assets[name] = src;
  }
}

// 4. page
const css = fs.readFileSync(path.join(SKILL, 'engine', 'ui.css'), 'utf8');
const json = v => JSON.stringify(v).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, c => (c === '\u2028' ? '\\u2028' : '\\u2029'));
const escHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const deckCfg = { title: cfg.title, lang: cfg.lang || 'en', roles: cfg.roles || {}, post: cfg.post || {}, sound: cfg.sound !== false };
const html = `<!DOCTYPE html>
<html lang="${escHtml(deckCfg.lang)}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${escHtml(cfg.title || 'Deck')}</title>
<style>${css}</style>
</head><body>
<canvas id="stage" tabindex="0" aria-label="${escHtml(cfg.title || 'Deck')}"></canvas>
<div id="ui"></div>
<script>window.__DECK__=${json(deckCfg)};window.__FONTS=${json(fonts)};window.__ASSETS=${json(assets)};</script>
<script>${js}</script>
</body></html>
`;

const outRel = cfg.output || `dist/${path.basename(deckDir)}.html`;
const out = path.resolve(deckDir, outRel);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);

const total = Buffer.byteLength(html);
console.log(`build: wrote ${path.relative(process.cwd(), out) || out}`);
console.log(`  code   ${kb(Buffer.byteLength(js))}`);
console.log(`  fonts  ${kb(fontBytes)} (${fonts.length})`);
console.log(`  images ${kb(assetBytes)} (${Object.keys(assets).length})`);
console.log(`  total  ${(total / 1048576).toFixed(2)} MiB`);
if (total > 15 * 1048576) console.warn('build: warning: over 15 MiB. Hosted pages (for example claude.ai artifacts) cap at 16 MiB.');
if (flag('--open') && process.platform === 'darwin') execFileSync('open', ['-a', 'Google Chrome', out]);
