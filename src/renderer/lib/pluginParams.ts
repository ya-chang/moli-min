// src/renderer/lib/pluginParams.ts
// 插件可调参数（2026-12-12 契约扩展）：包内声明参数（默认值/范围/说明），
// 用户在插件中心可视化调参并持久化到 settings.json 的 pluginParams.<插件id>。
// 这里只做纯函数：校验 / 归一 / 合并进主题载荷；DOM 应用走 pluginTheme.ts。

import {
  THEME_COLOR_KEYS,
  THEME_COMPONENT_GROUPS,
  THEME_DENSITY_PRESETS,
  THEME_LAYOUT_KEYS,
  THEME_LAYOUT_PX_RANGES,
  THEME_METRIC_KEYS,
  THEME_MOTION_PRESETS,
  type PluginParamDecl,
  type ThemePayload
} from './pluginTheme'

/** 参数取值字典：key → 与 target 同格式的值（数字+px / 颜色 / 枚举名）。 */
export type PluginParamValues = Record<string, string>

const COLOR_PATTERN = /^(#[0-9a-fA-F]{3}|#[0-9a-fA-F]{4}|#[0-9a-fA-F]{6}|#[0-9a-fA-F]{8}|(rgb|rgba|hsl|hsla)\([0-9.,%\s]+\))$/
const KEY_PATTERN = /^[a-z][a-z0-9-]{0,31}$/
const MAX_PARAMS = 16

export const THEME_COMPONENT_SLOTS: readonly string[] = [
  ...THEME_COMPONENT_GROUPS.toolbar,
  ...THEME_COMPONENT_GROUPS.actionRow
]

/** target 必须是「段.键」且键落在该段白名单；与 theme.rs 的 validate_params 保持一致。 */
export function isParamTarget(target: string): boolean {
  const trimmed = target.trim()
  const dot = trimmed.indexOf('.')
  if (dot <= 0 || dot === trimmed.length - 1) return false
  const section = trimmed.slice(0, dot)
  const key = trimmed.slice(dot + 1)
  switch (section) {
    case 'colors':
      return (THEME_COLOR_KEYS as readonly string[]).includes(key)
    case 'metrics':
      return (THEME_METRIC_KEYS as readonly string[]).includes(key)
    case 'layout':
      return (THEME_LAYOUT_KEYS as readonly string[]).includes(key)
    case 'motion':
      return key in THEME_MOTION_PRESETS
    default:
      return false
  }
}

function pxNumber(value: string): number | null {
  const match = /^([\d.]+)px$/.test(value.trim()) ? Number.parseFloat(value) : NaN
  return Number.isFinite(match) ? match : null
}

/** 归一化单个参数取值：越界钳位 / 非法回退默认值，保证写进 DOM 的永远是数据值。 */
export function normalizeParamValue(decl: PluginParamDecl, raw: string): string {
  const value = (raw ?? '').trim()
  if (decl.type === 'color') {
    return COLOR_PATTERN.test(value) ? value : decl.default
  }
  if (decl.type === 'enum') {
    return (decl.options ?? []).includes(value) ? value : decl.default
  }
  // number：数字 + px，按 min/max 钳位
  const number = pxNumber(value)
  if (number === null) return decl.default
  const low = decl.min ? pxNumber(decl.min) : null
  const high = decl.max ? pxNumber(decl.max) : null
  const clamped = Math.min(high ?? Infinity, Math.max(low ?? -Infinity, number))
  return `${clamped}px`
}

/** 校验参数声明本身（前端兜底，后端已校验）；返回错误文案列表，空数组 = 合法。 */
export function validateParamDecls(decls: unknown): { params: PluginParamDecl[]; errors: string[] } {
  const errors: string[] = []
  const params: PluginParamDecl[] = []
  if (!Array.isArray(decls)) return { params, errors: ['params 必须是数组'] }
  if (decls.length > MAX_PARAMS) errors.push(`params 数量超过上限（${MAX_PARAMS}）`)
  for (const raw of decls.slice(0, MAX_PARAMS)) {
    const decl = raw as Partial<PluginParamDecl>
    const key = typeof decl.key === 'string' ? decl.key.trim() : ''
    const label = typeof decl.label === 'string' ? decl.label.trim() : ''
    const type = decl.type
    const target = typeof decl.target === 'string' ? decl.target.trim() : ''
    const fallback = `${key || '?'}`
    if (!KEY_PATTERN.test(key)) {
      errors.push(`${fallback}: key 必须是小写字母/数字/短横线（≤32 字符）`)
      continue
    }
    if (params.some((p) => p.key === key)) {
      errors.push(`${fallback}: key 重复`)
      continue
    }
    if (!label || label.length > 40) {
      errors.push(`${fallback}: label 必须为 1~40 个字符`)
      continue
    }
    if (type !== 'number' && type !== 'enum' && type !== 'color') {
      errors.push(`${fallback}: type 只能是 number / enum / color`)
      continue
    }
    if (!isParamTarget(target)) {
      errors.push(`${fallback}: target 不在白名单内`)
      continue
    }
    const section = target.split('.')[0]
    const defaultOk =
      type === 'color'
        ? COLOR_PATTERN.test((decl.default ?? '').trim())
        : type === 'number'
          ? pxNumber(decl.default ?? '') !== null
          : (decl.options ?? []).includes((decl.default ?? '').trim())
    if (!defaultOk) {
      errors.push(`${fallback}: default 不合法`)
      continue
    }
    if (type === 'number' && section === 'colors') {
      errors.push(`${fallback}: type 与 target 段不匹配`)
      continue
    }
    if (type === 'color' && section !== 'colors') {
      errors.push(`${fallback}: type 与 target 段不匹配`)
      continue
    }
    params.push({
      key,
      label,
      desc: typeof decl.desc === 'string' ? decl.desc.trim() : '',
      type,
      target: `${section}.${target.split('.')[1]}`,
      default: (decl.default ?? '').trim(),
      min: typeof decl.min === 'string' ? decl.min.trim() : undefined,
      max: typeof decl.max === 'string' ? decl.max.trim() : undefined,
      step: typeof decl.step === 'string' ? decl.step.trim() : undefined,
      options: Array.isArray(decl.options) ? decl.options.map((o) => String(o).trim()) : undefined
    })
  }
  return { params, errors }
}

/** 把参数取值合并进主题载荷（colors/metrics/layout/motion 四段），返回新载荷，不改原对象。 */
export function applyParamsToPayload(
  payload: ThemePayload,
  decls: PluginParamDecl[],
  values: PluginParamValues
): ThemePayload {
  const next: ThemePayload = {
    ...payload,
    colors: { ...(payload.colors ?? {}) },
    metrics: { ...(payload.metrics ?? {}) },
    motion: { ...(payload.motion ?? {}) },
    layout: { ...(payload.layout ?? {}) }
  }
  for (const decl of decls) {
    const raw = values[decl.key]
    const value = normalizeParamValue(decl, raw ?? decl.default)
    const dot = decl.target.indexOf('.')
    const section = decl.target.slice(0, dot)
    const key = decl.target.slice(dot + 1)
    if (section === 'colors') next.colors![key] = value
    else if (section === 'metrics') next.metrics![key] = value
    else if (section === 'motion') next.motion![key] = value
    else if (section === 'layout') next.layout![key] = value
  }
  return next
}

/** 参数默认值字典：卸载重装 / 清空自定义后回到包内默认。 */
export function defaultParamValues(decls: PluginParamDecl[]): PluginParamValues {
  const values: PluginParamValues = {}
  for (const decl of decls) values[decl.key] = normalizeParamValue(decl, decl.default)
  return values
}
