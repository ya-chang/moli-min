// 服务商表外置回归：内置仍是 21 家，覆盖表只做合法合并。

import { afterEach, describe, expect, it } from 'vitest'
import { PROVIDERS, applyProviderOverrides, resetProviders } from '@shared/constants'

afterEach(() => resetProviders())

describe('服务商表外置', () => {
  it('内置 20 家（含自定义），字段齐全', () => {
    const keys = Object.keys(PROVIDERS)
    // 与 1.0.9 的 PROVIDERS 完全一致：19 家预设 + custom
    expect(keys).toHaveLength(20)
    expect(keys).toContain('custom')
    for (const key of keys) {
      expect(typeof PROVIDERS[key].name).toBe('string')
      expect(Array.isArray(PROVIDERS[key].models)).toBe(true)
    }
    expect(PROVIDERS.deepseek.auth).toBe('bearer')
    expect(PROVIDERS.deepseek.compat).toBe(true)
  })

  it('覆盖表可以新增/修改服务商，并保留原有调用方式', () => {
    const applied = applyProviderOverrides({
      moonshot2: {
        name: '月之暗面二代',
        baseUrl: 'https://api.example.com/v1',
        defaultModel: 'kimi-x',
        models: ['kimi-x'],
        auth: 'x-api-key'
      },
      deepseek: { name: 'DeepSeek（自定义）', models: ['deepseek-chat'] }
    })
    expect(applied).toBe(2)
    expect(PROVIDERS.moonshot2.name).toBe('月之暗面二代')
    expect(PROVIDERS.moonshot2.auth).toBe('x-api-key')
    expect(PROVIDERS.deepseek.name).toBe('DeepSeek（自定义）')
    expect(PROVIDERS.deepseek.baseUrl).toBe('https://api.deepseek.com/v1')
  })

  it('坏条目跳过，不会把整张表写坏', () => {
    const applied = applyProviderOverrides({
      broken: { baseUrl: 'https://x' },
      'bad key': { name: '坏 key' },
      good: { name: '好的' }
    })
    expect(applied).toBe(1)
    expect(PROVIDERS.good?.name).toBe('好的')
    expect(PROVIDERS.broken).toBeUndefined()
  })
})
