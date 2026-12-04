// Presenter chrome: keyboard, pointer, notes panel and window, overview grid, help, toasts, loader.
// Styles live in ui.css (inlined by the build).
const STR = {
  zh: {
    loading: '正在打开演示文稿', webgl: '此演示文稿需要 WebGL 2。请在电脑上用最新版 Chrome、Edge、Safari 或 Firefox 打开。',
    keys: [['下一页', '→、空格或点击'], ['上一页', '←'], ['全屏', 'F'], ['自动播放', 'A'], ['开关声音', 'M'], ['演讲者备注', 'N'], ['在独立窗口打开备注', 'P'], ['所有幻灯片', 'O'], ['黑屏', '.'], ['快捷键', '?']],
    autoOn: '自动播放：开', autoOff: '自动播放：关', soundOn: '声音：开', soundOff: '声音：关',
    popup: '浏览器阻止了新窗口', notesTitle: '演讲者备注', noNotes: '（这一步没有备注）', hint: '按 ? 查看快捷键',
  },
  en: {
    loading: 'Opening the presentation', webgl: 'This presentation needs WebGL 2. Open it in a current Chrome, Edge, Safari or Firefox on a computer.',
    keys: [['Next', '→, Space or click'], ['Previous', '←'], ['Fullscreen', 'F'], ['Autoplay', 'A'], ['Sound on/off', 'M'], ['Speaker notes', 'N'], ['Notes in a window', 'P'], ['All slides', 'O'], ['Black screen', '.'], ['Shortcuts', '?']],
    autoOn: 'Autoplay on', autoOff: 'Autoplay off', soundOn: 'Sound on', soundOff: 'Sound off',
    popup: 'The browser blocked the new window', notesTitle: 'Speaker notes', noNotes: '(no notes for this step)', hint: 'Press ? for shortcuts',
  },
};
export const strings = lang => (String(lang).startsWith('zh') ? STR.zh : STR.en);

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function createLoader(root, T) {
  const box = el('div', 'load', `<p>${esc(T.loading)}</p><div><i></i></div>`);
  root.append(box);
  const bar = box.querySelector('i');
  return { progress(p) { bar.style.width = `${Math.round(p * 100)}%`; }, remove() { box.remove(); } };
}
export function showFatal(root, msg) { root.append(el('div', 'fatal', esc(msg))); }

