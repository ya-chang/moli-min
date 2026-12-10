// src/renderer/components/chat/RedPacket.tsx
// 红包/转账卡片（1.5.1，微信式）：
// - 红包：未拆金额打码 "¥ **.**"，点击拆包动画后显示金额（留痕可回看）
// - 转账：金额明示 + 状态流转（待收款 → 收款 / 退还），按钮只在收款方一侧
// - 账本：用户发=发送时已记支出；拆 AI 红包/收 AI 转账=此刻记收入（仅供娱乐）

import { useState } from 'react'
import type { RedPacketMeta } from '@shared/types'
import { useLedgerStore } from '../../stores/ledgerStore'
import { formatCents, MASKED_AMOUNT } from '../../lib/money'
import './RedPacket.css'

interface RedPacketProps {
  meta: RedPacketMeta
  isUser: boolean
  onMetaChange: (patch: Partial<RedPacketMeta>) => void
}

const STATUS_TEXT: Record<RedPacketMeta['status'], string> = {
  pending: '待收款',
  received: '已收款',
  refunded: '已退还'
}

export function RedPacket({ meta, isUser, onMetaChange }: RedPacketProps): React.JSX.Element {
  const [animating, setAnimating] = useState(false)
  const record = useLedgerStore((state) => state.record)

  // ---- 转账卡片 ----
  if (meta.kind === 'transfer') {
    return (
      <div className={`transfer-card ${isUser ? 'transfer-card--out' : 'transfer-card--in'}`}>
        <div className="transfer-card__head">转账</div>
        <div className="transfer-card__amount">{formatCents(Math.round(meta.amount * 100))}</div>
        {meta.message ? <div className="transfer-card__note">{meta.message}</div> : null}
        <div className="transfer-card__foot">
          {meta.status === 'pending' && !isUser ? (
            <span className="transfer-card__actions">
              <button
                type="button"
                className="transfer-card__btn transfer-card__btn--receive"
                onClick={() => {
                  onMetaChange({ status: 'received' })
                  void record({
                    direction: 'income',
                    kind: 'transfer',
                    amountCents: Math.round(meta.amount * 100),
                    note: '收到转账'
                  })
                }}
              >
                收款
              </button>
              <button
                type="button"
                className="transfer-card__btn transfer-card__btn--refund"
                onClick={() => onMetaChange({ status: 'refunded' })}
              >
                退还
              </button>
            </span>
          ) : (
            <span className={`transfer-card__status transfer-card__status--${meta.status}`}>
              {isUser && meta.status === 'pending' ? '等待对方收款' : STATUS_TEXT[meta.status]}
            </span>
          )}
        </div>
      </div>
    )
  }

  // ---- 红包卡片 ----
  const opened = meta.opened
  const handleOpen = (): void => {
    if (opened || animating) return
    setAnimating(true)
    window.setTimeout(() => {
      setAnimating(false)
      onMetaChange({ opened: true })
      if (!isUser) {
        void record({
          direction: 'income',
          kind: meta.kind === 'lucky' ? 'lucky' : 'red_packet',
          amountCents: Math.round(meta.amount * 100),
          note: meta.kind === 'lucky' ? '拆开手气红包' : '拆开红包'
        })
      }
    }, 420)
  }

  return (
    <div
      className={`red-packet ${opened ? 'red-packet--opened' : ''} ${animating ? 'red-packet--opening' : ''}`}
      onClick={handleOpen}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') handleOpen()
      }}
    >
      <div className="red-packet__icon">{opened ? '🧧' : '💰'}</div>
      <div className="red-packet__info">
        <div className="red-packet__cover">
          {meta.cover || meta.message || (meta.kind === 'lucky' ? '拼手气红包' : '恭喜发财')}
        </div>
        <div className="red-packet__amount">
          {opened ? formatCents(Math.round(meta.amount * 100)) : animating ? '拆开中…' : MASKED_AMOUNT}
        </div>
        {opened && meta.kind === 'lucky' && meta.totalAmount ? (
          <div className="red-packet__lucky">手气红包 · 总额 {formatCents(Math.round(meta.totalAmount * 100))}</div>
        ) : null}
        {!opened ? <div className="red-packet__hint">点击拆开</div> : null}
      </div>
    </div>
  )
}
