// src/renderer/components/chat/PatMessage.tsx
// 碰一碰消息 — 居中灰色小字，时间在文字上面

import './PatMessage.css'

interface PatMessageProps {
  from: string
  to: string
  suffix: string
  time?: string
}

export function PatMessage({ from, to, suffix, time }: PatMessageProps): React.JSX.Element {
  return (
    <div className="pat-message">
      {time && <span className="pat-message__time">{time}</span>}
      <span className="pat-message__text">
        {from} 碰了碰 {to}{suffix ? `的${suffix}` : ''}
      </span>
    </div>
  )
}