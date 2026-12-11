// src/renderer/components/update/UpdateDialog.tsx
// 发现新版本时由用户决定是否更新；不自动下载、不自动安装。

import { useState } from 'react'
import { checkForUpdates, type UpdateCheckResult } from '../../services/updater'
import { RefreshIcon } from '../icons/Icons'
import './UpdateDialog.css'

interface UpdateDialogProps {
  info: UpdateCheckResult | null
  onDismiss: () => void
  /** 用户选择「跳过这个版本」：调用方负责记住版本号，下次启动不再弹 */
  onSkip?: (version: string) => void
}

export function UpdateDialog({ info, onDismiss, onSkip }: UpdateDialogProps): React.JSX.Element | null {
  const [installing, setInstalling] = useState(false)
  const [error, setError] = useState('')
  const [percent, setPercent] = useState<number | null>(null)

  if (!info) return null

  const handleInstall = async (): Promise<void> => {
    if (installing) return
    setInstalling(true)
    setError('')
    setPercent(0)
    const result = await checkForUpdates({
      install: true,
      onProgress: ({ downloaded, total }) => {
        if (!total || total <= 0) {
          // 服务端没给 Content-Length 时只能显示已下载量，避免进度条假装 0%
          setPercent(null)
          return
        }
        setPercent(Math.min(100, Math.round((downloaded / total) * 100)))
      }
    })
    setInstalling(false)
    if (result?.installed) {
      onDismiss()
      return
    }
    setPercent(null)
    setError('更新失败或已是最新版本，请稍后重试')
  }

  return (
    <div className="update-dialog__overlay" role="presentation">
      <div className="update-dialog" role="dialog" aria-modal="true" aria-labelledby="update-dialog-title">
        <div className="update-dialog__header">
          <span className="update-dialog__icon"><RefreshIcon size={16} /></span>
          <h2 id="update-dialog-title" className="update-dialog__title">发现新版本</h2>
        </div>

        <p className="update-dialog__version">
          当前应用有新版本 <strong>{info.version}</strong> 可供安装。
        </p>

        {info.notes ? (
          <pre className="update-dialog__notes">{info.notes}</pre>
        ) : null}

        {error ? <p className="update-dialog__error" role="alert">{error}</p> : null}

        {installing ? (
          <div className="update-dialog__progress" role="status" aria-live="polite">
            <div className="update-dialog__progress-track">
              <div
                className={`update-dialog__progress-bar ${percent === null ? 'update-dialog__progress-bar--indeterminate' : ''}`}
                style={percent === null ? undefined : { width: `${percent}%` }}
              />
            </div>
            <span className="update-dialog__progress-text">
              {percent === null ? '正在下载安装包…' : `正在下载 ${percent}%`}
            </span>
          </div>
        ) : (
          <p className="update-dialog__hint">
            安装期间应用会退出，完成后自动重启。你的角色与聊天数据会保留。
          </p>
        )}

        <div className="update-dialog__actions">
          <button
            type="button"
            className="update-dialog__btn update-dialog__btn--later"
            onClick={onDismiss}
            disabled={installing}
          >
            稍后再说
          </button>
          {onSkip ? (
            <button
              type="button"
              className="update-dialog__btn update-dialog__btn--skip"
              onClick={() => onSkip(info.version)}
              disabled={installing}
            >
              跳过此版本
            </button>
          ) : null}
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
