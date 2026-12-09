// 碰一碰彩蛋：双击对方头像后，对方「碰回来」的本地彩蛋逻辑。
// 纯函数 + 注入随机数，便于测试确定性；不走模型，断网也能演（B 案例）。

export interface PatReply {
  kind: 'none' | 'pat' | 'egg'
  /** 碰回来 / 彩蛋时的展示文案 */
  text: string
  /** 碰回来时的后缀（如「小脑袋」） */
  suffix: string
}

const EGG_LINES = [
  '✨ 被你碰出彩蛋啦！今天也要开开心心的~',
  '🎁 碰出隐藏彩蛋！奖励你一朵小红花~',
  '🌟 手气不错，碰出一颗小星星送给你~'
]

/**
 * 根据随机数决定对方的反应：
 * - roll < 0.10：稀有彩蛋（对方说话）
 * - roll < 0.55：对方碰回来（碰一碰消息）
 * - 其余：没有反应（保持彩蛋的惊喜感）
 */
export function pickPatReply(roll: number, targetName: string, suffix: string): PatReply {
  const safeRoll = Number.isFinite(roll) ? Math.min(Math.max(roll, 0), 0.999999) : 0
  const safeSuffix = suffix.trim() || '小脑袋'
  if (safeRoll < 0.1) {
    const index = Math.min(
      EGG_LINES.length - 1,
      Math.floor((safeRoll / 0.1) * EGG_LINES.length)
    )
    return { kind: 'egg', text: EGG_LINES[index], suffix: safeSuffix }
  }
  if (safeRoll < 0.55) {
    return {
      kind: 'pat',
      text: `${targetName}碰了碰你的${safeSuffix}`,
      suffix: safeSuffix
    }
  }
  return { kind: 'none', text: '', suffix: safeSuffix }
}
