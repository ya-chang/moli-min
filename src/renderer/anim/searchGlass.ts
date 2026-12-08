// src/renderer/anim/searchGlass.ts
// p16 液态玻璃搜索框 —— 从 9908 行内联引擎中按 shader 分层裁剪出的可维护模块。
// 源码依据（液态玻璃搜索框_加背景版.html）：
//   24 行：<liquid-glass-search placeholder hint dpr="1.5">
//   8296-8438 行：FRAG（背景 + sdRoundBox + sdfUnion + 折射/高光/edge_bleed）
//   8439-8441 行：VERT（gl_VertexID 全屏三角）
//   8442-8466 行：Spring(om=11, ze=0.72) + EDGE=26 / R=34 / DEFAULT_PARAMS
//   8509-8537 行：dpr setter / resize / _applySize（dpr 上限由调用方 clamp 到 2）
//   8557-8560 行：uniform 列表

/** p16:8442-8463 —— 搜索胶囊专用弹簧（om/ze 形式，区别于全局 k/c Spring） */
export class CapsuleSpring {
  x: number
  v: number
  t: number
  om: number
  ze: number

  constructor(v: number, om = 11, ze = 0.72) {
    this.x = v
    this.v = 0
    this.t = v
    this.om = om
    this.ze = ze
  }

  set(om: number, ze: number): this {
    this.om = om
    this.ze = ze
    return this
  }

  to(t: number): this {
    this.t = t
    return this
  }

  step(dt: number): number {
    this.v += (this.om * this.om * (this.t - this.x) - 2 * this.ze * this.om * this.v) * dt
    this.x += this.v * dt
    return this.x
  }

  get idle(): boolean {
    return Math.abs(this.x - this.t) < 0.05 && Math.abs(this.v) < 0.05
  }
}

/** p16:8464-8466 —— 顶部黑边高度 / 胶囊圆角 / 默认折射参数 */
export const SEARCH_EDGE = 26
export const SEARCH_R = 34
export const SEARCH_DEFAULT = {
  k: 64, height: 18, refract: 14, hl: 1.5, ab: 0.12, cont: 0.5, om: 11, ze: 0.72
}

/** p16:8439-8441 —— WebGL2 全屏三角顶点着色器 */
export const SEARCH_VERT = `#version 300 es
void main(){ vec2 v = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(v*2.0-1.0, 0.0, 1.0); }`

