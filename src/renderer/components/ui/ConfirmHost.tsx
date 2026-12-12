// src/renderer/components/ui/ConfirmHost.tsx
// 全局确认框宿主：挂在 App 根部，配合 stores/confirmStore 使用。
// 纯应用内弹窗（不再依赖 window.confirm），Esc / 点遮罩 = 取消。

import { useEffect } from 'react'
import { useConfirmStore } from '../../stores/confirmStore'
import './ConfirmHost.css'

export function ConfirmHost(): React.JSX.Element {
  const pending = useConfirmStore((s) => s.pending)
  const answer = useConfirmStore((s) => s.answer)

  useEffect(() => {
    if (!pending) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        answer(false)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [pending, answer])

  if (!pending) return <></>

  return (
    <div
      className="confirm-host__overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) answer(false)
      }}
    >
      <div className="confirm-host__dialog" role="alertdialog" aria-modal="true" aria-label="确认操作">
        <div className="confirm-host__message">{pending.message}</div>
        <div className="confirm-host__actions">
          <button
            type="button"
            className="confirm-host__btn confirm-host__btn--cancel"
            onClick={() => answer(false)}
            autoFocus
          >
            取消
          </button>
          <button
            type="button"
            className={`confirm-host__btn confirm-host__btn--ok ${pending.danger ? 'confirm-host__btn--danger' : ''}`}
            onClick={() => answer(true)}
          >
            确定
          </button>
        </div>
      </div>
    </div>
  )
}
