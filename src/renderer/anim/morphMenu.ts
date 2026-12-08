// src/renderer/anim/morphMenu.ts
// p14 液态玻璃形变菜单 —— openGeo/closeGeo 分段帧几何 + WebGL glass() shader。
// 源码依据：
//   液态玻璃形变菜单实验台.html:81-126（几何常量/分段帧/spring）
//   液态玻璃形变菜单实验台.html:145-168（WebGL glass() / sdRB / smin）
//   片段/平滑最小值融合.glsl:12-16（smin 多项式版）
//   片段/弹簧形变与模糊过渡.js:4-32（spring / morphRect / flyStretch / contentStyle）

import { clamp, ease, easeOut, mix } from './spring'

export interface MorphSettings {
  merge: boolean
  morph: boolean
  content: boolean
  slow: boolean
  k: number
  stiff: number
  damp: number
  stretch: number
  blur: number
}

export const MORPH_DEFAULT: MorphSettings = {
  merge: true, morph: true, content: true, slow: false,
  k: 40, stiff: 190, damp: 15, stretch: 0.28, blur: 12
}

export interface RoundRect {
  x: number
  y: number
  w: number
  h: number
  r: number
}

export interface MorphFrame {
  d: RoundRect | null
  blur: number
  o: number
  sq: number
  more: number
}

// p14:81-83 —— 设计空间 960×600 的锚点
const BY = 110
const MORE = { x: 620, y: 110 }
const MX = 560
const MY = 360
const MW = 320
const MH = 270
const MR = 40

const circ = (x: number, y: number, d: number): RoundRect => ({ x, y, w: d, h: d, r: d / 2 })

/** p14:92-97 —— 阻尼弹簧 0→1，t 为帧（30fps）；片段版用 s=t/30 */
export function springFrame(t: number, k: number, c: number): number {
  if (t <= 0) return 0
  const s = t / 30
  const w0 = Math.sqrt(k)
  const z = c / (2 * w0)
  if (z < 1) {
    const wd = w0 * Math.sqrt(1 - z * z)
    return 1 - Math.exp(-z * w0 * s) * (Math.cos(wd * s) + ((z * w0) / wd) * Math.sin(wd * s))
  }
  return 1 - Math.exp(-w0 * s) * (1 + w0 * s)
}

/** p14:100-116 —— open: bulge 0–7, thin 7–14, fly 14–26, bloom 26+ */
export function openGeo(t: number, S: MorphSettings = MORPH_DEFAULT): MorphFrame {
  if (t < 0) return { d: null, blur: 0, o: 0, sq: 0, more: 1 }
  let d: RoundRect
  let tt = t
  const st = S.morph ? S.stretch : 0
  if (!S.merge && tt < 14) tt = 14

  if (tt < 7) {
    const e = ease(tt, 0, 7)
    d = circ(MORE.x, BY + mix(20, 46, e), mix(8, 58, e))
  } else if (tt < 14) {
    const e = Math.pow(clamp((tt - 7) / (14 - 7), 0, 1), 1.5)
    const w = mix(58, 44, e)
    const h = mix(58, 70, e)
    d = { x: MORE.x, y: mix(BY + 46, BY + 128, e), w, h, r: w / 2 }
  } else if (tt < 26) {
    const e = easeOut(tt, 14, 26)
    const s = 1 + st * Math.sin(Math.PI * clamp((tt - 14) / (26 - 14), 0, 1))
    const w = mix(S.merge ? 44 : 20, 150, e) / Math.sqrt(s)
    const h = mix(S.merge ? 70 : 20, 150, e) * s
    d = {
      x: mix(MORE.x, MX, e),
      y: mix(BY + (S.merge ? 128 : 0), MY - 45, e),
      w, h, r: Math.min(w, h) / 2
    }
  } else {
    const s = S.morph ? springFrame(tt - 26, S.stiff, S.damp) : clamp((tt - 26) / (40 - 26), 0, 1)
    d = {
      x: MX, y: mix(MY - 45, MY, s),
      w: mix(150, MW, s), h: mix(150, MH, s),
      r: Math.max(14, mix(75, MR, s))
    }
  }

  // p14:115 —— 最后 30% 才清模糊；片段 contentStyle((done-0.7)/0.3)
  const contentDone = clamp((t - 26) / (42 - 26), 0, 1)
  const blur = S.content ? mix(S.blur, 0, ease(contentDone, 0, 1)) : 0
  return { d, blur, o: ease(t, 9, 20), sq: 0, more: 1 - ease(t, 0, 8) }
}

