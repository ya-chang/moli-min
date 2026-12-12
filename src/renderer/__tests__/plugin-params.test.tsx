// 插件可调参数（2026-12-12 契约扩展）回归测试：
// 1) pluginParams 纯函数：target 白名单 / 取值归一 / 声明校验 / 载荷合并；
// 2) PluginParamPanel：滑杆 / 枚举 / 取色器渲染与「恢复默认」；
// 3) 安装→启用→调参→卸载 全流程代码级验证（持久化 + DOM 应用 + 回滚默认）。

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import {
  applyParamsToPayload,
  defaultParamValues,
  isParamTarget,
  normalizeParamValue,
  validateParamDecls,
  type PluginParamValues
} from '../lib/pluginParams'
import type { PluginParamDecl, ThemePayload } from '../lib/pluginTheme'
import { usePluginStore, type PluginInfo } from '../stores/pluginStore'
import { PluginParamPanel } from '../components/plugins/PluginParamPanel'

const DECLS: PluginParamDecl[] = [
  {
    key: 'bubble-radius',
    label: '气泡圆角',
    desc: '越大越圆润',
    type: 'number',
    target: 'metrics.bubble-radius',
    default: '18px',
    min: '8px',
    max: '28px',
    step: '1px'
  },
  {
    key: 'density',
    label: '整体密度',
    desc: '',
    type: 'enum',
    target: 'layout.density',
    default: 'relaxed',
    options: ['compact', 'cozy', 'relaxed']
  },
  {
    key: 'accent',
    label: '主题强调色',
    desc: '',
    type: 'color',
    target: 'colors.primary-color',
    default: '#5B6CE8'
  }
]

const THEME_PAYLOAD: ThemePayload = {
  name: '柔光',
  colors: { 'primary-color': '#5B6CE8', 'bubble-self': '#DCE3FB' },
  metrics: { 'bubble-radius': '18px' },
  layout: { density: 'relaxed' },
  params: DECLS
}

const THEME_PLUGIN: PluginInfo = {
  id: 'soft-glow-theme',
  name: '柔光主题',
  version: '1.0.0',
  type: 'theme',
  author: '絮语社区',
  description: '柔光',
  homepage: '',
  minAppVersion: '2.0.0-rc.1',
  enabled: true,
  local: false,
  path: 'C:/data/plugins/soft-glow-theme'
}

function setApi(handler: (channel: string, params?: Record<string, unknown>) => unknown): ReturnType<typeof vi.fn> {
  const invoke = vi.fn(async (channel: string, params?: Record<string, unknown>) => handler(channel, params))
  window.electronAPI = {
    invoke,
    send: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    minimize: vi.fn(),
    maximize: vi.fn(),
    close: vi.fn()
  } as unknown as typeof window.electronAPI
  return invoke
}

beforeEach(() => {
  document.documentElement.removeAttribute('data-theme')
  document.documentElement.removeAttribute('data-theme-plugin')
  document.documentElement.removeAttribute('style')
  document.documentElement.className = ''
  window.localStorage.clear()
  usePluginStore.setState({
    plugins: [],
    activeTheme: 'default',
    themePayload: null,
    bubble: { exists: false, slice: 8 },
    loaded: false,
    paramValues: {}
  })
})

describe('pluginParams：target 白名单', () => {
  it('只接受「段.键」且键落在 colors / metrics / layout / motion 白名单内', () => {
    expect(isParamTarget('colors.primary-color')).toBe(true)
    expect(isParamTarget('metrics.bubble-radius')).toBe(true)
    expect(isParamTarget('layout.sidebar-width')).toBe(true)
    expect(isParamTarget('motion.speed')).toBe(true)
    expect(isParamTarget('background.chat')).toBe(false)
    expect(isParamTarget('colors.evil')).toBe(false)
    expect(isParamTarget('layout.sidebar-width; drop')).toBe(false)
    expect(isParamTarget('colors')).toBe(false)
    expect(isParamTarget('.primary-color')).toBe(false)
    expect(isParamTarget('colors.')).toBe(false)
    expect(isParamTarget('url(javascript:alert(1))')).toBe(false)
  })
})

