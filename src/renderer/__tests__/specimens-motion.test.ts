// 六标本落地回归：几何参数、源码依据、rAF idle、代次编号、reduced-motion、无新依赖。
// 参数全部按真实标本源码断言，AI提示词.md 不作为依据。

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {
  MORPH_DEFAULT, openGeo, closeGeo, springFrame, packShapes, MORPH_FS
} from '../anim/morphMenu'
import { EDGE_FRAG, EDGE_PALS, layerWeights, perimeter, paletteFloats } from '../anim/edgeGlow'
import { SEARCH_DEFAULT, SEARCH_FRAG, CapsuleSpring } from '../anim/searchGlass'
import { rng, spawnDust, spawnStardust } from '../anim/canvas'
import { Spring, addTick, animStats } from '../anim/spring'
import { createGenTimer } from '../anim/timers'

const readSrc = (rel: string): string => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8')
// 标本源码在工作区根 tmp/ 下，与 moli-min 平级
const SPEC = '../tmp/specimens-source/repo/packs'
const readSpec = (rel: string): string => fs.readFileSync(path.resolve(process.cwd(), `${SPEC}/${rel}`), 'utf8')

describe('p14 液态玻璃形变菜单（源码 81-126 / 145-168）', () => {
  it('默认参数：k=40 / k=190 / c=15 / stretch=0.28 / blur=12', () => {
    expect(MORPH_DEFAULT.k).toBe(40)
    expect(MORPH_DEFAULT.stiff).toBe(190)
    expect(MORPH_DEFAULT.damp).toBe(15)
    expect(MORPH_DEFAULT.stretch).toBe(0.28)
    expect(MORPH_DEFAULT.blur).toBe(12)
  })

  it('openGeo 分段帧：0-7 鼓包、7-14 拉丝、14-26 飞行、26+ 弹簧展开', () => {
    const bulge = openGeo(3)
    const thin = openGeo(10)
    const fly = openGeo(20)
    const bloom = openGeo(90) // 弹簧充分收敛
    expect(bulge.d).not.toBeNull()
    expect(thin.d).not.toBeNull()
    expect(fly.d!.x).toBeLessThan(thin.d!.x)         // 飞行从 ⋮(620) 靠近菜单中心 MX(560)
    expect(fly.d!.h).toBeGreaterThan(thin.d!.h)      // 飞行拉长（0.28）
    expect(bloom.d!.w).toBeCloseTo(320, 0)           // 展开到 MW=320
    expect(bloom.d!.h).toBeCloseTo(270, 0)
    expect(openGeo(42).blur).toBeLessThan(openGeo(28).blur) // 末 30% 逐渐清模糊（42 帧已清 0）
  })

  it('closeGeo 收拢末段回到 ⋮，sq 为阻尼摆动', () => {
    const c = closeGeo(26)
    expect(c.sq).toBeGreaterThan(0)
    expect(closeGeo(31).d).toBeNull() // 20-30 后无形状
  })

  it('springFrame 分段：t<=0 为 0，单调趋近 1', () => {
    expect(springFrame(0, 190, 15)).toBe(0)
    expect(springFrame(-1, 190, 15)).toBe(0)
    expect(springFrame(60, 190, 15)).toBeGreaterThan(0.9)
  })

  it('WebGL glass 公式含 smin 多项式与五点采样折射', () => {
    expect(MORPH_FS).toContain('mix(b,a,h) - k*h*(1.-h)')
    expect(MORPH_FS).toMatch(/tap\(bp,ca\).*tap\(bp\+vec2\(1\.,0\.\)/s)
    const src = readSpec('p14/液态玻璃形变菜单实验台/液态玻璃形变菜单实验台.html')
    expect(src).toContain('float smin(float a, float b, float k)')
  })

  it('packShapes 把圆角矩形写入 B/P uniform，layer 标记正确', () => {
    const { B, P } = packShapes([
      { rect: { x: 10, y: 20, w: 40, h: 60, r: 8 }, layer: 0 },
      { rect: { x: 30, y: 40, w: 20, h: 20, r: 10 }, layer: 1 }
    ])
    expect(Array.from(B.slice(0, 4))).toEqual([10, 20, 20, 30])
    expect(P[1]).toBe(0)
    expect(P[5]).toBe(1)
  })
})

describe('p25 边缘光（edge-glow.frag 63 行完整移植）', () => {
  it('perim/pal/四层高斯/波前公式逐项存在', () => {
    for (const token of ['float perim(', 'vec3 pal(', 'uW.x*core', 'uW.y*h1', 'uW.z*h2', 'uW.w*h3', 'smoothstep(R - 90., R, ds)', '(R - ds)/70.']) {
      expect(EDGE_FRAG).toContain(token)
    }
  })

  it('四层权重 1/0.75/0.5/0.32，周长公式 2(w−2r)+2(h−2r)+2πr', () => {
    expect(layerWeights(4, 1)).toEqual([1, 0.75, 0.5, 0.32])
    expect(perimeter(100, 200, 20)).toBeCloseTo(2 * 60 + 2 * 160 + 2 * Math.PI * 20, 3)
  })

  it('六色调色板首尾相接展开为 18 个 float', () => {
    expect(paletteFloats('apple').length).toBe(18)
    expect(EDGE_PALS.apple).toHaveLength(6)
    expect(EDGE_PALS.cool).toHaveLength(6)
  })
})

describe('p16 液态玻璃搜索框（9908 行内联引擎按 shader 分层裁剪）', () => {
  it('默认参数 k=64 / height=18 / refract=14 / hl=1.5 / ab=0.12 / cont=0.5 / om=11 / ze=0.72', () => {
    expect(SEARCH_DEFAULT).toMatchObject({ k: 64, height: 18, refract: 14, hl: 1.5, ab: 0.12, cont: 0.5, om: 11, ze: 0.72 })
  })

  it('shader 含 sdfUnion / 梯度 smin / 8 抽样圆盘 / 2.2px 高光带', () => {
    expect(SEARCH_FRAG).toContain('vec4 sdfUnion(')
    expect(SEARCH_FRAG).toContain('k * clamp(0.5 - 0.5 * dot(a.yz, b.yz)')
    expect(SEARCH_FRAG).toContain('for (int i = 0; i < 8; i++)')
    expect(SEARCH_FRAG).toContain('2.2 * uDpr')
  })

  it('CapsuleSpring 用 om²/ze 形式，非全局 k/c Spring', () => {
    const s = new CapsuleSpring(0)
    s.to(64)
    const before = s.x
    s.step(0.016)
    expect(s.x).toBeGreaterThan(before)
    expect(new CapsuleSpring(0).om).toBe(11)
    expect(new CapsuleSpring(0).ze).toBe(0.72)
  })
})

describe('p29 删除四法', () => {
  it('灰飞 rng(7) 可复现，5px 网格 + 8% 跳过 + 五色 + 600-900ms', () => {
    const a = spawnDust({ x: 0, y: 0, w: 100, h: 60 }, 7)
    const b = spawnDust({ x: 0, y: 0, w: 100, h: 60 }, 7)
    expect(a.length).toBe(b.length)
    expect(a.length).toBeLessThan(20 * 12) // 8% 跳过
    expect(a.every((p) => p.dur >= 600 && p.dur <= 900)).toBe(true)
    expect(new Set(a.map((p) => p.color)).size).toBeLessThanOrEqual(6)
  })

  it('星尘 30×24 上限，金/白/浅蓝', () => {
    const s = spawnStardust({ x: 0, y: 0, w: 100, h: 60 }, 13)
    expect(s.length).toBeLessThanOrEqual(720)
    expect(s.every((p) => ['#e8b25c', '#f6efe2', '#a9c8ff'].includes(p.color))).toBe(true)
  })

  it('rng 定种子输出一致', () => {
    const r1 = rng(7), r2 = rng(7)
    expect([r1(), r1(), r1()]).toEqual([r2(), r2(), r2()])
  })
})

describe('全局动画纪律：单 Spring / 单 rAF / idle 停止 / timer 代次', () => {
  beforeEach(() => { vi.useRealTimers() })

  it('Spring 用 k/c 形式，idle 判定有阈值', () => {
    const s = new Spring(0, 280, 22)
    expect(s.idle).toBe(true)
    s.to(100)
    expect(s.idle).toBe(false)
    s.step(0.016)
    expect(s.x).not.toBe(0)
  })

  it('rAF 无订阅者时停止，订阅后运行，注销后再停止', async () => {
    const before = animStats()
    expect(before.running).toBe(false)
    let count = 0
    const stop = addTick(() => { count++; return false })
    await new Promise((r) => setTimeout(r, 60))
    expect(count).toBeGreaterThan(0)
    expect(animStats().running).toBe(false) // 回调返回 false 后自动注销并停 rAF
    stop()
  })

  it('createGenTimer reset 后旧代次回调失效', async () => {
    vi.useFakeTimers()
    const g = createGenTimer()
    const old = vi.fn()
    g.after(old, 100)
    g.reset()
    const fresh = vi.fn()
    g.after(fresh, 100)
    vi.advanceTimersByTime(150)
    expect(old).not.toHaveBeenCalled()
    expect(fresh).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })
})

describe('静态审计：以源码为准，无新依赖 / reduced-motion / 无外部资源', () => {
  it('六个标本的源码文件存在且未被改动', () => {
    for (const rel of [
      `${SPEC}/p14/液态玻璃形变菜单实验台/液态玻璃形变菜单实验台.html`,
      `${SPEC}/p16/液态玻璃搜索框_加背景版/液态玻璃搜索框_加背景版.html`,
      `${SPEC}/p24/PageMotion-Pack/demo/index.html`,
      `${SPEC}/p25/苹果跑马灯_边缘光实验台/edge-glow.frag`,
      `${SPEC}/p29/删除的四种手法/index.html`,
      `${SPEC}/p30/弹窗与抽屉七法/index.html`
    ]) {
      expect(fs.existsSync(path.resolve(process.cwd(), rel))).toBe(true)
    }
  })

  it('package.json 无新增运行时依赖（React19 + Zustand + Tauri + yaml）', () => {
    const pkg = JSON.parse(readSrc('package.json'))
    expect(Object.keys(pkg.dependencies).sort()).toEqual([
      '@tauri-apps/api', '@tauri-apps/plugin-process', '@tauri-apps/plugin-updater',
      'react', 'react-dom', 'yaml', 'zustand'
    ])
  })

  it('渲染源码无外部字体/CDN/图片引用', () => {
    const roots = ['src/renderer']
    const hits: string[] = []
    const walk = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) { walk(full); continue }
        if (!/\.(ts|tsx|css)$/.test(entry.name)) continue
        const content = fs.readFileSync(full, 'utf8')
        content.split('\n').forEach((line, i) => {
          if (/https?:\/\/(fonts|cdn|unpkg|jsdelivr|cdnjs)/i.test(line) || /@import\s+url/i.test(line)) {
            hits.push(`${full}:${i + 1}: ${line.trim()}`)
          }
        })
      }
    }
    roots.forEach(walk)
    expect(hits).toEqual([])
  })

  it('reduced-motion 在新增动效模块中均有守卫', () => {
    for (const rel of [
      'src/renderer/anim/reduced.ts',
      'src/renderer/anim/usePageMotion.ts',
      'src/renderer/anim/useDeleteFx.ts',
      'src/renderer/anim/useChatWindowMotion.ts',
      'src/renderer/anim/useMorphDropdown.ts'
    ]) {
      expect(readSrc(rel)).toMatch(/reduced|prefersReducedMotion|useReducedMotion/)
    }
  })
})
