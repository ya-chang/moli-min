// 1.5.1 红包/转账金额纯函数与 AI 标记解析

import { describe, expect, it } from 'vitest'
import {
  MASKED_AMOUNT,
  extractMoneyActions,
  formatCents,
  parseYuanToCents,
  randomLuckyCents
} from '../lib/money'

describe('金额解析与格式化', () => {
  it('合法金额转分（两位小数）', () => {
    expect(parseYuanToCents('12.34')).toBe(1234)
    expect(parseYuanToCents('0.01')).toBe(1)
    expect(parseYuanToCents('8')).toBe(800)
    expect(parseYuanToCents(' 66.6 ')).toBe(6660)
  })

  it('非法金额拒绝', () => {
    expect(parseYuanToCents('')).toBeNull()
    expect(parseYuanToCents('0')).toBeNull()
    expect(parseYuanToCents('0.00')).toBeNull()
    expect(parseYuanToCents('12.345')).toBeNull()
    expect(parseYuanToCents('-5')).toBeNull()
    expect(parseYuanToCents('10000')).toBeNull()
    expect(parseYuanToCents('abc')).toBeNull()
  })

  it('格式化保留两位小数', () => {
    expect(formatCents(1234)).toBe('¥12.34')
    expect(formatCents(5)).toBe('¥0.05')
    expect(formatCents(-200)).toBe('-¥2.00')
  })

  it('拆包前金额固定打码', () => {
    expect(MASKED_AMOUNT).toBe('¥ **.**')
  })
})

describe('拼手气随机', () => {
  it('拆出金额落在 1 分 ~ 总额之间', () => {
    for (let i = 0; i < 200; i++) {
      const cents = randomLuckyCents(10000)
      expect(cents).toBeGreaterThanOrEqual(1)
      expect(cents).toBeLessThanOrEqual(10000)
    }
    expect(randomLuckyCents(1)).toBe(1)
  })
})

describe('AI 主动发红包/转账标记', () => {
  it('提取标记并从文本剥离', () => {
    const { text, actions } = extractMoneyActions('这杯奶茶我请！[[红包|8.88|拿去买奶茶]] 下次再聊')
    expect(text).toBe('这杯奶茶我请！ 下次再聊')
    expect(actions).toEqual([{ kind: 'normal', amountCents: 888, message: '拿去买奶茶' }])
  })

  it('转账标记与金额校验', () => {
    const { text, actions } = extractMoneyActions('还你钱[[转账|52|上回的饭钱]]')
    expect(text).toBe('还你钱')
    expect(actions[0]).toMatchObject({ kind: 'transfer', amountCents: 5200, message: '上回的饭钱' })
    // 非法金额的标记只剥离不产生动作
    const bad = extractMoneyActions('走你[[红包|0|没钱]]')
    expect(bad.actions).toHaveLength(0)
  })

  it('没有标记时文本原样', () => {
    const { text, actions } = extractMoneyActions('普通回复，不带标记')
    expect(text).toBe('普通回复，不带标记')
    expect(actions).toHaveLength(0)
  })

  it('多标记一次提取', () => {
    const { actions } = extractMoneyActions('[[红包|1|新年快乐]] 再来 [[转账|2.5|零花]]')
    expect(actions).toHaveLength(2)
    expect(actions[1].kind).toBe('transfer')
  })
})