/** p14:118-126 —— close: shrink 0–10, fly back 10–20, merge 20–30 */
export function closeGeo(t: number, S: MorphSettings = MORPH_DEFAULT): MorphFrame {
  let d: RoundRect | null = null
  const st = S.morph ? S.stretch * 0.9 : 0

  if (t < 10) {
    const e = ease(t, 0, 10)
    d = { x: MX, y: mix(MY, MY - 45, e), w: mix(MW, 150, e), h: mix(MH, 150, e), r: mix(MR, 75, e) }
  } else if (t < 20) {
    const e = ease(t, 10, 20)
    const s = 1 + st * Math.sin(Math.PI * e)
    const w = mix(150, 52, e) / Math.sqrt(s)
    const h = mix(150, 52, e) * s
    d = { x: mix(MX, MORE.x, e), y: mix(MY - 45, BY + (S.merge ? 96 : 0), e), w, h, r: Math.min(w, h) / 2 }
  } else if (t < 30 && S.merge) {
    const e = ease(t, 20, 30)
    d = circ(MORE.x, mix(BY + 96, BY + 6, e), mix(52, 4, e))
  }

  const sq = S.merge && S.morph && t > 24 ? 0.07 * Math.sin((t - 24) * 0.75) * Math.exp(-(t - 24) / 9) : 0
  const blur = S.content ? S.blur * ease(t, 0, 8) : 0
  return { d, blur, o: 1 - ease(t, 8, 16), sq, more: ease(t, S.merge ? 22 : 16, S.merge ? 32 : 24) }
}

/** p14:149-168 —— WebGL1 glass()：SDF 圆角矩形 + smooth-min 融合 + 边缘折射 */
export const MORPH_VS = `
attribute vec2 a; varying vec2 v;
void main(){ v = vec2(a.x*.5+.5, .5-a.y*.5); gl_Position = vec4(a,0.,1.); }
`

export const MORPH_FS = `
precision highp float;
uniform sampler2D T; uniform vec2 R; uniform int N;
uniform vec4 B[4]; uniform vec4 P[4]; uniform float K; varying vec2 v;
float sdRB(vec2 p, vec2 b, float r){
  r = min(r, min(b.x,b.y)); vec2 q = abs(p)-b+r;
  return min(max(q.x,q.y),0.) + length(max(q,0.)) - r;
}
float smin(float a, float b, float k){
  if(k <= .01) return min(a,b);
  float h = clamp(.5+.5*(b-a)/k, 0., 1.);
  return mix(b,a,h) - k*h*(1.-h);
}
float scene(vec2 p, float L){
  float d = 1e5;
  for(int i=0;i<4;i++){
    if(i>=N) break;
    if(abs(P[i].y-L)>.5) continue;
    d = smin(d, sdRB(p-B[i].xy, B[i].zw, P[i].x), K);
  }
  return d;
}
vec3 tap(vec2 px, vec2 ca){
  vec2 u = px/R, c = ca/R;
  return vec3(
    texture2D(T, clamp(u+c,.001,.999)).r,
    texture2D(T, clamp(u,.001,.999)).g,
    texture2D(T, clamp(u-c,.001,.999)).b);
}
vec4 glass(vec2 p, float L){
  float d = scene(p, L); if(d > 3.) return vec4(0.);
  float e = 1.;
  vec2 g = normalize(vec2(
    scene(p+vec2(e,0.),L)-scene(p-vec2(e,0.),L),
    scene(p+vec2(0.,e),L)-scene(p-vec2(0.,e),L)) + 1e-6);
  float t = clamp(-d/44., 0., 1.);
  float k = pow(1. - pow(t, .3), 2.);
  vec2 bp = p - g*k*30.; vec2 ca = -g*k*6.;
  vec3 s = (tap(bp,ca)+tap(bp+vec2(1.,0.),ca)+tap(bp-vec2(1.,0.),ca)
           +tap(bp+vec2(0.,1.),ca)+tap(bp-vec2(0.,1.),ca)) / 5.;
  vec3 col = s*1.06 + vec3(.03,.026,.02);
  col = mix(col, vec3(1.,.985,.96), .06);
  float rim = 1. - smoothstep(0., 5., -d);
  vec2 Ld = vec2(cos(-2.2), sin(-2.2));
  col += .45*rim*pow(max(dot(g,Ld),0.),2.) + .2*rim*pow(max(dot(g,-Ld),0.),3.);
  float line = 1. - smoothstep(0., 1.4, abs(d));
  col = mix(col, vec3(1.), line*.7);
  return vec4(col, max(1. - smoothstep(-.8,.8,d), line*.7));
}
void main(){
  vec2 p = v*R; vec3 c = texture2D(T, v).rgb;
  vec4 a = glass(p,0.); c = mix(c,a.rgb,a.a);
  vec4 b = glass(p,1.); c = mix(c,b.rgb,b.a);
  gl_FragColor = vec4(c,1.);
}
`

/** 把 RoundRect 打包成 p14:202-203 的 B/P uniform 数组 */
export function packShapes(shapes: Array<{ rect: RoundRect; layer: number }>): {
  B: Float32Array
  P: Float32Array
} {
  const B = new Float32Array(4 * 4)
  const P = new Float32Array(4 * 4)
  shapes.slice(0, 4).forEach((s, i) => {
    B.set([s.rect.x, s.rect.y, s.rect.w / 2, s.rect.h / 2], i * 4)
    P.set([s.rect.r, s.layer, 0, 0], i * 4)
  })
  return { B, P }
}
