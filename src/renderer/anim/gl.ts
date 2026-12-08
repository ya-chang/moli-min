// src/renderer/anim/gl.ts
// WebGL 通用编译/链接工具；失败时返回 null，由调用方降级为 CSS 视觉，不让整个组件崩。

export interface GLProgram {
  gl: WebGLRenderingContext | WebGL2RenderingContext
  program: WebGLProgram
  u: (name: string) => WebGLUniformLocation | null
}

function compile(gl: WebGLRenderingContext | WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type)
  if (!s) return null
  gl.shaderSource(s, src)
  gl.compileShader(s)
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    console.warn('[gl] shader 编译失败:', gl.getShaderInfoLog(s))
    gl.deleteShader(s)
    return null
  }
  return s
}

/** 创建并链接程序；任一环节失败返回 null（组件走 CSS 降级）。 */
export function createProgram(
  gl: WebGLRenderingContext | WebGL2RenderingContext,
  vsSrc: string,
  fsSrc: string
): GLProgram | null {
  const vs = compile(gl, gl.VERTEX_SHADER, vsSrc)
  const fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc)
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs)
    if (fs) gl.deleteShader(fs)
    return null
  }
  const program = gl.createProgram()
  if (!program) return null
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('[gl] program 链接失败:', gl.getProgramInfoLog(program))
    gl.deleteProgram(program)
    return null
  }
  gl.useProgram(program)
  return {
    gl,
    program,
    u: (name: string) => gl.getUniformLocation(program, name)
  }
}

/** 绑定全屏 TRIANGLE_STRIP 顶点（p14/p25 通用） */
export function bindQuad(gl: WebGLRenderingContext | WebGL2RenderingContext, program: WebGLProgram, attr = 'a'): void {
  const buf = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const loc = gl.getAttribLocation(program, attr)
  if (loc >= 0) {
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
  }
}

export function dprCaps(): number {
  return Math.min(2, typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1)
}

/** jsdom 的 canvas.getContext 会打印 "Not implemented" 噪声；测试环境统一返回 null 走 CSS 降级。 */
export function isTestEnv(): boolean {
  try {
    return typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test'
  } catch {
    return false
  }
}

/** 安全取 context：测试环境或异常一律返回 null，由调用方走 CSS 降级。 */
export function safeGetContext(
  canvas: HTMLCanvasElement,
  type: string,
  attrs?: WebGLContextAttributes
): RenderingContext | null {
  if (isTestEnv()) return null
  try {
    return canvas.getContext(type as '2d', attrs as CanvasRenderingContext2DSettings)
  } catch {
    return null
  }
}
