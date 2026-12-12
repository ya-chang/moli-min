// src/renderer/stores/confirmStore.ts
// 全局确认框（2026-12-12）：替代 window.confirm。
// 根因：Tauri v2 的 WebView2 对 JS 原生 confirm 的宿主处理会无条件 Accept()，
// 返回值恒为 true——插件卸载点「取消」仍会被卸载（删除消息/删除对象同理）。
// 这里用应用内确认框 + Promise 返回真实选择，卸载/删除类操作必须经它确认。

import { create } from 'zustand'

interface PendingConfirm {
  message: string
  danger: boolean
  resolve: (ok: boolean) => void
}

interface ConfirmState {
  pending: PendingConfirm | null
  ask: (message: string, options?: { danger?: boolean }) => Promise<boolean>
  answer: (ok: boolean) => void
}

export const useConfirmStore = create<ConfirmState>((set, get) => ({
  pending: null,

  ask: (message, options) =>
    new Promise<boolean>((resolve) => {
      // 已有未决确认框时先按「取消」结掉旧的，避免两个 Promise 叠加
      const previous = get().pending
      if (previous) previous.resolve(false)
      set({ pending: { message, danger: options?.danger ?? false, resolve } })
    }),

  answer: (ok) => {
    const pending = get().pending
    if (!pending) return
    set({ pending: null })
    pending.resolve(ok)
  }
}))

/** 任意组件里调用：const ok = await confirmAction('确定卸载？', { danger: true }) */
export const confirmAction = (message: string, options?: { danger?: boolean }): Promise<boolean> =>
  useConfirmStore.getState().ask(message, options)
