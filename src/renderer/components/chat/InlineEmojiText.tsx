// 消息文本里的内置表情：内联渲染为 48x48 动图（可加在文字后面，也可夹在文字中间）

import React from 'react'
import { splitEmojiSegments, emojiSrc } from '../../lib/inlineEmoji'

export function InlineEmojiText({ text }: { text: string }): React.JSX.Element {
  const segments = splitEmojiSegments(text)
  return (
    <>
      {segments.map((segment, index) =>
        segment.type === 'emoji' ? (
          <img
            key={index}
            className="inline-emoji"
            src={emojiSrc(segment.item.file)}
            alt={segment.item.name}
            title={segment.item.name}
          />
        ) : (
          <React.Fragment key={index}>{segment.value}</React.Fragment>
        )
      )}
    </>
  )
}
