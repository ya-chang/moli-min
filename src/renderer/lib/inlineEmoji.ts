// 文本内联表情：把消息文本里的表情字符切成 文本/表情 片段，供消息气泡内联渲染。
// 表情字符就是普通 Unicode 字符（如 😀），插在文字后面或中间都行，随文本流转。

import { EMOJI_BY_CHAR, EMOJI_LIST, type EmojiItem } from '../data/emojiCatalog'

export type TextSegment =
  | { type: 'text'; value: string }
  | { type: 'emoji'; value: string; item: EmojiItem }

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// 长的排前面，保证 ☺️（含变体选择符）先于单码点匹配
const PATTERN = new RegExp(
  EMOJI_LIST.map((item) => escapeRegExp(item.char))
    .sort((a, b) => b.length - a.length)
    .join('|'),
  'g'
)

/** 切分文本：命中的表情字符单独成段，其余原样保留（换行、空格不丢） */
export function splitEmojiSegments(text: string): TextSegment[] {
  const segments: TextSegment[] = []
  let last = 0
  for (const match of text.matchAll(PATTERN)) {
    const start = match.index ?? 0
    const item = EMOJI_BY_CHAR[match[0]]
    if (!item) continue
    if (start > last) segments.push({ type: 'text', value: text.slice(last, start) })
    segments.push({ type: 'emoji', value: match[0], item })
    last = start + match[0].length
  }
  if (last < text.length) segments.push({ type: 'text', value: text.slice(last) })
  return segments
}

/** 运行时加载动图（Vite public/emoji/ 随前端打包） */
export function emojiSrc(file: string): string {
  return `${import.meta.env.BASE_URL}emoji/${file}`
}
