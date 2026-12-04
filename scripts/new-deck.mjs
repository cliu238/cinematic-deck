#!/usr/bin/env node
// Scaffold a deck project from the skill's template.
// Usage: node new-deck.mjs <dir> [--title "Talk title"] [--lang zh|en] [--empty]
//   --empty  keep only one starter scene instead of the four worked examples
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && !(i > 0 && ['--title', '--lang'].includes(args[i - 1]))) || '');
if (!args.length || !dir) { console.error('usage: node new-deck.mjs <dir> [--title "..."] [--lang zh|en] [--empty]'); process.exit(1); }
if (fs.existsSync(dir) && fs.readdirSync(dir).length) { console.error(`new-deck: ${dir} is not empty`); process.exit(1); }

fs.cpSync(path.join(SKILL, 'template'), dir, { recursive: true });
const title = opt('title', 'Untitled deck');
const lang = opt('lang', /[一-鿿]/.test(title) ? 'zh' : 'en');
const slug = (title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || path.basename(dir).toLowerCase().replace(/[^a-z0-9]+/g, '-')) || 'deck';
const cfgFile = path.join(dir, 'deck.config.json');
const cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
Object.assign(cfg, { title, lang, output: `dist/${slug}.html` });
fs.writeFileSync(cfgFile, `${JSON.stringify(cfg, null, 2)}\n`);

if (args.includes('--empty')) {
  for (const f of fs.readdirSync(path.join(dir, 'scenes'))) if (f !== '01-open.js') fs.unlinkSync(path.join(dir, 'scenes', f));
  fs.writeFileSync(path.join(dir, 'main.js'), `import { runDeck } from '@engine';\nimport open from './scenes/01-open.js';\n\nrunDeck({ scenes: [open] });\n`);
}
console.log(`new-deck: created ${dir}`);
console.log(`  next: write scenes in ${path.join(dir, 'scenes')}, list them in main.js, then`);
console.log(`  node ${path.join(SKILL, 'scripts/build.mjs')} ${dir}`);
console.log(`  node ${path.join(SKILL, 'scripts/capture.mjs')} ${dir}`);
