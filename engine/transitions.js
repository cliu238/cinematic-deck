// Scene-to-scene transitions. Each mixes two finished (post-processed, sRGB) frames:
// tA = outgoing, tB = incoming, p = 0..1 linear progress, uAspect = width/height.
// Add your own by passing { name: { dur, frag, uniforms } } to runDeck({ transitions }).
export const TRANSITIONS = {
  fade: {
    dur: 0.8,
    frag: /* glsl */ `uniform sampler2D tA, tB; uniform float p, uAspect;
void main(){ gl_FragColor = mix(texture(tA, vUv), texture(tB, vUv), smoothstep(0., 1., p)); }`,
  },
  // Noise dissolve with a warm burning rim.
  dissolve: {
    dur: 1.3,
    uniforms: { uEdge: [1.0, 0.72, 0.45] },
    frag: /* glsl */ `uniform sampler2D tA, tB; uniform float p, uAspect; uniform vec3 uEdge;
void main(){
  vec2 q = vUv * vec2(uAspect, 1.) * 2.6;
  float n = fbm(q) * .85 + hash12(gl_FragCoord.xy) * .02 + vUv.x * .12;
  float e = mix(-.1, 1.12, p);
  float m = smoothstep(e - .03, e + .03, n);
  vec3 c = mix(texture(tB, vUv).rgb, texture(tA, vUv).rgb, m);
  float rim = (1. - smoothstep(0., .045, abs(n - e))) * step(.001, p) * step(p, .999);
  gl_FragColor = vec4(c + uEdge * rim * .9, 1.);
}`,
  },
  // Soft diagonal wipe with a thin light bar on the edge.
  wipe: {
    dur: 1.0,
    frag: /* glsl */ `uniform sampler2D tA, tB; uniform float p, uAspect;
void main(){
  vec2 dir = normalize(vec2(1., .18));
  vec2 q = (vUv - .5) * vec2(uAspect, 1.);
  float span = dot(vec2(uAspect, 1.) * .5, abs(dir));
  float x = dot(q, dir) / span * .5 + .5;
  float e = mix(-.06, 1.06, p < .5 ? 4. * p * p * p : 1. - pow(-2. * p + 2., 3.) / 2.);
  float m = smoothstep(e - .012, e + .012, x);
  vec3 c = mix(texture(tB, vUv).rgb, texture(tA, vUv).rgb, m);
  c += vec3(1.) * exp(-abs(x - e) * 160.) * .55 * step(.001, p) * step(p, .999);
  gl_FragColor = vec4(c, 1.);
}`,
  },
  // Fly through: outgoing frame zooms past with radial blur, incoming settles from slightly close.
  zoom: {
    dur: 1.1,
    frag: /* glsl */ `uniform sampler2D tA, tB; uniform float p, uAspect;
vec3 zs(sampler2D t, vec2 uv, float s, float blur){
  vec3 acc = vec3(0.);
  for (int i = 0; i < 10; i++) { float k = float(i) / 9.; vec2 u = .5 + (uv - .5) / (s * (1. + blur * k)); acc += texture(t, clamp(u, 0., 1.)).rgb; }
  return acc / 10.;
}
void main(){
  float e = p * p * (3. - 2. * p);
  vec3 a = zs(tA, vUv, 1. + e * 2.6, e * .3);
  vec3 b = zs(tB, vUv, 1. + (1. - e) * .45, (1. - e) * .18);
  gl_FragColor = vec4(mix(a, b, smoothstep(.32, .72, p)), 1.);
}`,
  },
  // Burn to white, then reveal.
  flash: {
    dur: 0.9,
    frag: /* glsl */ `uniform sampler2D tA, tB; uniform float p, uAspect;
void main(){
  vec3 a = texture(tA, vUv).rgb, b = texture(tB, vUv).rgb;
  float k1 = smoothstep(0., .5, p), k2 = smoothstep(.5, 1., p);
  vec3 c = p < .5 ? mix(a, vec3(1.), k1 * k1) : mix(vec3(1.), b, 1. - (1. - k2) * (1. - k2));
  gl_FragColor = vec4(c, 1.);
}`,
  },
  // Horizontal push, outgoing frame darkens as it leaves.
  push: {
    dur: 0.9,
    frag: /* glsl */ `uniform sampler2D tA, tB; uniform float p, uAspect;
void main(){
  float e = p < .5 ? 4. * p * p * p : 1. - pow(-2. * p + 2., 3.) / 2.;
  vec2 ua = vUv + vec2(e, 0.), ub = vUv - vec2(1. - e, 0.);
  vec3 c = ua.x < 1. ? texture(tA, ua).rgb * (1. - .45 * e) : texture(tB, ub).rgb;
  c *= 1. - .35 * exp(-abs(ua.x - 1.) * 60.) * step(.001, p) * step(p, .999);
  gl_FragColor = vec4(c, 1.);
}`,
  },
};
