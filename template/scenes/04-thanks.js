// Light closing scene: warm paper, ink text wiped in, a hand-drawn underline. Tone mapping turns off
// automatically for light backgrounds so the paper stays paper-white.
import { ease } from '@engine';

export default {
  id: 'thanks',
  title: '各位有什么问题吗？',
  bg: '#f3efe6',
  transition: 'flash',
  ambient: 'room',
  post: { bloom: 0, grain: 0.05, vignette: 0.12 },
  beats: [
    { dur: 1.6, notes: '谢谢大家。', sfx: { name: 'bell', freq: 523 } },
    { dur: 1.4, notes: '接下来是提问时间。', sfx: 'pluck' },
  ],
  create(ctx) {
    ctx.background(/* glsl */ `
      uniform vec3 uPaper;
      void main(){
        vec2 p = vP;
        float fib = fbm(p * vec2(.012, .05)) * .5 + fbm(p * .08) * .5;   // paper fibres
        float spot = fbm(p * .004 + 3.1);
        vec3 c = uPaper * (.955 + .05 * fib) * (.97 + .05 * spot);
        gl_FragColor = vec4(c, 1.);
      }`, { uPaper: '#f3efe6' });

    const big = ctx.text('谢谢', { size: 220, weight: 700, color: '#1b1a17', align: 'center', valign: 'middle', y: 60, reveal: 'wipe' });
    const q = ctx.text('各位有什么问题吗？', { size: 48, color: '#5a554b', align: 'center', valign: 'middle', y: -130, reveal: 'rise' });
    const wobble = Array.from({ length: 60 }, (_, i) => { const x = -230 + (i / 59) * 460; return [x, -88 + Math.sin(i * 0.55) * 3 + Math.sin(i * 0.17) * 4]; });
    const underline = ctx.line(wobble, { width: 7, color: '#d9532b', progress: 0 });

    return {
      update(s) {
        big.reveal = s.k(0, 0, 0.75, ease.linear);
        underline.progress = s.k(0, 0.55, 1, ease.outCubic);
        q.reveal = s.k(1, 0, 1, ease.linear);
      },
    };
  },
};