describe('pluginParams：取值归一', () => {
  it('number 按 min/max 钳位，非法值回退默认', () => {
    const decl = DECLS[0]
    expect(normalizeParamValue(decl, '24px')).toBe('24px')
    expect(normalizeParamValue(decl, '99px')).toBe('28px')
    expect(normalizeParamValue(decl, '1px')).toBe('8px')
    expect(normalizeParamValue(decl, 'javascript:alert(1)')).toBe('18px')
    expect(normalizeParamValue(decl, '')).toBe('18px')
  })

  it('enum 只接受 options 之内；color 只接受合法色值', () => {
    expect(normalizeParamValue(DECLS[1], 'compact')).toBe('compact')
    expect(normalizeParamValue(DECLS[1], 'ultra')).toBe('relaxed')
    expect(normalizeParamValue(DECLS[2], '#FF0000')).toBe('#FF0000')
    expect(normalizeParamValue(DECLS[2], 'expression(alert(1))')).toBe('#5B6CE8')
    expect(normalizeParamValue(DECLS[2], 'url(x)')).toBe('#5B6CE8')
  })
})

describe('pluginParams：声明校验', () => {
  it('接受合法声明（含 key/label/target/default/范围）', () => {
    const { params, errors } = validateParamDecls(DECLS)
    expect(errors).toEqual([])
    expect(params).toHaveLength(3)
  })

  it('拒绝：非法 key / 重复 key / 超长 label / 非法 type', () => {
    const { errors } = validateParamDecls([
      { key: 'Bad_Key', label: 'x', type: 'number', target: 'metrics.bubble-radius', default: '1px' },
      { key: 'ok-key', label: 'x', type: 'number', target: 'metrics.bubble-radius', default: '1px' },
      { key: 'ok-key', label: 'y', type: 'number', target: 'metrics.bubble-radius', default: '1px' },
      { key: 'long-label', label: '标'.repeat(41), type: 'number', target: 'metrics.bubble-radius', default: '1px' },
      { key: 'bad-type', label: 'x', type: 'css', target: 'metrics.bubble-radius', default: '1px' }
    ])
    expect(errors.some((e) => e.includes('key 必须是小写'))).toBe(true)
    expect(errors.some((e) => e.includes('key 重复'))).toBe(true)
    expect(errors.some((e) => e.includes('label 必须为'))).toBe(true)
    expect(errors.some((e) => e.includes('type 只能是'))).toBe(true)
  })

  it('拒绝：target 不在白名单 / type 与段不匹配 / default 不合法', () => {
    const { errors } = validateParamDecls([
      { key: 'escape', label: 'x', type: 'number', target: 'background.chat', default: '1px' },
      { key: 'mismatch', label: 'x', type: 'number', target: 'colors.primary-color', default: '1px' },
      { key: 'mismatch2', label: 'x', type: 'color', target: 'layout.density', default: '#fff' },
      { key: 'bad-default', label: 'x', type: 'number', target: 'metrics.bubble-radius', default: 'javascript:' },
      { key: 'bad-enum', label: 'x', type: 'enum', target: 'motion.speed', default: 'turbo', options: ['turbo', 'warp'] }
    ])
    expect(errors.some((e) => e.includes('target 不在白名单内'))).toBe(true)
    expect(errors.some((e) => e.includes('type 与 target 段不匹配'))).toBe(true)
    expect(errors.some((e) => e.includes('default 不合法'))).toBe(true)
  })

  it('拒绝：params 超过 16 条', () => {
    const many = Array.from({ length: 17 }, (_, i) => ({
      key: `k-${i}`,
      label: 'x',
      type: 'number',
      target: 'metrics.bubble-radius',
      default: '1px'
    }))
    const { errors } = validateParamDecls(many)
    expect(errors.some((e) => e.includes('数量超过上限'))).toBe(true)
  })
})

