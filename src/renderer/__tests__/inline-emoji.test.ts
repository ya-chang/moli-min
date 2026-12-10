// 内置表情（可加在文字后面）切分与加载逻辑

import { describe, expect, it } from 'vitest'
import { splitEmojiSegments, emojiSrc } from '../lib/inlineEmoji'
import { EMOJI_LIST, EMOJI_BY_CHAR } from '../data/emojiCatalog'

describe('内置表情内联渲染', () => {
  it('纯文本原样保留（换行空格不丢）', () => {
    const segments = splitEmojiSegments('你好 世界\n第二行')
    expect(segments).toEqual([{ type: 'text', value: '你好 世界\n第二行' }])
  })

  it('加在文字后面的表情单独成段', () => {
    const segments = splitEmojiSegments('今天好开心😀')
    expect(segments).toHaveLength(2)
    expect(segments[0]).toEqual({ type: 'text', value: '今天好开心' })
    expect(segments[1]?.type).toBe('emoji')
    expect(segments[1]?.type === 'emoji' && segments[1].item.file).toBe('1f600.gif')
  })

  it('夹在文字中间的表情也能识别', () => {
    const segments = splitEmojiSegments('嗯😂确实')
    expect(segments.map((segment) => segment.type)).toEqual(['text', 'emoji', 'text'])
    expect(segments[2]).toEqual({ type: 'text', value: '确实' })
  })

  it('多个表情连发逐个拆开', () => {
    const segments = splitEmojiSegments('好耶😄👍'.replace('👍', '😆'))
    expect(segments.filter((segment) => segment.type === 'emoji')).toHaveLength(2)
  })

  it('清单里没有的字符不乱拆', () => {
    const segments = splitEmojiSegments('这个👍不在清单里')
    expect(segments).toHaveLength(1)
    expect(segments[0].type).toBe('text')
  })

  it('带变体选择符的 ☺️ 按整体匹配', () => {
    const segments = splitEmojiSegments('微笑☺️吧')
    expect(segments[1]?.type === 'emoji' && segments[1].item.file).toBe('263a-fe0f.gif')
  })

  it('清单完整：60 个表情、文件名与字符一一对应', () => {
    expect(EMOJI_LIST).toHaveLength(60)
    expect(new Set(EMOJI_LIST.map((item) => item.file)).size).toBe(60)
    expect(Object.keys(EMOJI_BY_CHAR)).toHaveLength(60)
    for (const item of EMOJI_LIST) {
      expect(item.file).toMatch(/^[0-9a-f-]+\.gif$/)
      expect(item.name.length).toBeGreaterThan(0)
    }
  })

  it('动图路径走 BASE_URL 下的 emoji 目录', () => {
    expect(emojiSrc('1f600.gif')).toMatch(/emoji\/1f600\.gif$/)
  })
})
