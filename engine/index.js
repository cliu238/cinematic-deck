// Entry point: runDeck({ scenes, transitions }) boots fonts, renderer, scenes, UI.
// Build injects window.__DECK__ (config), window.__FONTS (embedded fonts), window.__ASSETS (embedded images).
import { createDeck } from './deck.js';
import { createAudio } from './audio.js';
import { strings, createLoader, showFatal, mountUI } from './ui.js';

export { ease, clamp, mix, seg, smooth, rng } from './util.js';
export { COMMON as GLSL, COMMON_VERT as GLSL_VERT } from './glsl.js';
export { TRANSITIONS } from './transitions.js';
export { SFX_NAMES, BED_NAMES } from './audio.js';

const ID_RE = /^[a-z][a-z0-9]*$/;

async function loadFonts() {
  const list = window.__FONTS || [];
  await Promise.all(list.map(async f => {
    try {
      const face = new FontFace(f.family, `url(${f.src})`, { weight: String(f.weight || 'normal'), style: f.style || 'normal' });
      await face.load();
      document.fonts.add(face);
    } catch (e) { console.warn(`[deck] font "${f.family}" failed to load`, e); }
  }));
}

export async function runDeck({ scenes, transitions = {} } = {}) {
  const cfg = { title: 'Deck', lang: 'en', roles: {}, post: {}, sound: true, ...(window.__DECK__ || {}) };
  const qs = new URLSearchParams(location.search);
  const headless = qs.has('headless');
  const T = strings(cfg.lang);
  const root = document.getElementById('ui');
  const canvas = document.getElementById('stage');

  const seen = new Set();
  const loader = headless || qs.has('quick') ? null : createLoader(root, T);
  const audio = headless || !cfg.sound ? null : createAudio();
  let deck;
  try {
    for (const s of scenes || []) {
      if (!s || !ID_RE.test(s.id || '')) throw new Error(`[deck] scene id "${s && s.id}" must match ${ID_RE} (lowercase letters and digits, no hyphen)`);
      if (seen.has(s.id)) throw new Error(`[deck] duplicate scene id "${s.id}"`);
      if (typeof s.create !== 'function') throw new Error(`[deck] scene "${s.id}" has no create(ctx)`);
      seen.add(s.id);
    }
    if (!seen.size) throw new Error('[deck] no scenes');
    await loadFonts();
    deck = await createDeck({ canvas, defs: scenes, cfg, headless, audio, transitions, onProgress: p => loader && loader.progress(p) });
    if (loader) await deck.warmAll(p => loader.progress(p));
  } catch (e) {
    console.error(e);
    window.__deckError = String(e && e.stack || e);
    loader && loader.remove();
    showFatal(root, /webgl|context/i.test(String(e)) ? T.webgl : String(e));
    return null;
  }
  loader && loader.remove();

  const m = /^#([a-z][a-z0-9]*)(?:-(\d+))?$/.exec(location.hash || '');
  const startId = m && seen.has(m[1]) ? m[1] : scenes[0].id;
  deck.start(startId, m && m[2] ? +m[2] - 1 : 0);
  if (!headless) { mountUI(deck, { root, canvas, audio, T }); deck.loop(); }
  window.__deck = deck;
  window.ready = true;
  return deck;
}
