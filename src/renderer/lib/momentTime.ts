// 朋友圈动态时间显示（1.6.0）：微信式相对时间。
// 纯函数便于单测：now 可注入。

/** 秒级时间戳 → 「刚刚 / N 分钟前 / N 小时前 / 昨天 HH:mm / M月D日 / YYYY年M月D日」 */
export function formatMomentTime(createdAtSec: number, nowMs: number = Date.now()): string {
  const created = createdAtSec * 1000
  const diffMs = Math.max(0, nowMs - created)
  const minute = 60 * 1000
  const hour = 60 * minute
  if (diffMs < minute) return '刚刚'
  if (diffMs < hour) return `${Math.floor(diffMs / minute)} 分钟前`

  const now = new Date(nowMs)
  const date = new Date(created)
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  if (created >= startOfToday) return `${Math.floor(diffMs / hour)} 小时前`

  const hhmm = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  if (created >= startOfToday - 24 * hour) return `昨天 ${hhmm}`

  if (date.getFullYear() === now.getFullYear()) {
    return `${date.getMonth() + 1}月${date.getDate()}日`
  }
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
}

export interface MomentAuthorOption {
  id: string
  name: string
  avatar: string
}

/** 发布正文/图片的前端校验（与 Rust 侧一致，先在前端给出反馈） */
export function canPublishMoment(content: string, images: string[]): boolean {
  return content.trim().length > 0 || images.length > 0
}
