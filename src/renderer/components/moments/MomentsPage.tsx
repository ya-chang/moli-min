// src/renderer/components/moments/MomentsPage.tsx
// 朋友圈（1.6.0 一期）：微信式时间线。
// 只有「用户手动发布」——以「我」或任一角色的身份模拟发动态；AI 不自主发，点赞/评论留后续。

import { useEffect, useRef, useState } from 'react'
import type { Character, Moment } from '@shared/types'
import { useMomentsStore } from '../../stores/momentsStore'
import { useUserStore } from '../../stores/userStore'
import { canPublishMoment, formatMomentTime, type MomentAuthorOption } from '../../lib/momentTime'
import { fileToCompressedDataUrl } from '../../lib/image'
import { CloseIcon, ImageIcon, PlusIcon } from '../icons/Icons'
import './MomentsPage.css'

const MAX_IMAGES = 9
const MAX_GIF_BYTES = 2 * 1024 * 1024

function MomentAvatar({ avatar, name }: { avatar: string; name: string }): React.JSX.Element {
  if (avatar.startsWith('data:')) {
    return <img className="moments-avatar moments-avatar--img" src={avatar} alt={name} />
  }
  return <div className="moments-avatar moments-avatar--emoji">{avatar || '👤'}</div>
}

function MomentImages({ images }: { images: string[] }): React.JSX.Element | null {
  if (images.length === 0) return null
  return (
    <div className={`moments-grid moments-grid--${Math.min(images.length, 4)}`}>
      {images.map((src, index) => (
        <img key={index} className="moments-grid__img" src={src} alt={`配图${index + 1}`} />
      ))}
    </div>
  )
}

