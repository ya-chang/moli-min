// src/renderer/components/plugins/FuseProgressBar.tsx
// 引信爆燃进度条（2026-12-12）
// 视觉改编自 xiaxia-motion-library「一条进度条的 10 种等法」之 27-progress-fuse.js
// （MIT License，Copyright (c) xiaxia-motion-library contributors）：
// 麻绳引信（斜纹）→ 烧蚀红橙余烬渐变 → 燃点白金星芒 + 十字闪光 + 火星 + 青烟
// → 右端黄铜雷管帽（警戒斜纹 + 击针顶帽）→ 100% 终爆火环。
// 原实现是 Canvas + hash1 确定性粒子（无 Math.random）；这里改写为纯 CSS
// （关键帧动画同样确定性，无随机数），便于在插件安装按钮位内联使用。

import type { JSX } from 'react'
import './FuseProgressBar.css'

interface FuseProgressBarProps {
  /** 0-100 */
  percent: number
  label?: string
}

export function FuseProgressBar({ percent, label }: FuseProgressBarProps): JSX.Element {
  const clamped = Math.max(0, Math.min(100, percent))
  const burning = clamped > 0 && clamped < 100
  return (
    <div
      className={`fuse-bar ${clamped >= 100 ? 'fuse-bar--done' : ''}`}
      role="progressbar"
      aria-label={label || '安装进度'}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
    >
      <div className="fuse-bar__track">
        <div className="fuse-bar__rope" />
        <div className="fuse-bar__ember" style={{ width: `${clamped}%` }} />
        {burning && (
          <div className="fuse-bar__tip" style={{ left: `${clamped}%` }}>
            <span className="fuse-bar__core" />
            <span className="fuse-bar__flare fuse-bar__flare--h" />
            <span className="fuse-bar__flare fuse-bar__flare--v" />
            {[1, 2, 3, 4, 5, 6].map((index) => (
              <span key={index} className={`fuse-bar__spark fuse-bar__spark--${index}`} />
            ))}
            {[1, 2, 3].map((index) => (
              <span key={index} className={`fuse-bar__smoke fuse-bar__smoke--${index}`} />
            ))}
          </div>
        )}
        <div className="fuse-bar__cap">
          <span className="fuse-bar__cap-pin" />
        </div>
        {clamped >= 100 && <div className="fuse-bar__burst" />}
      </div>
      {label ? (
        <div className="fuse-bar__label">{clamped >= 100 ? `${label} 完成` : `${label} ${Math.round(clamped)}%`}</div>
      ) : null}
    </div>
  )
}
