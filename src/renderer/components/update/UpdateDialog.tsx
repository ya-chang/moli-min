// src/renderer/components/update/UpdateDialog.tsx
// 发现新版本时由用户决定是否更新；不自动下载、不自动安装。

import { useState, useCallback, useRef } from 'react'
import { checkForUpdates, type UpdateCheckResult } from '../../services/updater'
import { useOverlay, useEscapeStack } from '../../anim/useOverlay'
import { useEdgeGlow } from './useEdgeGlow'
import './UpdateDialog.css'

interface UpdateDialogProps {
  info: UpdateCheckResult | null
  onDismiss: () => void
}

export function UpdateDialog({ info, onDismiss }: UpdateDialogProps): React.JSX.Element | null {
  const [installing, setInstalling] = useState(false)
  const [error, setError] = useState('')
  const overlay = useOverlay()
  const glow = useEdgeGlow(!!info, 'apple', false)

  const dismiss = useCallback(() => {
    overlay.reset()
    overlay.close(onDismiss)
  }, [overlay, onDismiss])

  // p30 Esc 关最上层并回焦（更新弹窗是当前最上层模态）
  useEscapeStack(!!info && !installing, dismiss)

  if (!info) return null

  const handleInstall = async (): Promise<void> => {
    if (installing) return
    setInstalling(true)
    setError('')
    const result = await checkForUpdates({ install: true })
    setInstalling(false)
    if (result?.installed) {
      onDismiss()
      return
    }
    setError('更新失败或已是最新版本，请稍后重试')
  }

  return (
    <div className="update-dialog__overlay" role="presentation">
      <div className="update-dialog" role="dialog" aria-modal="true" aria-labelledby="update-dialog-title">
        <canvas ref={glow.canvasRef} className="update-dialog__glow" aria-hidden="true" />
        <div className="update-dialog__header">
          <span className="update-dialog__icon" aria-hidden="true">↻</span>
          <h2 id="update-dialog-title" className="update-dialog__title">发现新版本</h2>
        </div>

        <p className="update-dialog__version">
          当前应用有新版本 <strong>{info.version}</strong> 可供安装。
        </p>

        {info.notes ? (
          <pre className="update-dialog__notes">{info.notes}</pre>
        ) : null}

        {error ? <p className="update-dialog__error" role="alert">{error}</p> : null}

        <p className="update-dialog__hint">
          安装期间应用会退出，完成后自动重启。你的角色与聊天数据会保留。
        </p>

        <div className="update-dialog__actions">
          <button
            ref={overlay.setTrigger}
            type="button"
            className="update-dialog__btn update-dialog__btn--later"
            onClick={dismiss}
            disabled={installing}
          >
            稍后再说
          </button>
          <button
            type="button"
            className="update-dialog__btn update-dialog__btn--install"
            onClick={() => void handleInstall()}
            disabled={installing}
          >
            {installing ? '正在安装…' : '立即更新'}
          </button>
        </div>
      </div>
    </div>
  )
}
