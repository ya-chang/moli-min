// 主题落地（1.1.0）：白名单变量、清场、首屏缓存预应用。

import { beforeEach, describe, expect, it } from 'vitest'
import {
  applyBuiltinTheme,
  applyBubbleImages,
  applyPluginTheme,
  applyThemePreview,
  bootstrapThemeFromCache
} from '../lib/pluginTheme'

const root = (): HTMLElement => document.documentElement

function reset(): void {
  root().removeAttribute('data-theme')
  root().removeAttribute('data-theme-plugin')
  for (const key of ['bubble-enter', 'toggle', 'background-flow', 'speed']) {
    root().removeAttribute(`data-motion-${key}`)
  }
  root().className = ''
  root().removeAttribute('style')
  document.getElementById('xuyu-plugin-font')?.remove()
  window.localStorage.clear()
}

beforeEach(() => reset())

describe('applyPluginTheme', () => {
  it('白名单颜色/尺寸写成内联变量，并标记 data-theme-plugin', () => {
    applyPluginTheme('plugin:com.you.sakura', {
      colors: { 'primary-color': '#FF6B9D', 'bubble-self': 'rgba(255, 107, 157, 0.8)' },
      metrics: { 'bubble-radius': '14px', 'message-gap': '10px' }
    })
    expect(root().getAttribute('data-theme-plugin')).toBe('plugin:com.you.sakura')
    expect(root().style.getPropertyValue('--primary-color')).toBe('#FF6B9D')
    expect(root().style.getPropertyValue('--bubble-self')).toBe('rgba(255, 107, 157, 0.8)')
    expect(root().style.getPropertyValue('--bubble-radius')).toBe('14px')
    expect(root().getAttribute('data-theme')).toBeNull()
  })

  it('非法尺寸与未知颜色键被忽略，不会写进 DOM', () => {
    applyPluginTheme('plugin:x', {
      colors: { 'primary-color': 'url(javascript:alert(1))', 'make-it-fixed': '#fff' } as Record<string, string>,
      metrics: { 'bubble-radius': '14em', 'position': 'fixed' } as Record<string, string>
    })
    expect(root().style.getPropertyValue('--primary-color')).toBe('')
    expect(root().style.getPropertyValue('--make-it-fixed')).toBe('')
    expect(root().style.getPropertyValue('--bubble-radius')).toBe('')
  })

  it('切回内置主题会清掉插件变量并恢复 data-theme', () => {
    applyPluginTheme('plugin:x', { colors: { 'primary-color': '#123456' } })
    applyBuiltinTheme('dark')
    expect(root().style.getPropertyValue('--primary-color')).toBe('')
    expect(root().getAttribute('data-theme')).toBe('dark')
    expect(root().getAttribute('data-theme-plugin')).toBeNull()
  })

  it('字体只接受 data:font/woff2，并保留用户字号变量', () => {
    root().style.setProperty('--font-size-base', '17px')
    applyPluginTheme('plugin:x', {
      font: { family: 'Sakura', dataUrl: 'data:font/woff2;base64,AAA' }
    })
    expect(document.getElementById('xuyu-plugin-font')).not.toBeNull()
    expect(root().style.getPropertyValue('--font-family')).toContain('Sakura')
    expect(root().style.getPropertyValue('--font-size-base')).toBe('17px')
  })
})

describe('气泡图优先级', () => {
  it('用户自传同时覆盖左右气泡；传 null 时回落到主题自带', () => {
    applyBubbleImages(
      { image: 'data:image/png;base64,USER', slice: 10 },
      {
        bubbleSelf: { image: 'data:image/png;base64,THEME', slice: 6 },
        bubbleOther: { image: 'data:image/png;base64,OTHER', slice: 6 }
      }
    )
    expect(root().classList.contains('has-bubble-self')).toBe(true)
    expect(root().style.getPropertyValue('--bubble-self-image')).toContain('USER')

    applyBubbleImages(null, {
      bubbleSelf: { image: 'data:image/png;base64,THEME', slice: 6 }
    })
    expect(root().style.getPropertyValue('--bubble-self-image')).toContain('THEME')
  })

  it('撤销自传后回到纯色（无 has-bubble-* 类）', () => {
    applyBubbleImages({ image: 'data:image/png;base64,USER', slice: 8 }, null)
    applyBubbleImages(null, null)
    expect(root().classList.contains('has-bubble-self')).toBe(false)
    expect(root().style.getPropertyValue('--bubble-self-image')).toBe('')
  })

  it('气泡 width 钳位与后端校验一致（1~600，默认 24）', () => {
    // 回归：前端此前把下限钳到 16，后端允许 1~600，主题包写窄边框会被悄悄改宽
    applyBubbleImages({ image: 'data:image/png;base64,USER', slice: 8, width: 4 }, null)
    expect(root().style.getPropertyValue('--bubble-self-width')).toBe('4px')
    applyBubbleImages({ image: 'data:image/png;base64,USER', slice: 8, width: 0 }, null)
    expect(root().style.getPropertyValue('--bubble-self-width')).toBe('1px')
    applyBubbleImages({ image: 'data:image/png;base64,USER', slice: 8, width: 9999 }, null)
    expect(root().style.getPropertyValue('--bubble-self-width')).toBe('600px')
    applyBubbleImages({ image: 'data:image/png;base64,USER', slice: 8 }, null)
    expect(root().style.getPropertyValue('--bubble-self-width')).toBe('24px')
  })
})

