// 金额纯函数（1.5.1 红包/转账）：解析、格式化、打码、拼手气随机、AI 标记解析。
// 全部不依赖 React/IPC，方便单测。

export const MASKED_AMOUNT = '¥ **.**'

/** "12.34" / "12" → 分；非法或超范围返回 null。范围 0.01 ~ 9999.99 元 */
export function parseYuanToCents(input: string): number | null {
  const trimmed = input.trim()
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(trimmed)) return null
  const cents = Math.round(parseFloat(trimmed) * 100)
  if (!Number.isFinite(cents) || cents < 1 || cents > 999_999) return null
  return cents
}

/** 分 → "¥12.34" */
export function formatCents(cents: number): string {
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(cents)
  return `${sign}¥${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`
}

/** 拼手气拆出金额（分）：1 分 ~ 总额，双随机取平均偏向中间（像手气）。
 *  发送方按拆出金额入账，总额只是封面文案，账实永远一致。 */
export function randomLuckyCents(totalCents: number): number {
  if (totalCents <= 1) return Math.max(totalCents, 1)
  const biased = (Math.random() + Math.random()) / 2
  return Math.min(totalCents, Math.max(1, Math.round(biased * totalCents)))
}

export interface MoneyAction {
  kind: 'normal' | 'transfer'
  amountCents: number
  message: string
}

const MARKER = /\[\[(红包|转账|redpacket|transfer)\|(\d{1,4}(?:\.\d{1,2})?)\|([^\]|]{0,30})\]\]/g

/**
 * 从 AI 回复文本里提取主动发红包/转账的标记并剥离：
 *   [[红包|8.88|拿去买奶茶]] / [[转账|52|还你的钱]]
 * 返回净化后的文本与动作列表。
 */
export function extractMoneyActions(content: string): { text: string; actions: MoneyAction[] } {
  const actions: MoneyAction[] = []
  const text = content.replace(MARKER, (_all, kindRaw: string, amountRaw: string, messageRaw: string) => {
    const cents = parseYuanToCents(amountRaw)
    if (cents) {
      actions.push({
        kind: kindRaw === '转账' || kindRaw === 'transfer' ? 'transfer' : 'normal',
        amountCents: cents,
        message: messageRaw.trim()
      })
    }
    return ''
  })
  return { text: text.replace(/\n{3,}/g, '\n\n').trim(), actions }
}
