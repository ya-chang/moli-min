// src/renderer/anim/edgeGlow.ts
// p25 苹果跑马灯边缘光 —— 完整移植 edge-glow.frag（63 行）。
// 源码依据：
//   p25/苹果跑马灯_边缘光实验台/edge-glow.frag:1-64（perim/pal/四层高斯/波前/ripple）
//   p25/苹果跑马灯_边缘光实验台/index.html:167-172(PALS)、175-177(DPR≤2/premultipliedAlpha:true)、203-229(uniforms)

export const EDGE_VERT = `attribute vec2 a; varying vec2 vUv; void main(){ vUv = vec2(a.x*.5+.5, .5-a.y*.5); gl_Position = vec4(a,0.,1.); }`

/** edge-glow.frag:11-63 原文（uniform 名/公式保持不变） */
export const EDGE_FRAG = `
precision highp float;
#define PI 3.14159265
uniform vec2 uRes; uniform vec4 uRect; uniform float uRad; uniform vec3 uPal[6];
uniform vec4 uA; uniform vec4 uB; uniform vec4 uC;
uniform vec4 uW; uniform vec4 uSig; uniform vec2 uD; varying vec2 vUv;
float sdRB(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return min(max(q.x,q.y),0.) + length(max(q,0.)) - r; }
/* arc-length coordinate of the nearest boundary point, clockwise from top centre */
float perim(vec2 q, vec2 b, float r, out float L){
  vec2 c = b - r; float qa = PI*.5*r; L = 4.*c.x + 4.*c.y + 4.*qa;
  vec2 k = clamp(q, -c, c); vec2 d = q - k;
  if(length(d) < 1e-3){ vec2 m = c - abs(q); if(m.x < m.y) d = vec2(sign(q.x), 0.); else d = vec2(0., sign(q.y)); k = q; if(m.x < m.y) k.x = sign(q.x)*c.x; else k.y = sign(q.y)*c.y; }
  float a = atan(d.y, d.x);
  bool L_ = k.x <= -c.x + .01, R_ = k.x >= c.x - .01, T_ = k.y <= -c.y + .01, B_ = k.y >= c.y - .01;
  if(T_ && R_ && d.x > 0. && d.y < 0.) return c.x + r*(a + PI*.5);
  if(B_ && R_ && d.x > 0. && d.y > 0.) return c.x + qa + 2.*c.y + r*a;
  if(B_ && L_ && d.x < 0. && d.y > 0.) return 3.*c.x + 2.*qa + 2.*c.y + r*(a - PI*.5);
  if(T_ && L_ && d.x < 0. && d.y < 0.) return 3.*c.x + 3.*qa + 4.*c.y + r*(a + PI);
  if(abs(d.y) >= abs(d.x)){ if(d.y < 0.) return k.x < 0. ? L + k.x : k.x; return c.x + 2.*qa + 2.*c.y + (c.x - k.x); }
  if(d.x > 0.) return c.x + qa + (k.y + c.y);
  return 3.*c.x + 3.*qa + 2.*c.y + (c.y - k.y);
}
vec3 pal(float u){ u = fract(u)*6.; vec3 c = uPal[0];
  for(int i=0;i<6;i++){ float fi = float(i); if(u >= fi && u < fi+1.){ int j = i+1; vec3 a = uPal[i]; vec3 b = uPal[0];
    for(int k=0;k<6;k++){ if(k==j) b = uPal[k]; } float t = smoothstep(0.,1.,u-fi); c = mix(a,b,t); } }
  return c; }
void main(){
  vec2 p = vUv*uRes; vec2 q = p - uRect.xy; vec2 b = uRect.zw;
  float d = sdRB(q, b, uRad); float e = -d - uD.x;
  float L; float s = perim(q, b, uRad, L);
  float u = s / L;
  float t = uA.x;
  float n = .5*sin(2.*PI*(3.*u) + 1.7*t) + .35*sin(2.*PI*(5.*u) - 1.1*t + 1.3) + .25*sin(2.*PI*(8.*u) + 2.3*t + 4.);
  float lv = uB.y; float nz = 1. + uB.w*.45*n;
  float grow = (1. + .9*lv) * (1. + uB.w*.25*n);
  float core = exp(-pow(max(e, 0.)/(uSig.x*grow), 2.)) * step(-1.5, e);
  float h1 = exp(-pow(max(e,0.)/(uSig.y*grow), 2.)), h2 = exp(-pow(max(e,0.)/(uSig.z*grow), 2.)), h3 = exp(-pow(max(e,0.)/(uSig.w*grow), 1.4));
  float I = (uW.x*core + uW.y*h1 + uW.z*h2 + uW.w*h3) * nz * (1. + .6*lv);
  if(uC.x > .5){ float y = b.y - q.y; float ax = abs(q.x)/b.x; I = (1.15*exp(-pow(y/(uSig.z*2.2*grow),1.2)) + .6*exp(-pow(y/(uSig.y*grow),2.))) * (1. - .35*ax*ax) * nz; }
  float ds = abs(s - uA.w); ds = min(ds, L - ds);
  float R = uA.z; float mask = 1. - smoothstep(R - 90., R, ds);
  float front = exp(-pow((R - ds)/70., 2.)) * step(ds, R + 30.) * step(R, L*.5 + 140.);
  vec3 col = mix(vec3(1.), pal(u - t*uA.y), uB.z);
  vec3 C = col * I * mask + vec3(1.,.98,.95) * uB.x * front * (core*1.4 + h1*.9 + h2*.35);
  float A = clamp(I*mask + uB.x*front*(core + h1*.6), 0., 1.);
  if(uC.z > .001){ vec2 cc = b - uRad; vec2 o = vec2(b.x, uA.w - cc.x - uRad*PI*.5 - cc.y); o = clamp(o, -b, b); float rr = length(q - o); float ringR = R*1.1; float rg = exp(-pow((rr - ringR)/26., 2.)) * uC.z * (1. - smoothstep(0., 1.4*max(b.x,b.y), ringR)); C += vec3(1.,.96,.92)*rg*.55; A = clamp(A + rg*.45, 0., 1.); }
  if(uC.y > .5 && uC.y < 1.5){ float band = .5 + .5*cos(ds/38.); float near = exp(-pow(max(e,0.)/10.,2.)) * step(-1.5,e); float g = mix(.25, 1., 1. - clamp(ds/(L*.5),0.,1.)); C = vec3(g)*near*(.55+.45*band); A = near; }
  if(uC.y > 1.5){ float near = exp(-pow(max(e,0.)/10.,2.)) * step(-1.5,e); C = pal(u)*near; A = near; }
  C = mix(C, vec3(A), uD.y);
  float inside = 1. - smoothstep(-1., 1., d);
  A *= inside * uC.w; C *= inside * uC.w;
  gl_FragColor = vec4(min(C, vec3(A)), A);
}
`

