// 深色主题回归：组件里不能再出现「只在浅色下成立」的硬编码底色。
// 这类颜色在暗色主题里会变成一条白带 / 白卡片，属于典型的交付前 UI 细节。

import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const readSrc = (rel: string): string => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8')

const CSS_FILES = [
  'src/renderer/components/layout/ChatList.css',
  'src/renderer/components/layout/ChatWindow.css',
  'src/renderer/components/layout/TitleBar.css',
  'src/renderer/components/chat/MessageBubble.css',
  'src/renderer/components/chat/InputArea.css',
  'src/renderer/components/contacts/ContactList.css',
  'src/renderer/components/settings/SettingsPanel.css',
  'src/renderer/components/search/SearchBar.css'
]

// 这些字面量在暗色主题下会显示成浅色块，必须改用主题变量或半透明色
const FORBIDDEN = ['#F0F0F0', '#fff0f0', '#fff3cd', '#fff1f0', '#E0E0E0', '#FFFFFF']

describe('深色主题硬编码底色', () => {
  it('组件 CSS 不再使用浅色硬编码背景', () => {
    const offenders: string[] = []
    for (const rel of CSS_FILES) {
      const text = readSrc(rel)
      for (const literal of FORBIDDEN) {
        if (text.includes(literal)) {
          offenders.push(`${rel}: ${literal}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('创建角色对话框与错误气泡使用主题变量', () => {
    expect(readSrc('src/renderer/components/layout/ChatList.css')).toMatch(
      /\.create-card\s*\{[^}]*background:\s*var\(--bg-primary\)/s
    )
    expect(readSrc('src/renderer/components/chat/MessageBubble.css')).toMatch(
      /\.message-bubble--error\s*\{[^}]*rgba\(250,\s*81,\s*81/s
    )
  })
})
