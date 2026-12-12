// src/renderer/components/ui/AvatarIcon.tsx
// 默认头像统一走图标包（lucide-static，经 gen-icons.js 生成的 Icons.tsx）：
// 取代 Windows 下渲染成单色黑块、且不居中的 emoji 占位（👤/🤖/💬/🌸）。
// 用户自定义的图片头像、自选 emoji 头像照常展示；只有占位值才换图标。

import type { JSX } from 'react'
import { DefaultUserIcon, DefaultBotIcon, DefaultGroupIcon } from '../icons/Icons'

export type AvatarKind = 'user' | 'bot' | 'group'

/** 历史版本写入的默认占位值：视同"未设置头像" */
const PLACEHOLDER_EMOJI = new Set(['👤', '🤖', '💬', '🌸'])

export const isPlaceholderAvatar = (avatar?: string): boolean => {
  const value = (avatar ?? '').trim()
  return value === '' || PLACEHOLDER_EMOJI.has(value)
}

interface AvatarFallbackProps {
  kind?: AvatarKind
  size?: number
  className?: string
}

export function AvatarFallback({ kind = 'user', size = 24, className }: AvatarFallbackProps): JSX.Element {
  const Icon = kind === 'bot' ? DefaultBotIcon : kind === 'group' ? DefaultGroupIcon : DefaultUserIcon
  return (
    <span className={`avatar-fallback ${className ?? ''}`} aria-hidden="true">
      <Icon size={size} />
    </span>
  )
}
