// 内置表情选择面板：60 个动图小表情，点一下插到输入框光标处（可加在文字后面）

import { useEffect, useRef } from 'react'
import { EMOJI_LIST, type EmojiItem } from '../../data/emojiCatalog'
import { emojiSrc } from '../../lib/inlineEmoji'
import './EmojiPicker.css'

interface EmojiPickerProps {
  onPick: (emoji: EmojiItem) => void
  onClose: () => void
}

export function EmojiPicker({ onPick, onClose }: EmojiPickerProps): React.JSX.Element {
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleDown = (event: MouseEvent): void => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) onClose()
    }
    document.addEventListener('mousedown', handleDown)
    return () => document.removeEventListener('mousedown', handleDown)
  }, [onClose])

  return (
    <div className="emoji-picker" ref={wrapRef} role="listbox" aria-label="内置表情">
      <div className="emoji-picker__grid">
        {EMOJI_LIST.map((item) => (
          <button
            key={item.file}
            type="button"
            className="emoji-picker__item"
            title={item.name}
            aria-label={item.name}
            onClick={() => onPick(item)}
          >
            <img src={emojiSrc(item.file)} alt={item.name} />
          </button>
        ))}
      </div>
    </div>
  )
}
