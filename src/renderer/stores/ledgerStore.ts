// src/renderer/stores/ledgerStore.ts
// 虚拟零钱账本（1.5.1，仅供娱乐）：余额 + 收支流水，走 IPC 与 Rust 账本同步。

import { create } from 'zustand'
import type { LedgerEntry, LedgerState } from '@shared/types'

interface LedgerStoreState {
  balanceCents: number
  entries: LedgerEntry[]
  loaded: boolean
  load: () => Promise<void>
  record: (params: {
    direction: 'income' | 'expense'
    kind: 'red_packet' | 'lucky' | 'transfer'
    amountCents: number
    note: string
  }) => Promise<void>
  adjust: (deltaCents: number, note: string) => Promise<void>
}

function applyState(state: LedgerStoreState, data: LedgerState | null): Partial<LedgerStoreState> {
  if (!data) return {}
  return { balanceCents: data.balanceCents, entries: data.entries, loaded: true }
}

export const useLedgerStore = create<LedgerStoreState>((set, get) => ({
  balanceCents: 520_00,
  entries: [],
  loaded: false,

  load: async (): Promise<void> => {
    try {
      const data = (await window.electronAPI?.invoke('redpacket:ledger')) as LedgerState | null
      set(applyState(get(), data))
    } catch {
      /* 账本读不到不阻塞聊天 */
    }
  },

  record: async ({ direction, kind, amountCents, note }): Promise<void> => {
    try {
      const data = (await window.electronAPI?.invoke('redpacket:record', {
        params: { direction, kind, amountCents, note }
      })) as LedgerState | null
      set(applyState(get(), data))
    } catch {
      /* 仅供娱乐，记账失败不打断交互 */
    }
  },

  adjust: async (deltaCents, note): Promise<void> => {
    try {
      const data = (await window.electronAPI?.invoke('redpacket:adjust', {
        params: { deltaCents, note }
      })) as LedgerState | null
      set(applyState(get(), data))
    } catch {
      /* 同上 */
    }
  }
}))
