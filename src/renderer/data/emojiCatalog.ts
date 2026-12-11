// 内置表情清单（默认内置小表情）：中文文件名（AI 可识别），可插在文字后面随文本内联渲染。
// 素材为用户提供的原创动图（48x48 GIF），随前端打包分发。
export interface EmojiItem {
  char: string
  name: string
  file: string
}

export const EMOJI_LIST: EmojiItem[] = [
  { char: '😀', name: '嘿嘿', file: '嘿嘿.gif' },
  { char: '😃', name: '哈哈', file: '哈哈.gif' },
  { char: '😄', name: '大笑', file: '大笑.gif' },
  { char: '😁', name: '嘻嘻', file: '嘻嘻.gif' },
  { char: '😆', name: '斜眼笑', file: '斜眼笑.gif' },
  { char: '😅', name: '苦笑', file: '苦笑.gif' },
  { char: '🤣', name: '笑得满地打滚', file: '笑得满地打滚.gif' },
  { char: '😂', name: '笑哭了', file: '笑哭了.gif' },
  { char: '🙂', name: '呵呵', file: '呵呵.gif' },
  { char: '🙃', name: '倒脸', file: '倒脸.gif' },
  { char: '😉', name: '眨眼', file: '眨眼.gif' },
  { char: '😊', name: '羞涩微笑', file: '羞涩微笑.gif' },
  { char: '😇', name: '微笑天使', file: '微笑天使.gif' },
  { char: '🥰', name: '喜笑颜开', file: '喜笑颜开.gif' },
  { char: '😍', name: '花痴', file: '花痴.gif' },
  { char: '🤩', name: '好崇拜哦', file: '好崇拜哦.gif' },
  { char: '😘', name: '飞吻', file: '飞吻.gif' },
  { char: '😗', name: '亲亲', file: '亲亲.gif' },
  { char: '☺', name: '微笑', file: '微笑.gif' },
  { char: '😚', name: '羞涩亲亲', file: '羞涩亲亲.gif' },
  { char: '😙', name: '微笑亲亲', file: '微笑亲亲.gif' },
  { char: '🥲', name: '含泪的笑脸', file: '含泪的笑脸.gif' },
  { char: '😋', name: '好吃', file: '好吃.gif' },
  { char: '😛', name: '吐舌', file: '吐舌.gif' },
  { char: '😜', name: '眨眼吐舌', file: '眨眼吐舌.gif' },
  { char: '🤪', name: '滑稽', file: '滑稽.gif' },
  { char: '😝', name: '眯眼吐舌', file: '眯眼吐舌.gif' },
  { char: '🤑', name: '发财', file: '发财.gif' },
  { char: '🤗', name: '抱抱', file: '抱抱.gif' },
  { char: '🤭', name: '不说', file: '不说.gif' },
  { char: '🤫', name: '安静的脸', file: '安静的脸.gif' },
  { char: '🤔', name: '想一想', file: '想一想.gif' },
  { char: '🤐', name: '闭嘴', file: '闭嘴.gif' },
  { char: '🤨', name: '挑眉', file: '挑眉.gif' },
  { char: '😐', name: '冷漠', file: '冷漠.gif' },
  { char: '😑', name: '无语', file: '无语.gif' },
  { char: '😶', name: '沉默', file: '沉默.gif' },
  { char: '😏', name: '得意', file: '得意.gif' },
  { char: '😒', name: '不高兴', file: '不高兴.gif' },
  { char: '🙄', name: '翻白眼', file: '翻白眼.gif' },
  { char: '😬', name: '龇牙咧嘴', file: '龇牙咧嘴.gif' },
  { char: '🤥', name: '说谎', file: '说谎.gif' },
  { char: '😌', name: '松了口气', file: '松了口气.gif' },
  { char: '😔', name: '沉思', file: '沉思.gif' },
  { char: '😪', name: '困', file: '困.gif' },
  { char: '🤤', name: '流口水', file: '流口水.gif' },
  { char: '😴', name: '睡着了', file: '睡着了.gif' },
  { char: '😷', name: '感冒', file: '感冒.gif' },
  { char: '🤒', name: '发烧', file: '发烧.gif' },
  { char: '🤕', name: '受伤', file: '受伤.gif' },
  { char: '🤢', name: '恶心', file: '恶心.gif' },
  { char: '🤮', name: '呕吐', file: '呕吐.gif' },
  { char: '🤧', name: '打喷嚏', file: '打喷嚏.gif' },
  { char: '🥵', name: '脸发烧', file: '脸发烧.gif' },
  { char: '🥶', name: '冷脸', file: '冷脸.gif' },
  { char: '🥴', name: '头昏眼花', file: '头昏眼花.gif' },
  { char: '😵', name: '晕头转向', file: '晕头转向.gif' },
  { char: '🤯', name: '爆炸头', file: '爆炸头.gif' },
  { char: '🤠', name: '牛仔帽脸', file: '牛仔帽脸.gif' },
  { char: '🥳', name: '聚会笑脸', file: '聚会笑脸.gif' },
]

export const EMOJI_BY_CHAR: Record<string, EmojiItem> = Object.fromEntries(
  EMOJI_LIST.map((item) => [item.char, item])
)
