// 图标包统一校验（1.7.0）：
// 1) 界面按钮的图标只来自图标包（Icons.tsx），不允许再出现 × / ··· / 🖼️ 等字符图标
// 2) 组件里 import 的图标必须都在 Icons.tsx 里有导出（防止手滑改名后 tsc 之外的引用断裂）

import { describe, expect, it } from 'vitest'
import fs from 'fs'
import path from 'path'

const componentsDir = path.resolve(process.cwd(), 'src/renderer/components')

function collectTsxFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...collectTsxFiles(full))
    else if (entry.name.endsWith('.tsx')) out.push(full)
  }
  return out
}

/** 去掉整行注释与块注释，避免注释里的示意字符误报 */
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n')
}

const files = collectTsxFiles(componentsDir)

describe('界面图标全面换成图标包', () => {
  it('组件 JSX 里不再有字符图标（× ··· 🖼️ ↻ ▾ ▸）', () => {
    const offenders: string[] = []
    // 用 u 旗标按码点匹配，否则 🖼 会被拆成代理对、误伤别的 emoji（如 💬）
    const glyphRe = /[\u{1F5BC}\u{21BB}\u{25BE}\u{25B8}\u{2795}]/u
    for (const file of files) {
      const code = stripComments(fs.readFileSync(file, 'utf8'))
      if (/>\s*×\s*</.test(code)) offenders.push(`${file}: ×`)
      if (/···/.test(code)) offenders.push(`${file}: ···`)
      if (glyphRe.test(code)) offenders.push(`${file}: emoji/glyph 图标`)
    }
    expect(offenders).toEqual([])
  })

  it('组件引用的图标都由 Icons.tsx 导出', () => {
    const iconsSrc = fs.readFileSync(path.resolve(componentsDir, 'icons/Icons.tsx'), 'utf8')
    const exported = new Set(
      Array.from(iconsSrc.matchAll(/export const (\w+Icon)\s*=/g)).map((m) => m[1])
    )
    const missing: string[] = []
    for (const file of files) {
      const code = fs.readFileSync(file, 'utf8')
      for (const match of code.matchAll(/import\s*\{([^}]+)\}\s*from\s*'[^']*icons\/Icons'/g)) {
        for (const raw of match[1].split(',')) {
          const name = raw.trim()
          if (!name) continue
          if (!exported.has(name)) missing.push(`${path.basename(file)}: ${name}`)
        }
      }
    }
    expect(missing).toEqual([])
  })

  it('图标导出数量只增不减（v1.7.0 起 29 个）', () => {
    const iconsSrc = fs.readFileSync(path.resolve(componentsDir, 'icons/Icons.tsx'), 'utf8')
    const count = (iconsSrc.match(/export const \w+Icon\s*=/g) || []).length
    expect(count).toBeGreaterThanOrEqual(29)
  })
})