describe('pluginParams：载荷合并', () => {
  it('按 target 段写入新载荷且不改原对象；缺失取值用默认值', () => {
    const values: PluginParamValues = { 'bubble-radius': '24px', density: 'compact', accent: '#FF0000' }
    const merged = applyParamsToPayload(THEME_PAYLOAD, DECLS, values)
    expect(merged.metrics!['bubble-radius']).toBe('24px')
    expect(merged.layout!['density']).toBe('compact')
    expect(merged.colors!['primary-color']).toBe('#FF0000')
    // 原对象不被修改
    expect(THEME_PAYLOAD.metrics!['bubble-radius']).toBe('18px')
    expect(THEME_PAYLOAD.colors!['primary-color']).toBe('#5B6CE8')
    // 无自定义取值时回落默认
    const fallback = applyParamsToPayload(THEME_PAYLOAD, DECLS, {})
    expect(fallback.metrics!['bubble-radius']).toBe('18px')
    expect(fallback.layout!['density']).toBe('relaxed')
  })

  it('默认值字典经归一化（越界默认也钳位）', () => {
    const defaults = defaultParamValues(DECLS)
    expect(defaults['bubble-radius']).toBe('18px')
    expect(defaults['density']).toBe('relaxed')
    expect(defaults['accent']).toBe('#5B6CE8')
  })
})

describe('PluginParamPanel：渲染与交互', () => {
  it('渲染滑杆 / 枚举 / 取色器并持久化改动（settings:update）', async () => {
    usePluginStore.setState({
      plugins: [THEME_PLUGIN],
      activeTheme: 'plugin:soft-glow-theme',
      themePayload: THEME_PAYLOAD,
      loaded: true
    })
    const invoke = setApi((channel) => (channel === 'settings:update' ? true : null))
    render(<PluginParamPanel pluginId="soft-glow-theme" pluginName="柔光主题" payload={THEME_PAYLOAD} onClose={() => undefined} />)

    expect(screen.getByText('气泡圆角')).toBeTruthy()
    expect(screen.getByRole('radiogroup', { name: '整体密度' })).toBeTruthy()

    // number 滑杆：改 24 → 归一成 24px 并持久化 + 立即应用到 DOM
    fireEvent.change(screen.getByLabelText('气泡圆角'), { target: { value: '24' } })
    await waitFor(() => expect(document.documentElement.style.getPropertyValue('--bubble-radius')).toBe('24px'))
    const saved = invoke.mock.calls.filter((c) => c[0] === 'settings:update').at(-1)
    expect((saved?.[1] as { pluginParams: Record<string, PluginParamValues> }).pluginParams['soft-glow-theme']['bubble-radius']).toBe('24px')

    // enum：点选 compact
    fireEvent.click(screen.getByRole('radio', { name: 'compact' }))
    await waitFor(() => expect(document.documentElement.style.getPropertyValue('--density-space')).toBe('4px'))

    // color：取色器输入（浏览器把 color 输入归一为小写十六进制）
    fireEvent.change(screen.getByLabelText('主题强调色'), { target: { value: '#ff0000' } })
    await waitFor(() => expect(document.documentElement.style.getPropertyValue('--primary-color')).toBe('#ff0000'))
  })

  it('「恢复默认」回到包内默认值并持久化', async () => {
    usePluginStore.setState({
      plugins: [THEME_PLUGIN],
      activeTheme: 'plugin:soft-glow-theme',
      themePayload: THEME_PAYLOAD,
      paramValues: {
        'soft-glow-theme': { 'bubble-radius': '28px', density: 'compact', accent: '#FF0000' }
      },
      loaded: true
    })
    const invoke = setApi((channel) => (channel === 'settings:update' ? true : null))
    render(<PluginParamPanel pluginId="soft-glow-theme" pluginName="柔光主题" payload={THEME_PAYLOAD} onClose={() => undefined} />)

    fireEvent.click(screen.getByText('恢复默认'))
    await waitFor(() => expect(document.documentElement.style.getPropertyValue('--bubble-radius')).toBe('18px'))
    expect(document.documentElement.style.getPropertyValue('--primary-color')).toBe('#5B6CE8')
    const saved = invoke.mock.calls.filter((c) => c[0] === 'settings:update').at(-1)
    expect((saved?.[1] as { pluginParams: Record<string, PluginParamValues> }).pluginParams['soft-glow-theme']['density']).toBe('relaxed')
  })

  it('无参数声明时不渲染面板', () => {
    const { container } = render(
      <PluginParamPanel pluginId="x" pluginName="x" payload={{ name: 'x' }} onClose={() => undefined} />
    )
    expect(container.innerHTML).toBe('')
  })
})

