// src/renderer/components/plugins/PluginParamPanel.tsx
// 主题插件可视化调参面板（2026-12-12 契约扩展）：
// 按包内声明的 params（默认值/范围/说明）渲染控件，改完立即生效并持久化，
// 卸载重装后自定义值仍在（settings.json 的 pluginParams.<id>）。值全部是数据，不执行任何代码。

import { useMemo, useState } from 'react'
import type { PluginParamDecl, ThemePayload } from '../../lib/pluginTheme'
import {
  defaultParamValues,
  normalizeParamValue,
  type PluginParamValues
} from '../../lib/pluginParams'
import { usePluginStore } from '../../stores/pluginStore'
import { CloseIcon } from '../icons/Icons'
import './PluginParamPanel.css'

interface Props {
  pluginId: string
  pluginName: string
  payload: ThemePayload
  onClose: () => void
}

function pxRange(decl: PluginParamDecl): { min: number; max: number; step: number } {
  const parse = (value: string | undefined, fallback: number): number => {
    const number = Number.parseFloat(value ?? '')
    return Number.isFinite(number) ? number : fallback
  }
  return {
    min: parse(decl.min, 0),
    max: parse(decl.max, 32),
    step: parse(decl.step, 1)
  }
}

/** 可视化调参面板：number → 滑杆，enum → 选项按钮，color → 取色器。 */
export function PluginParamPanel({ pluginId, pluginName, payload, onClose }: Props): React.JSX.Element | null {
  const decls = useMemo(() => payload.params ?? [], [payload.params])
  const savedValues = usePluginStore((state) => state.paramValues[pluginId])
  const setParamValues = usePluginStore((state) => state.setParamValues)
  const [values, setValues] = useState<PluginParamValues>(() => ({
    ...defaultParamValues(decls),
    ...(savedValues ?? {})
  }))

  if (!decls.length) return null

  const update = (decl: PluginParamDecl, raw: string): void => {
    const next = { ...values, [decl.key]: normalizeParamValue(decl, raw) }
    setValues(next)
    void setParamValues(pluginId, next)
  }

  const reset = (): void => {
    const next = defaultParamValues(decls)
    setValues(next)
    void setParamValues(pluginId, next)
  }

  return (
    <div className="param-overlay" role="dialog" aria-label={`${pluginName} 参数设置`}>
      <div className="param-card">
        <div className="param-card__header">
          <h3 className="param-card__title">「{pluginName}」参数设置</h3>
          <button className="param-card__close" onClick={onClose} aria-label="关闭">
            <CloseIcon size={12} />
          </button>
        </div>
        <p className="param-card__hint">改动立即生效并保存；重启后依然保留。</p>
        <div className="param-card__list">
          {decls.map((decl) => (
            <div className="param-row" key={decl.key}>
              <div className="param-row__text">
                <label className="param-row__label" htmlFor={`param-${decl.key}`}>
                  {decl.label}
                </label>
                {decl.desc ? <div className="param-row__desc">{decl.desc}</div> : null}
              </div>
              <div className="param-row__control">
                {decl.type === 'number' && (
                  <div className="param-row__range">
                    <input
                      id={`param-${decl.key}`}
                      type="range"
                      min={pxRange(decl).min}
                      max={pxRange(decl).max}
                      step={pxRange(decl).step}
                      value={Number.parseFloat(values[decl.key] ?? decl.default) || 0}
                      onChange={(event) => update(decl, `${event.target.value}px`)}
                    />
                    <span className="param-row__value">{values[decl.key] ?? decl.default}</span>
                  </div>
                )}
                {decl.type === 'enum' && (
                  <div className="param-row__options" role="radiogroup" aria-label={decl.label}>
                    {(decl.options ?? []).map((option) => (
                      <button
                        key={option}
                        type="button"
                        role="radio"
                        aria-checked={(values[decl.key] ?? decl.default) === option}
                        className={`param-chip ${(values[decl.key] ?? decl.default) === option ? 'param-chip--active' : ''}`}
                        onClick={() => update(decl, option)}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                )}
                {decl.type === 'color' && (
                  <div className="param-row__color">
                    <input
                      id={`param-${decl.key}`}
                      type="color"
                      value={values[decl.key] ?? decl.default}
                      onChange={(event) => update(decl, event.target.value)}
                    />
                    <span className="param-row__value">{values[decl.key] ?? decl.default}</span>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="param-card__footer">
          <button className="param-btn" onClick={reset}>
            恢复默认
          </button>
          <button className="param-btn param-btn--primary" onClick={onClose}>
            完成
          </button>
        </div>
      </div>
    </div>
  )
}
