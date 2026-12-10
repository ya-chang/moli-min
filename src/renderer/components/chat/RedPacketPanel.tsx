// src/renderer/components/chat/RedPacketPanel.tsx
// 发红包/转账面板（1.5.1，微信式）+ 零钱账本（仅供娱乐）。
// 红包：普通 / 拼手气，自定义金额、祝福语、封面文案；转账：金额 + 留言。

import { useEffect, useRef, useState } from 'react'
import type { RedPacketMeta } from '@shared/types'
import { useLedgerStore } from '../../stores/ledgerStore'
import { formatCents, parseYuanToCents, randomLuckyCents } from '../../lib/money'
import './RedPacketPanel.css'

interface RedPacketPanelProps {
  onSend: (meta: RedPacketMeta) => void
  onClose: () => void
}

export function RedPacketPanel({ onSend, onClose }: RedPacketPanelProps): React.JSX.Element {
  const [tab, setTab] = useState<'red' | 'transfer'>('red')
  const [lucky, setLucky] = useState(false)
  const [amount, setAmount] = useState('')
  const [message, setMessage] = useState('')
  const [cover, setCover] = useState('')
  const [error, setError] = useState('')
  const [ledgerOpen, setLedgerOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const { balanceCents, entries, load, adjust } = useLedgerStore()

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const handleDown = (event: MouseEvent): void => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) onClose()
    }
    document.addEventListener('mousedown', handleDown)
    return () => document.removeEventListener('mousedown', handleDown)
  }, [onClose])

  const handleSend = (): void => {
    const cents = parseYuanToCents(amount)
    if (!cents) {
      setError('请输入 0.01 ~ 9999.99 元的金额')
      return
    }
    setError('')
    if (tab === 'transfer') {
      onSend({
        kind: 'transfer',
        amount: cents / 100,
        message: message.trim(),
        opened: true,
        status: 'pending'
      })
    } else if (lucky) {
      // 拼手气：拆出金额当场随机，支出按拆出金额入账；总额只作封面文案
      const luckyCents = randomLuckyCents(cents)
      onSend({
        kind: 'lucky',
        amount: luckyCents / 100,
        totalAmount: cents / 100,
        message: message.trim(),
        cover: cover.trim(),
        opened: false,
        status: 'received'
      })
    } else {
      onSend({
        kind: 'normal',
        amount: cents / 100,
        message: message.trim(),
        cover: cover.trim(),
        opened: false,
        status: 'received'
      })
    }
    onClose()
  }

  return (
    <div className="red-packet-panel" ref={wrapRef}>
      <div className="red-packet-panel__tabs">
        <button
          type="button"
          className={`red-packet-panel__tab ${tab === 'red' ? 'red-packet-panel__tab--active' : ''}`}
          onClick={() => setTab('red')}
        >
          红包
        </button>
        <button
          type="button"
          className={`red-packet-panel__tab ${tab === 'transfer' ? 'red-packet-panel__tab--active' : ''}`}
          onClick={() => setTab('transfer')}
        >
          转账
        </button>
        <button
          type="button"
          className="red-packet-panel__wallet"
          onClick={() => setLedgerOpen((open) => !open)}
          title="零钱账本（仅供娱乐）"
        >
          零钱 {formatCents(balanceCents)}
        </button>
      </div>

      {ledgerOpen && (
        <div className="ledger">
          <div className="ledger__head">
            <span>收支明细</span>
            <span className="ledger__fun">虚拟零钱 · 仅供娱乐</span>
          </div>
          <div className="ledger__list">
            {entries.length === 0 ? (
              <div className="ledger__empty">还没有收支记录</div>
            ) : (
              [...entries]
                .slice(-12)
                .reverse()
                .map((entry) => (
                  <div key={entry.id} className="ledger__row">
                    <span className="ledger__note">{entry.note || entry.kind}</span>
                    <span
                      className={`ledger__amount ${
                        entry.amountCents >= 0 ? 'ledger__amount--in' : 'ledger__amount--out'
                      }`}
                    >
                      {entry.amountCents >= 0 ? '+' : '-'}
                      {formatCents(Math.abs(entry.amountCents)).replace('¥', '¥')}
                    </span>
                  </div>
                ))
            )}
          </div>
          <div className="ledger__adjust">
            <button
              type="button"
              onClick={() => void adjust(1000, '手动调整（仅供娱乐）')}
            >
              +10 元
            </button>
            <button
              type="button"
              onClick={() => void adjust(-1000, '手动调整（仅供娱乐）')}
            >
              -10 元
            </button>
            <button
              type="button"
              onClick={() => void adjust(10000, '手动调整（仅供娱乐）')}
            >
              +100 元
            </button>
            <button
              type="button"
              onClick={() => void adjust(-10000, '手动调整（仅供娱乐）')}
            >
              -100 元
            </button>
          </div>
        </div>
      )}

      <div className="red-packet-panel__body">
        {tab === 'red' && (
          <label className="red-packet-panel__lucky">
            <input type="checkbox" checked={lucky} onChange={(event) => setLucky(event.target.checked)} />
            拼手气（拆开金额随机）
          </label>
        )}
        <div className="red-packet-panel__field">
          <span>{tab === 'transfer' ? '转账金额' : lucky ? '总金额' : '金额'}</span>
          <input
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="0.00"
            inputMode="decimal"
          />
        </div>
        <div className="red-packet-panel__field">
          <span>{tab === 'transfer' ? '留言' : '祝福语'}</span>
          <input
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            maxLength={30}
            placeholder={tab === 'transfer' ? '给对方留言（可空）' : '恭喜发财（可空）'}
          />
        </div>
        {tab === 'red' && (
          <div className="red-packet-panel__field">
            <span>封面文案</span>
            <input
              value={cover}
              onChange={(event) => setCover(event.target.value)}
              maxLength={12}
              placeholder="卡片大字（可空）"
            />
          </div>
        )}
        {error ? <div className="red-packet-panel__error">{error}</div> : null}
        <button type="button" className="red-packet-panel__send" onClick={handleSend}>
          {tab === 'transfer' ? '转账' : '塞钱进红包'}
        </button>
      </div>
    </div>
  )
}