export function mountUI(deck, { root, canvas, audio, T }) {
  let notes = null, over = null, help = null, toastEl = null, toastTimer = 0, win = null, idleTimer = 0, t0 = 0;

  const toast = msg => {
    if (!toastEl) { toastEl = el('div', 'toast'); root.append(toastEl); }
    toastEl.textContent = msg; toastEl.style.opacity = 1;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastEl.style.opacity = 0; }, 1600);
  };
  const clock = () => { if (!t0) return '0:00'; const s = Math.floor((performance.now() - t0) / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const meta = i => `${i.index + 1} / ${i.total} · ${i.beat + 1} / ${i.n} · ${clock()}`;

  function renderNotes(i) {
    if (notes) { notes.querySelector('p').textContent = i.notes || T.noNotes; notes.querySelector('.meta').textContent = meta(i); }
    if (win && !win.closed) {
      try {
        win.document.getElementById('n').textContent = i.notes || T.noNotes;
        win.document.getElementById('m').textContent = `${i.title} · ${meta(i)}`;
      } catch { win = null; }
    }
  }
  deck.on(renderNotes);
  setInterval(() => renderNotes(deck.info()), 1000);

  function toggleNotes() {
    if (notes) { notes.remove(); notes = null; return; }
    notes = el('div', 'notes', '<p></p><span class="meta"></span>');
    root.append(notes); renderNotes(deck.info());
  }
  function openNotesWindow() {
    try {
      win = window.open('', 'deck-notes', 'width=900,height=600');
      if (!win) throw new Error('blocked');
      win.document.title = T.notesTitle;
      win.document.body.innerHTML = '<style>body{margin:0;background:#101218;color:#f2f4f8;font:28px/1.55 -apple-system,"PingFang SC","Hiragino Sans GB","Noto Sans SC","Microsoft YaHei",system-ui,sans-serif;padding:40px;display:grid;gap:24px}#n{white-space:pre-line}#m{color:#a4abb8;font-size:20px;font-variant-numeric:tabular-nums}</style><div id="m"></div><div id="n"></div>';
      win.addEventListener('keydown', onKey);
      renderNotes(deck.info());
    } catch { win = null; toast(T.popup); }
  }
  function toggleOverview() {
    if (over) { over.remove(); over = null; canvas.focus(); return; }
    over = el('div', 'over');
    const i = deck.info();
    i.scenes.forEach((sc, k) => {
      const b = el('button', '', `<div class="th"></div><span>${k + 1}. ${esc(sc.title)}</span>`);
      if (deck.thumbs[k]) b.querySelector('.th').style.backgroundImage = `url(${deck.thumbs[k]})`;
      b.setAttribute('aria-current', String(k === i.index));
      b.onclick = () => { toggleOverview(); deck.jump(sc.id); };
      over.append(b);
    });
    root.append(over);
    over.querySelector('[aria-current=true]')?.focus();
  }
  function toggleHelp() {
    if (help) { help.remove(); help = null; return; }
    help = el('div', 'help', T.keys.map(([a, b]) => `<b>${esc(a)}</b><span>${esc(b)}</span>`).join(''));
    root.append(help);
  }
  function fullscreen() {
    const d = document;
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    else { const r = d.documentElement; const f = r.requestFullscreen || r.webkitRequestFullscreen; f && Promise.resolve(f.call(r)).catch(() => {}); }
  }
  const start = () => { if (!t0) t0 = performance.now(); audio && audio.unlock(); };

  function onKey(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    start();
    const k = e.key;
    if (over && (k === 'Escape' || k === 'o' || k === 'O')) { toggleOverview(); e.preventDefault(); return; }
    if (over) return; // let the grid handle Tab / Enter
    switch (k) {
      case 'ArrowRight': case 'ArrowDown': case 'PageDown': case ' ': case 'Enter': deck.next(); break;
      case 'ArrowLeft': case 'ArrowUp': case 'PageUp': case 'Backspace': deck.prev(); break;
      case 'Home': deck.jump(0); break;
      case 'End': deck.jump(deck.info().total - 1); break;
      case 'f': case 'F': fullscreen(); break;
      case 'a': case 'A': toast(deck.setAuto(!deck.info().auto) ? T.autoOn : T.autoOff); break;
      case 'm': case 'M': if (audio) toast(audio.toggleMute() ? T.soundOff : T.soundOn); break;
      case 'n': case 'N': toggleNotes(); break;
      case 'p': case 'P': openNotesWindow(); break;
      case 'o': case 'O': toggleOverview(); break;
      case '.': case 'b': case 'B': deck.toggleBlack(); break;
      case '?': case 'h': case 'H': toggleHelp(); break;
      case 'Escape': if (help) toggleHelp(); else if (notes) toggleNotes(); break;
      default: return;
    }
    e.preventDefault();
  }
  addEventListener('keydown', onKey);

  let down = null;
  canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; start(); });
  canvas.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) { down = null; return; }
    down = null;
    if (e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.3) deck.prev(); else deck.next();
  });
  const wake = () => { document.body.classList.remove('idle'); clearTimeout(idleTimer); idleTimer = setTimeout(() => document.body.classList.add('idle'), 2200); };
  addEventListener('pointermove', wake); wake();
  addEventListener('resize', () => deck.resize());
  addEventListener('hashchange', () => {
    const m = /^#([a-z][a-z0-9]*)(?:-(\d+))?$/.exec(location.hash);
    if (!m) return;
    const i = deck.info();
    const b = m[2] ? +m[2] - 1 : 0;
    if (m[1] !== i.scene || b !== i.beat) deck.jump(m[1], b);
  });
  canvas.focus();
  toast(T.hint);
}
