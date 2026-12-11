// src/renderer/components/plugins/PluginInstallDialog.tsx
// 安装插件的三种方式：拖入（页面级）、选择本地文件、粘贴 URL。

import { useState } from 'react'
import { usePluginStore } from '../../stores/pluginStore'
import { CloseIcon } from '../icons/Icons'
import './PluginCenter.css'

interface PluginInstallDialogProps {
  onClose: () => void
  onInstalled?: (name: string) => void
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function PluginInstallDialog({ onClose, onInstalled }: PluginInstallDialogProps): React.JSX.Element {
  const installUrl = usePluginStore((s) => s.installUrl)
  const installDialog = usePluginStore((s) => s.installDialog)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const run = async (task: () => Promise<{ name: string }>): Promise<void> => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const info = await task()
      onInstalled?.(info.name)
      onClose()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="plugin-dialog__overlay" onClick={onClose}>
      <div className="plugin-dialog" onClick={(event) => event.stopPropagation()}>
        <div className="plugin-dialog__header">
          <h3>安装插件</h3>
          <button className="plugin-dialog__close" onClick={onClose} aria-label="关闭">
            <CloseIcon size={12} />
          </button>
        </div>

        <div className="plugin-dialog__body">
          <div className="plugin-dialog__drop">
            把 <code>.xuyu-plugin</code> 文件直接拖进这个页面也可以安装
          </div>

          <div className="plugin-dialog__row">
            <button
              className="plugin-btn"
              disabled={busy}
              onClick={() => void run(() => installDialog())}
            >
              选择本地文件…
            </button>
            <span className="plugin-dialog__hint">支持 .xuyu-plugin / .zip</span>
          </div>

          <div className="plugin-dialog__divider">或从链接安装</div>

          <div className="plugin-dialog__row">
            <input
              className="plugin-input"
              type="text"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://.../sakura.xuyu-plugin"
              spellCheck={false}
            />
            <button
              className="plugin-btn"
              disabled={busy || !url.trim()}
              onClick={() => void run(() => installUrl(url.trim()))}
            >
              {busy ? '安装中…' : '安装'}
            </button>
          </div>

          {error && <p className="plugin-error" role="alert">{error}</p>}
          <p className="plugin-dialog__hint">
            安装前会校验类型、版本与资源大小；未知类型、超大图片、含 ../ 路径的包会被直接拒绝。
          </p>
        </div>
      </div>
    </div>
  )
}