export function MomentsPage(): React.JSX.Element {
  const moments = useMomentsStore((state) => state.moments)
  const load = useMomentsStore((state) => state.load)
  const publish = useMomentsStore((state) => state.publish)
  const remove = useMomentsStore((state) => state.remove)

  const userName = useUserStore((state) => state.name)
  const userAvatar = useUserStore((state) => state.avatar)
  const userSignature = useUserStore((state) => state.signature)
  const setSignature = useUserStore((state) => state.setSignature)

  const [characters, setCharacters] = useState<Character[]>([])
  const [authorId, setAuthorId] = useState('me')
  const [content, setContent] = useState('')
  const [images, setImages] = useState<string[]>([])
  const [notice, setNotice] = useState('')
  const [composerOpen, setComposerOpen] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void load()
    window.electronAPI
      ?.invoke('character:list')
      .then((result) => {
        if (Array.isArray(result)) setCharacters(result as Character[])
      })
      .catch((error) => {
        console.warn('[moments] character list failed:', error)
      })
  }, [load])

  const authorOptions: MomentAuthorOption[] = [
    { id: 'me', name: userName.trim() || '我', avatar: userAvatar },
    ...characters.map((character) => ({ id: character.id, name: character.name, avatar: character.avatar }))
  ]
  const currentAuthor = authorOptions.find((option) => option.id === authorId) ?? authorOptions[0]

  const handlePickImages = async (event: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    const next = [...images]
    let message = ''
    for (const file of files) {
      if (next.length >= MAX_IMAGES) {
        message = `最多 ${MAX_IMAGES} 张图片`
        break
      }
      try {
        // GIF 会被原样保留（压缩丢帧），大 GIF 直接拒绝，避免把动态文件撑爆
        if (file.type === 'image/gif' && file.size > MAX_GIF_BYTES) {
          message = 'GIF 太大了，换一张小于 2MB 的'
          continue
        }
        const dataUrl = await fileToCompressedDataUrl(file, { size: 1080, square: false, quality: 0.82 })
        next.push(dataUrl)
      } catch (error) {
        message = error instanceof Error ? error.message : '图片读取失败'
      }
    }
    setImages(next)
    if (message) setNotice(message)
  }

  const handlePublish = async (): Promise<void> => {
    if (!canPublishMoment(content, images)) {
      setNotice('写点什么或配张图再发吧')
      return
    }
    try {
      await publish({
        authorName: currentAuthor.name,
        authorAvatar: currentAuthor.avatar,
        content: content.trim(),
        images
      })
      setContent('')
      setImages([])
      setNotice('')
      setComposerOpen(false)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error))
    }
  }

  const handleDelete = async (moment: Moment): Promise<void> => {
    if (!window.confirm('删除这条动态？')) return
    try {
      await remove(moment.id)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error))
    }
  }

  return (
    <div className="moments-page">
      <div className="moments-scroll">
        <div className="moments-cover">
          <div className="moments-cover__slogan">未若柳絮因风起</div>
          <button
            type="button"
            className="moments-cover__plus"
            aria-label="发布动态"
            title="发布动态"
            aria-expanded={composerOpen}
            onClick={() => setComposerOpen((open) => !open)}
          >
            <PlusIcon size={18} />
          </button>
          <div className="moments-cover__me">
            <div className="moments-cover__id">
              <span className="moments-cover__name">{userName.trim() || '我'}</span>
              <MomentAvatar avatar={userAvatar} name={userName || '我'} />
            </div>
            <input
              className="moments-cover__signature"
              value={userSignature}
              maxLength={40}
              placeholder="添加签名…"
              aria-label="个人签名"
              onChange={(event) => setSignature(event.target.value)}
            />
          </div>
        </div>

        {composerOpen && (
        <div className="moments-composer">
          <div className="composer-row">
            <select
              className="composer-identity"
              value={authorId}
              onChange={(event) => setAuthorId(event.target.value)}
              aria-label="发布身份"
            >
              {authorOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  以「{option.name}」的身份发布
                </option>
              ))}
            </select>
            <button
              type="button"
              className="composer-close"
              aria-label="关闭发布器"
              title="关闭"
              onClick={() => setComposerOpen(false)}
            >
              <CloseIcon size={12} />
            </button>
          </div>
          <textarea
            className="composer-text"
            value={content}
            maxLength={1000}
            placeholder="分享新鲜事…"
            onChange={(event) => setContent(event.target.value)}
          />
          {images.length > 0 && (
            <div className="composer-previews">
              {images.map((src, index) => (
                <div key={index} className="composer-previews__item">
                  <img src={src} alt={`待发图片${index + 1}`} />
                  <button
                    type="button"
                    className="composer-previews__remove"
                    aria-label={`移除图片${index + 1}`}
                    onClick={() => setImages(images.filter((_, i) => i !== index))}
                  >
                    <CloseIcon size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="composer-actions">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              style={{ display: 'none' }}
              onChange={(event) => {
                void handlePickImages(event)
              }}
            />
            <button
              type="button"
              className="composer-btn composer-btn--image"
              onClick={() => fileInputRef.current?.click()}
            >
              <ImageIcon size={15} /> 图片（{images.length}/{MAX_IMAGES}）
            </button>
            <span className="composer-notice">{notice}</span>
            <button
              type="button"
              className="composer-btn composer-btn--publish"
              disabled={!canPublishMoment(content, images)}
              onClick={() => {
                void handlePublish()
              }}
            >
              发布
            </button>
          </div>
        </div>
        )}

        <div className="moments-timeline">
          {moments.length === 0 ? (
            <div className="moments-empty">还没有动态，发第一条吧</div>
          ) : (
            moments.map((moment) => (
              <div className="moments-card" key={moment.id}>
                <MomentAvatar avatar={moment.authorAvatar} name={moment.authorName} />
                <div className="moments-card__body">
                  <div className="moments-card__name">{moment.authorName}</div>
                  {moment.content ? (
                    <div className="moments-card__content">{moment.content}</div>
                  ) : null}
                  <MomentImages images={moment.images} />
                  <div className="moments-card__foot">
                    <span className="moments-card__time">{formatMomentTime(moment.createdAt)}</span>
                    <button
                      type="button"
                      className="moments-card__delete"
                      onClick={() => {
                        void handleDelete(moment)
                      }}
                    >
                      删除
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
