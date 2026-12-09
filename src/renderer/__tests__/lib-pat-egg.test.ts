// 碰一碰彩蛋纯函数测试：阈值边界、文案、后缀兜底、非法随机数回退。

import { describe, expect, it } from 'vitest'
import { pickPatReply } from '../lib/patEgg'

describe('pickPatReply 碰一碰彩蛋', () => {
  it('roll < 0.1 掉彩蛋文案（assistant 回复）', () => {
    const reply = pickPatReply(0.01, '小薇', '小脑袋')
    expect(reply.kind).toBe('egg')
    expect(reply.text).toContain('彩蛋')
  })

  it('0.1 <= roll < 0.55 对方碰回来', () => {
    const reply = pickPatReply(0.3, '小薇', '肩膀')
    expect(reply.kind).toBe('pat')
    expect(reply.text).toBe('小薇碰了碰你的肩膀')
  })

  it('roll >= 0.55 没有反应，保持彩蛋惊喜感', () => {
    expect(pickPatReply(0.55, '小薇', '小脑袋').kind).toBe('none')
    expect(pickPatReply(0.99, '小薇', '小脑袋').kind).toBe('none')
  })

  it('空后缀回退「小脑袋」', () => {
    expect(pickPatReply(0.3, '小薇', '   ').suffix).toBe('小脑袋')
    expect(pickPatReply(0.3, '小薇', '').text).toBe('小薇碰了碰你的小脑袋')
  })

  it('非法随机数回退到彩蛋区间，不抛异常', () => {
    expect(pickPatReply(NaN, '小薇', '小脑袋').kind).toBe('egg')
    expect(pickPatReply(1.5, '小薇', '小脑袋').kind).toBe('none')
    expect(pickPatReply(-1, '小薇', '小脑袋').kind).toBe('egg')
  })
})