/** p25/index.html:167-172 —— 首尾相接的 6 色调色板 */
export const EDGE_PALS: Record<string, string[]> = {
  apple: ['#FF6B8B', '#FFB36B', '#FFE08A', '#7FD6FF', '#8C8CFF', '#D27BFF'],
  warm: ['#FF7A59', '#FFB04D', '#FFD86B', '#FF8FA3', '#FF6B8B', '#FFC27A'],
  cool: ['#5EE7FF', '#7FD6FF', '#8C8CFF', '#B5A8FF', '#6BFFD0', '#9AF0FF'],
  mono: ['#FFFFFF', '#F4F1EA', '#FFFFFF', '#EDEBE5', '#FFFFFF', '#F4F1EA']
}

export function hexToRgb(hex: string): number[] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
}

export function paletteFloats(name: keyof typeof EDGE_PALS | string): Float32Array {
  const pal = EDGE_PALS[name] ?? EDGE_PALS.apple
  return new Float32Array(pal.flatMap(hexToRgb))
}

/** p25/index.html:220 —— 四层权重（细线 + 3 层光晕），gain 统一缩放 */
export function layerWeights(layerCount: number, gain = 1): number[] {
  return [1, layerCount > 1 ? 0.75 : 0, layerCount > 2 ? 0.5 : 0, layerCount > 3 ? 0.32 : 0]
    .map((x) => x * gain)
}

/** p25/index.html:203 —— 周长 L = 2(w−2r)+2(h−2r)+2πr */
export function perimeter(w: number, h: number, r: number): number {
  return 2 * (w - 2 * r) + 2 * (h - 2 * r) + 2 * Math.PI * r
}
