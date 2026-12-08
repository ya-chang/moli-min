// 内部版本号单一真源回归：APP_VERSION 必须等于 package.json 版本，不得硬编码漂移。
// 审计 1.0.6：原 constants.ts 硬编码 1.4.0，设置面板"关于"长期显示错误版本。

import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { APP_VERSION } from '@shared/constants'

const pkg = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')
) as { version: string }

describe('内部版本号', () => {
  it('APP_VERSION 与 package.json 版本一致', () => {
    expect(APP_VERSION).toBe(pkg.version)
  })

  it('constants.ts 不再硬编码陈旧版本', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/shared/constants.ts'), 'utf8')
    expect(src).not.toMatch(/APP_VERSION\s*=\s*['"]1\.4\.0['"]/)
    expect(src).toContain('__APP_VERSION__')
  })

  it('vite 与 vitest 都从 package.json 注入版本', () => {
    for (const rel of ['vite.config.ts', 'vitest.config.ts']) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8')
      expect(src).toContain('__APP_VERSION__')
      expect(src).toMatch(/JSON\.stringify\(pkg\.version\)/)
    }
  })

  it('bump-version.js 的递增范围文档化（避免再漏改内部版本）', () => {
    const changelog = fs.readFileSync(path.resolve(process.cwd(), 'CHANGELOG.md'), 'utf8')
    expect(changelog).toMatch(/\[1\.0\.6\]/)
  })
})
