// P2 回归：输入控件鼠标 focus 去掉绿框的同时，键盘 focus-visible 必须仍可见。
// jsdom 不实现 :focus-visible 匹配，这里按 CSS 规则顺序 + 特异性做静态断言。

import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const css = fs.readFileSync(path.resolve(process.cwd(), 'src/renderer/styles/global.css'), 'utf8')

describe('输入控件焦点环', () => {
  it('恢复规则在 outline:none 之后，且特异性不低于原规则', () => {
    const noneIndex = css.indexOf('outline: none !important')
    const restoreIndex = css.indexOf('input[type="text"]:focus-visible')
    expect(noneIndex).toBeGreaterThan(-1)
    expect(restoreIndex).toBeGreaterThan(noneIndex)

    const block = css.slice(restoreIndex, css.indexOf('}', restoreIndex))
    expect(block).toContain('outline: 2px solid var(--focus-ring) !important')
    expect(block).toContain('[class*="__input"]:focus-visible')
    expect(block).toContain('[class*="__textarea"]:focus-visible')
    expect(block).toContain('.create-input:focus-visible')
  })
})
