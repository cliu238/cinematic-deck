// Title scene: a full-bleed shader light field plus a title that rises in line by line.
import { ease } from '@engine';

export default {
  id: 'open',
  title: '开场',
  bg: '#05060a',
  ambient: 'drone',
  post: { bloom: 0.7, grain: 0.04, vignette: 0.4 },
  beats: [
    { dur: 2.4, notes: '开场。标题从黑暗里浮出来，先不说话，让画面停两秒。', sfx: { name: 'shimmer', at: 0.2 } },
    { dur: 1.2, notes: '副标题出现：说清楚今天要讲什么。', sfx: 'pluck' },
  ],
  create(ctx) {
    const field = ctx.background(/* glsl */ `
      uniform float uLight;
      void main(){
        vec2 p = vP / uSize.y;                       // y in [-0.5, 0.5]
        float t = uTime * .05;
        float n = fbm(p * 2.2 + vec2(t, -t * .7));
        float n2 = fbm(p * 4.3 - vec2(t * 1.3, t));
        float band = exp(-pow((p.y + .06 - .22 * sin(p.x * 1.6 + t * 3.) - .14 * n) * 4.6, 2.));
        vec3 col = vec3(.010, .012, .020);
        col += vec3(.10, .24, .60) * band * n2 * 1.8 * uLight;
        col += vec3(.65, .30, 1.0) * pow(band, 4.) * n * 1.2 * uLight;
        gl_FragColor = vec4(col, 1.);
      }`, { uLight: 0 });

    const title = ctx.text('把演示做成一部短片', {
      size: 128, font: 'display', weight: 700, align: 'center', valign: 'middle', y: 40, reveal: 'rise', tracking: 0.02,
    });
    const sub = ctx.text('每一帧都由代码实时画出', {
      size: 40, align: 'center', valign: 'middle', y: -90, color: '#9aa4b8', tracking: 0.12, reveal: 'fade',
    });
    const rule = ctx.line([[-180, -150], [180, -150]], { width: 2, color: '#6f8cff', glow: 0.6, progress: 0 });

    return {
      update(s) {
        field.u.uLight.value = s.k(0, 0, 1, ease.outCubic);
        title.reveal = s.k(0, 0.15, 0.8, ease.linear);
        title.glow = 1 + 0.5 * s.k(0, 0.5, 1);
        sub.reveal = s.k(1);
        sub.y = -90 - 16 * (1 - s.k(1));
        rule.progress = s.k(1, 0.2, 1, ease.outExpo);
        title.y = 40 + 4 * Math.sin(s.t * 0.6);       // slow breathing, derived from time only
      },
    };
  },
};