/** p16:8296-8438 —— 玻璃胶囊片元着色器（注释译为中文，公式逐行保留） */
export const SEARCH_FRAG = `#version 300 es
precision highp float;
uniform vec2  uRes;
uniform vec4  uBlob;   // cx, cy, halfX, halfY（px，y 向下）
uniform float uEdge;   // 顶部黑边高度
uniform float uK;      // 融合半径
uniform float uHeight, uRefract, uHlAmt, uAb, uDpr, uCont;
uniform float uDark;   // 液滴材质 1=贴边黑玻璃 0=落地浅磨砂
uniform float uValid;
out vec4 outColor;

// 背景：程序化墙面（无外部图片），亮度用于 edge_bleed
vec3 bgcol(vec2 p, float blurR){
  vec2 st = p / uRes.y;
  vec2 g  = fract(st * 6.0) - 0.5;
  float street = smoothstep(0.43, 0.455, max(abs(g.x), abs(g.y)));
  vec3 c = mix(vec3(0.90, 0.885, 0.85), vec3(0.985, 0.975, 0.96), street);
  c = mix(c, vec3(0.78, 0.88, 0.71), 1.0 - smoothstep(0.10, 0.30, length(st - vec2(0.33, 0.62))));
  c = mix(c, vec3(0.69, 0.83, 0.93), 1.0 - smoothstep(0.15, 0.42, length(st - vec2(1.55, 0.40))));
  for (int i = 0; i < 6; i++) {
    vec2 q = vec2(0.21 + 0.27 * float(i), fract(0.37 + 0.61 * float(i)) * 0.8 + 0.12);
    float d = length(st - q) * uRes.y;
    c = mix(c, vec3(0.95, 0.45, 0.25), 1.0 - smoothstep(7.0, 9.0, d));
    c = mix(c, vec3(1.0), 1.0 - smoothstep(2.5, 4.0, d));
  }
  c *= 1.0 - 0.10 * st.y / (uRes.x / uRes.y);
  return c;
}

// 圆角矩形 SDF + 解析梯度（p16:8337-8346）
vec4 sdRoundBox(vec2 p, vec2 c, vec2 b, float r){
  vec2 lp = p - c;
  vec2 q  = abs(lp) - b + r;
  vec2 mq = max(q, vec2(0.0));
  float dOut = length(mq);
  float d = dOut + min(max(q.x, q.y), 0.0) - r;
  vec2 grad = (dOut > 1e-4) ? (mq / dOut) * sign(lp)
            : ((q.x > q.y) ? vec2(sign(lp.x), 0.0) : vec2(0.0, sign(lp.y)));
  return vec4(d, grad, 1.0);
}

// 梯度感知 smooth min（p16:8350-8357）
vec4 sdfUnion(vec4 a, vec4 b, float k){
  if (b.w == 0.0) b = vec4(10000.0, 0.0, 0.0, 0.0);
  float kEff = k * clamp(0.5 - 0.5 * dot(a.yz, b.yz), 0.0, 1.0) + 1e-4;
  float h = clamp(0.5 + 0.5 * (b.x - a.x) / kEff, 0.0, 1.0);
  float d = mix(b.x, a.x, h) - kEff * h * (1.0 - h);
  vec2  g = mix(b.yz, a.yz, h);
  return vec4(d, normalize(g + vec2(1e-5)), 1.0);
}

void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec4 bar  = vec4(p.y - uEdge, 0.0, 1.0, 1.0);
  vec4 blob = sdRoundBox(p, uBlob.xy, uBlob.zw, min(uBlob.z, uBlob.w));
  blob.w = uValid;
  vec4 s = sdfUnion(bar, blob, uK);
  float d = s.x;  vec2 g = s.yz;

  float sh = (d > 0.0) ? exp(-d / 30.0) * 0.22 : 0.0;
  vec3 col = bgcol(p) * (1.0 - sh);

  float wb = uValid * clamp(0.5 + 0.5 * (bar.x - blob.x) / 24.0, 0.0, 1.0);
  float darkAmt = mix(1.0, uDark, wb);

  vec2 lp = p - uBlob.xy;
  vec2 radial = normalize(vec2(lp.x, uBlob.z * lp.y / max(uBlob.w, 0.001)) + 1e-5);
  vec2 gr = normalize(mix(g, radial, 0.08 * wb));

  float t   = clamp(-d / uHeight, 0.0, 1.0);
  float mag = 1.0 - sqrt(max(1.0 - (1.0 - t) * (1.0 - t), 0.0));
  vec2  dsp = -uRefract * mag * gr;
  vec3 sharp;
  sharp.r = bgcol(p + dsp * (1.0 - uAb)).r;
  sharp.g = bgcol(p + dsp).g;
  sharp.b = bgcol(p + dsp * (1.0 + uAb)).b;
  float br = mix(14.0, 60.0, clamp(-d / (50.0 * uDpr), 0.0, 1.0)) * uDpr;
  vec3 soft = bgcol(p + dsp) * 0.2;
  for (int i = 0; i < 8; i++) {
    float a = 0.7854 * float(i);
    soft += bgcol(p + dsp + vec2(cos(a), sin(a)) * br * 0.7) * 0.1;
  }
  float deep = clamp(-d / (40.0 * uDpr), 0.0, 1.0);
  vec3 refr = mix(sharp, soft, deep);

  float ny = (p.y - uBlob.y) / max(uBlob.w, 1.0);
  float m  = clamp(0.20 + 0.40 * ny, 0.0, 1.0);
  float crush = mix(1.0, m, uCont * wb);
  refr = refr * crush + vec3(0.008, 0.010, 0.014) * uCont * wb;

  float xb  = clamp(-d / (10.0 * uDpr), 0.0, 1.0);
  float dbl = 24.0 * uDpr * (1.0 - sqrt(xb * (2.0 - xb)));
  vec3 bleed = bgcol(p + gr * dbl);
  float wbd  = clamp((d + 26.0 * uDpr) / (20.0 * uDpr), 0.0, 1.0);
  float blum = dot(bleed, vec3(0.2125, 0.7154, 0.0721));
  float bm   = pow(clamp(blum * 1.2, 0.0, 1.0), 2.0) * wbd;
  refr = mix(refr, bleed, bm * bm * 0.85);

  vec3 glass = mix(refr, refr * 0.10 + vec3(0.016), darkAmt);

  float qd  = -d;
  float hw  = 2.2 * uDpr;
  float aaq = max(fwidth(qd), 1e-3);
  float band = (1.0 - clamp(qd / hw, 0.0, 1.0))
             * clamp(qd / aaq + 0.5, 0.0, 1.0)
             * clamp((hw - qd) / aaq + 0.5, 0.0, 1.0);
  vec2 kdir = vec2(0.7071, 0.7071);
  float key  = band * clamp((dot(kdir, gr) - 0.52) / 0.48, 0.0, 1.0);
  float fill = band * clamp((dot(-kdir, gr) - 0.52) / 0.48, 0.0, 1.0);
  key  = key  / (1.0 + (1.0 - key)  * 8.0);
  fill = fill / (1.0 + (1.0 - fill) * 8.0);
  glass += (key + fill) * uHlAmt * mix(1.0, 0.4, darkAmt);

  float aaw = max(fwidth(d), 1e-3);
  col = mix(col, glass, smoothstep(aaw, -aaw, d));
  outColor = vec4(col, 1.0);
}`

/** p16:8557 —— 搜索胶囊 uniform 名（用于 getUniformLocation） */
export const SEARCH_UNIFORMS = [
  'uRes', 'uBlob', 'uEdge', 'uK', 'uHeight', 'uRefract', 'uHlAmt', 'uAb',
  'uDpr', 'uDark', 'uCont', 'uValid'
] as const