describe('首屏预应用', () => {
  it('缓存里有插件主题时，在 React 渲染前就能恢复颜色', () => {
    applyPluginTheme('plugin:com.you.sakura', { colors: { 'bg-primary': '#101010' } })
    // 模拟应用重启：DOM 与内联样式清空，只剩 localStorage
    reset()
    window.localStorage.setItem(
      'xuyu-theme-cache-v1',
      JSON.stringify({
        themeId: 'plugin:com.you.sakura',
        colors: { 'bg-primary': '#101010' },
        metrics: {},
        plugin: true
      })
    )
    bootstrapThemeFromCache()
    expect(root().getAttribute('data-theme-plugin')).toBe('plugin:com.you.sakura')
    expect(root().style.getPropertyValue('--bg-primary')).toBe('#101010')
  })

  it('缓存是内置暗色时恢复 data-theme，不写插件变量', () => {
    applyPluginTheme('plugin:x', { colors: { 'bg-primary': '#000' } })
    // 覆盖成「上次退出时是内置暗色」的缓存
    window.localStorage.setItem(
      'xuyu-theme-cache-v1',
      JSON.stringify({ themeId: 'dark', colors: {}, metrics: {}, plugin: false })
    )
    bootstrapThemeFromCache()
    expect(root().getAttribute('data-theme')).toBe('dark')
    expect(root().getAttribute('data-theme-plugin')).toBeNull()
  })
})

describe('主题动效（motion）', () => {
  it('白名单预设写成 data-motion-* 属性，speed 映射成时长倍率', () => {
    applyPluginTheme('plugin:motion', {
      motion: { 'bubble-enter': 'jelly', toggle: 'glass', 'background-flow': 'sheen', speed: 'slow' }
    })
    expect(root().getAttribute('data-motion-bubble-enter')).toBe('jelly')
    expect(root().getAttribute('data-motion-toggle')).toBe('glass')
    expect(root().getAttribute('data-motion-background-flow')).toBe('sheen')
    expect(root().getAttribute('data-motion-speed')).toBe('slow')
    expect(root().style.getPropertyValue('--motion-speed')).toBe('1.5')
  })

  it('未知键、未知预设与 CSS 逃逸写法都被丢弃，不进 DOM', () => {
    applyPluginTheme('plugin:motion', {
      motion: {
        cursor: 'jelly',
        'bubble-enter': 'bounce 1s; } body {',
        toggle: 'default;}',
        speed: 'turbo'
      } as Record<string, string>
    })
    expect(root().getAttribute('data-motion-bubble-enter')).toBeNull()
    expect(root().getAttribute('data-motion-toggle')).toBeNull()
    expect(root().getAttribute('data-motion-speed')).toBeNull()
    expect(root().style.getPropertyValue('--motion-speed')).toBe('')
  })

  it('没有 motion 字段 = 不动效；切回内置主题会清掉动效属性', () => {
    applyPluginTheme('plugin:motion', { motion: { 'bubble-enter': 'pop', speed: 'fast' } })
    expect(root().getAttribute('data-motion-bubble-enter')).toBe('pop')
    applyPluginTheme('plugin:plain', { colors: { 'primary-color': '#123456' } })
    expect(root().getAttribute('data-motion-bubble-enter')).toBeNull()
    expect(root().style.getPropertyValue('--motion-speed')).toBe('')
    applyPluginTheme('plugin:motion', { motion: { 'bubble-enter': 'pop' } })
    applyBuiltinTheme('default')
    expect(root().getAttribute('data-motion-bubble-enter')).toBeNull()
  })

  it('装前预览也会套用动效，但不进缓存', () => {
    applyThemePreview({
      colors: { 'primary-color': '#5B6CE8' },
      motion: { 'background-flow': 'aurora', speed: 'fast' }
    })
    expect(root().getAttribute('data-motion-background-flow')).toBe('aurora')
    expect(root().style.getPropertyValue('--motion-speed')).toBe('0.7')
    const cache = JSON.parse(window.localStorage.getItem('xuyu-theme-cache-v1') ?? 'null')
    expect(cache).toBeNull()
  })

  it('首屏预应用能恢复缓存里的动效', () => {
    window.localStorage.setItem(
      'xuyu-theme-cache-v1',
      JSON.stringify({
        themeId: 'plugin:motion',
        colors: {},
        metrics: {},
        motion: { toggle: 'cyber', speed: 'normal' },
        plugin: true
      })
    )
    bootstrapThemeFromCache()
    expect(root().getAttribute('data-motion-toggle')).toBe('cyber')
    expect(root().style.getPropertyValue('--motion-speed')).toBe('1')
  })
})
