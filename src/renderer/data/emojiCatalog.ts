// 内置表情清单（默认内置小表情）：文件名即 Unicode 码点，可插在文字后面随文本内联渲染。
// 素材为用户提供的原创动图（48x48 GIF），随前端打包分发。
export interface EmojiItem {
  char: string
  name: string
  file: string
}

export const EMOJI_LIST: EmojiItem[] = [
  { char: '😀', name: '嘿嘿', file: '1f600.gif' },
  { char: '😃', name: '哈哈', file: '1f603.gif' },
  { char: '😄', name: '大笑', file: '1f604.gif' },
  { char: '😁', name: '嘻嘻', file: '1f601.gif' },
  { char: '😆', name: '斜眼笑', file: '1f606.gif' },
  { char: '😅', name: '苦笑', file: '1f605.gif' },
  { char: '🤣', name: '笑得满地打滚', file: '1f923.gif' },
  { char: '😂', name: '笑哭了', file: '1f602.gif' },
  { char: '🙂', name: '呵呵', file: '1f642.gif' },
  { char: '🙃', name: '倒脸', file: '1f643.gif' },
  { char: '😉', name: '眨眼', file: '1f609.gif' },
  { char: '😊', name: '羞涩微笑', file: '1f60a.gif' },
  { char: '😇', name: '微笑天使', file: '1f607.gif' },
  { char: '🥰', name: '喜笑颜开', file: '1f970.gif' },
  { char: '😍', name: '花痴', file: '1f60d.gif' },
  { char: '🤩', name: '好崇拜哦', file: '1f929.gif' },
  { char: '😘', name: '飞吻', file: '1f618.gif' },
  { char: '😗', name: '亲亲', file: '1f617.gif' },
  { char: '☺️', name: '微笑', file: '263a-fe0f.gif' },
  { char: '😚', name: '羞涩亲亲', file: '1f61a.gif' },
  { char: '😙', name: '微笑亲亲', file: '1f619.gif' },
  { char: '🥲', name: '含泪的笑脸', file: '1f972.gif' },
  { char: '😋', name: '好吃', file: '1f60b.gif' },
  { char: '😛', name: '吐舌', file: '1f61b.gif' },
  { char: '😜', name: '眨眼吐舌', file: '1f61c.gif' },
  { char: '🤪', name: '滑稽', file: '1f92a.gif' },
  { char: '😝', name: '眯眼吐舌', file: '1f61d.gif' },
  { char: '🤑', name: '发财', file: '1f911.gif' },
  { char: '🤗', name: '抱抱', file: '1f917.gif' },
  { char: '🤭', name: '不说', file: '1f92d.gif' },
  { char: '🤫', name: '安静的脸', file: '1f92b.gif' },
  { char: '🤔', name: '想一想', file: '1f914.gif' },
  { char: '🤐', name: '闭嘴', file: '1f910.gif' },
  { char: '🤨', name: '挑眉', file: '1f928.gif' },
  { char: '😐', name: '冷漠', file: '1f610.gif' },
  { char: '😑', name: '无语', file: '1f611.gif' },
  { char: '😶', name: '沉默', file: '1f636.gif' },
  { char: '😏', name: '得意', file: '1f60f.gif' },
  { char: '😒', name: '不高兴', file: '1f612.gif' },
  { char: '🙄', name: '翻白眼', file: '1f644.gif' },
  { char: '😬', name: '龇牙咧嘴', file: '1f62c.gif' },
  { char: '🤥', name: '说谎', file: '1f925.gif' },
  { char: '😌', name: '松了口气', file: '1f60c.gif' },
  { char: '😔', name: '沉思', file: '1f614.gif' },
  { char: '😪', name: '困', file: '1f62a.gif' },
  { char: '🤤', name: '流口水', file: '1f924.gif' },
  { char: '😴', name: '睡着了', file: '1f634.gif' },
  { char: '😷', name: '感冒', file: '1f637.gif' },
  { char: '🤒', name: '发烧', file: '1f912.gif' },
  { char: '🤕', name: '受伤', file: '1f915.gif' },
  { char: '🤢', name: '恶心', file: '1f922.gif' },
  { char: '🤮', name: '呕吐', file: '1f92e.gif' },
  { char: '🤧', name: '打喷嚏', file: '1f927.gif' },
  { char: '🥵', name: '脸发烧', file: '1f975.gif' },
  { char: '🥶', name: '冷脸', file: '1f976.gif' },
  { char: '🥴', name: '头昏眼花', file: '1f974.gif' },
  { char: '😵', name: '晕头转向', file: '1f635.gif' },
  { char: '🤯', name: '爆炸头', file: '1f92f.gif' },
  { char: '🤠', name: '牛仔帽脸', file: '1f920.gif' },
  { char: '🥳', name: '聚会笑脸', file: '1f973.gif' },
]

export const EMOJI_BY_CHAR: Record<string, EmojiItem> = Object.fromEntries(
  EMOJI_LIST.map((item) => [item.char, item])
)