describe('全流程：安装→启用→调参→卸载', () => {
  it('调参覆盖主题值并持久化；卸载后回退默认主题', async () => {
    let installed = false
    const invoke = setApi((channel) => {
      if (channel === 'plugin:install-data') {
        installed = true
        return THEME_PLUGIN
      }
      if (channel === 'plugin:list') {
        return installed
          ? { plugins: [THEME_PLUGIN], activeTheme: installed && usePluginStore.getState().activeTheme.startsWith('plugin:') ? usePluginStore.getState().activeTheme : 'default' }
          : { plugins: [], activeTheme: 'default' }
      }
      if (channel === 'plugin:set-enabled') return { theme: 'plugin:soft-glow-theme', payload: THEME_PAYLOAD }
      if (channel === 'plugin:theme') return THEME_PAYLOAD
      if (channel === 'plugin:uninstall') {
        installed = false
        return true
      }
      if (channel === 'theme:select') return { theme: 'default' }
      if (channel === 'settings:update') return true
      return null
    })

    const store = usePluginStore.getState()
    // 安装
    const file = new File([new Uint8Array([1, 2, 3])], 'soft-glow-theme.xuyu-plugin')
    // jsdom 的 File 缺 arrayBuffer，补一个等价实现
    Object.defineProperty(file, 'arrayBuffer', { value: async () => new Uint8Array([1, 2, 3]).buffer })
    const info = await usePluginStore.getState().installFile(file)
    expect(info.id).toBe('soft-glow-theme')
    expect(invoke.mock.calls.some((c) => c[0] === 'plugin:install-data')).toBe(true)

    // 启用 → 主题落地（参数默认值生效）
    await usePluginStore.getState().setEnabled('soft-glow-theme', true)
    expect(usePluginStore.getState().activeTheme).toBe('plugin:soft-glow-theme')
    expect(document.documentElement.style.getPropertyValue('--primary-color')).toBe('#5B6CE8')

    // 调参 → DOM 立即覆盖 + settings.json 持久化
    await usePluginStore.getState().setParamValues('soft-glow-theme', {
      'bubble-radius': '26px',
      density: 'compact',
      accent: '#FF6B9D'
    })
    expect(document.documentElement.style.getPropertyValue('--bubble-radius')).toBe('26px')
    expect(document.documentElement.style.getPropertyValue('--primary-color')).toBe('#FF6B9D')
    expect(document.documentElement.style.getPropertyValue('--density-space')).toBe('4px')
    const saveCall = invoke.mock.calls.filter((c) => c[0] === 'settings:update').at(-1)
    expect((saveCall?.[1] as { pluginParams: Record<string, PluginParamValues> }).pluginParams['soft-glow-theme']['accent']).toBe('#FF6B9D')

    // 卸载 → 回退默认主题，参数残留在 settings.json 无害（重装自动生效）
    await usePluginStore.getState().uninstall('soft-glow-theme')
    expect(invoke.mock.calls.some((c) => c[0] === 'plugin:uninstall')).toBe(true)
    expect(usePluginStore.getState().plugins).toHaveLength(0)
    expect(usePluginStore.getState().activeTheme).toBe('default')
    expect(usePluginStore.getState().themePayload).toBeNull()
    expect(usePluginStore.getState().paramValues['soft-glow-theme']?.accent).toBe('#FF6B9D')
    void store
  })
})
