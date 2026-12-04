// Data scene: an exponential curve draws itself, then the axis switches to log scale and it straightens.
// Shows ctx.line (progress, pointAt, setPoints), ctx.circle, labels, and a counter via text.set().
import { ease, mix } from '@engine';

// Sample data (clearly fictional): a quantity that doubles every 7 months for 7 years.
const MONTHS = 84;
const value = m => 2 ** (m / 7);                 // 1 .. 4096
const PLOT = { x0: -760, x1: 760, y0: -360, y1: 300 };
const xOf = m => mix(PLOT.x0, PLOT.x1, m / MONTHS);
const yLin = v => mix(PLOT.y0, PLOT.y1, (v - 1) / (value(MONTHS) - 1));
const yLog = v => mix(PLOT.y0, PLOT.y1, Math.log2(v) / Math.log2(value(MONTHS)));

export default {
  id: 'curve',
  title: '真实的曲线',
  bg: '#0a0c11',
  transition: 'dissolve',
  post: { bloom: 0.55, vignette: 0.3 },
  beats: [
    { dur: 1.4, notes: '先把坐标轴画出来。这是示例数据：每七个月翻一番。', sfx: 'tick' },
    { dur: 2.6, notes: '曲线前五年几乎贴着地面，最后两年突然竖起来。', sfx: [{ name: 'riser', dur: 2.4 }, { name: 'thud', at: 2.5 }] },
    { dur: 1.8, notes: '换成对数坐标，它其实是一条直线。增长的速度从来没变过。', sfx: 'whoosh' },
  ],
  create(ctx) {
    const axisX = ctx.line([[PLOT.x0, PLOT.y0], [PLOT.x1 + 40, PLOT.y0]], { width: 2, color: '#5b6372', progress: 0 });
    const axisY = ctx.line([[PLOT.x0, PLOT.y0], [PLOT.x0, PLOT.y1 + 40]], { width: 2, color: '#5b6372', progress: 0 });
    const grid = [1, 2, 3, 4, 5, 6].map(i => ctx.line([[xOf(i * 12), PLOT.y0], [xOf(i * 12), PLOT.y1]], { width: 1, color: '#262b35', dash: [6, 8], progress: 0 }));
    const years = [0, 1, 2, 3, 4, 5, 6, 7].map(i => ctx.text(`第 ${i} 年`, { size: 22, color: '#7d8595', align: 'center', x: xOf(i * 12), y: PLOT.y0 - 22, reveal: 'fade' }));

    const title = ctx.text('一条指数曲线', { size: 56, weight: 600, x: PLOT.x0, y: 470, reveal: 'rise' });
    const caption = ctx.text('换成对数坐标：其实是一条[[直线]]', { size: 34, color: '#aab2c0', accent: '#ffb35c', x: PLOT.x0, y: 395, reveal: 'wipe' });
    const tag = ctx.text('示例数据', { size: 20, color: '#5b6372', x: PLOT.x1, y: 470, align: 'right' });

    const pts = t => Array.from({ length: 160 }, (_, i) => { const m = (i / 159) * MONTHS; return [xOf(m), mix(yLin(value(m)), yLog(value(m)), t)]; });
    const curve = ctx.line(pts(0), { width: 5, color: '#ffb35c', glow: 0.9, boost: 1.6, progress: 0 });
    const head = ctx.circle({ r: 9, fill: '#fff4e6', glow: 1.2, glowR: 18 });
    const counter = ctx.text('×1', { size: 72, weight: 700, color: '#ffb35c', x: PLOT.x0 + 48, y: PLOT.y1 - 10 });
    let shown = '';

    return {
      update(s) {
        axisX.progress = s.k(0, 0, 0.7, ease.outCubic);
        axisY.progress = s.k(0, 0.15, 0.85, ease.outCubic);
        grid.forEach((g, i) => { g.progress = s.k(0, 0.3 + i * 0.08, 0.7 + i * 0.05); });
        years.forEach((y, i) => { y.reveal = s.k(0, 0.4 + i * 0.06, 0.7 + i * 0.04); });
        title.reveal = s.k(0, 0, 0.6, ease.linear);

        const draw = s.k(1, 0, 1, ease.inOutSine);
        const log = s.k(2, 0, 1, ease.inOutCubic);
        curve.setPoints(pts(log));
        curve.progress = draw;
        const [hx, hy] = curve.pointAt(draw);
        head.x = hx; head.y = hy; head.alpha = s.on(1) ? 1 : 0;

        const v = Math.round(value(draw * MONTHS));
        const label = `×${v.toLocaleString('en-US')}`;
        if (label !== shown) { counter.set(label); shown = label; }   // re-rasterise only when it changes
        counter.alpha = s.k(1, 0, 0.15);

        caption.reveal = s.k(2, 0.3, 1, ease.linear);
        tag.alpha = s.k(0, 0.5, 1);
      },
    };
  },
};
