// src/renderer/components/moments/MomentsPage.tsx
// 朋友圈（1.6.0 一期）：微信式时间线。
// 只有「用户手动发布」——以「我」或任一角色的身份模拟发动态；AI 不自主发，点赞/评论留后续。
// 2026-12-12：右上角窗口按钮（Windows 惯例）；加号换液态玻璃形变菜单（发动态/更换封面/恢复默认封面）；
// 封面背景支持自定义图片（kv 键 moments-cover-image，纯本地）。

import { useEffect, useRef, useState } from 'react'
import type { Character, Moment } from '@shared/types'
import { useMomentsStore } from '../../stores/momentsStore'
import { useUserStore } from '../../stores/userStore'
import { confirmAction } from '../../stores/confirmStore'
import { canPublishMoment, formatMomentTime, type MomentAuthorOption } from '../../lib/momentTime'
import { fileToCompressedDataUrl } from '../../lib/image'
import { kvGet, kvSetSync, kvDeleteSync } from '../../ipc/storage'
import { CloseIcon, ImageIcon, PlusIcon, CameraIcon } from '../icons/Icons'
import { WindowControls } from '../layout/WindowControls'
import { MorphMenu, type MorphMenuItem } from '../ui/MorphMenu'
import { AvatarFallback, isPlaceholderAvatar } from '../ui/AvatarIcon'
import './MomentsPage.css'

const MAX_IMAGES = 9
const MAX_GIF_BYTES = 2 * 1024 * 1024
const COVER_KV_KEY = 'moments-cover-image'

function MomentAvatar({ avatar, name }: { avatar: string; name: string }): React.JSX.Element {
  if (avatar.startsWith('data:')) {
    return <img className="moments-avatar moments-avatar--img" src={avatar} alt={name} />
  }
  // 占位 emoji（👤/🤖/💬/🌸 或空）换图标包默认头像；自选 emoji 照常显示
  if (isPlaceholderAvatar(avatar)) {
    return (
      <div className="moments-avatar moments-avatar--icon">
        <AvatarFallback kind="user" size={26} />
      </div>
    )
  }
  return <div className="moments-avatar moments-avatar--emoji">{avatar}</div>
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
  const [coverImage, setCoverImage] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const coverInputRef = useRef<HTMLInputElement>(null)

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
    // 自定义封面背景（本地 kv，不上传）
    void kvGet<string>(COVER_KV_KEY).then((saved) => {
      if (typeof saved === 'string' && saved) setCoverImage(saved)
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

  const handlePickCover = async (event: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      // 封面比动态配图压得更轻：背景图只是氛围，不需要原图质量
      const dataUrl = await fileToCompressedDataUrl(file, { size: 1600, square: false, quality: 0.8 })
      setCoverImage(dataUrl)
      kvSetSync(COVER_KV_KEY, dataUrl)
      setNotice('封面背景已更换')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '背景图片读取失败')
    }
  }

  const resetCover = (): void => {
    setCoverImage(null)
    kvDeleteSync(COVER_KV_KEY)
    setNotice('已恢复默认封面')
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
    // 应用内确认框：window.confirm 在本应用 webview 里返回值恒为 true，不能用
    if (!(await confirmAction('删除这条动态？', { danger: true }))) return
    try {
      await remove(moment.id)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error))
    }
  }

  const menuItems: MorphMenuItem[] = [
    {
      key: 'publish',
      label: '发动态',
      icon: <PlusIcon size={15} />,
      onClick: () => setComposerOpen(true)
    },
    {
      key: 'cover',
      label: '更换封面背景',
      icon: <CameraIcon size={15} />,
      onClick: () => coverInputRef.current?.click()
    },
    ...(coverImage
      ? [
          {
            key: 'cover-reset',
            label: '恢复默认封面',
            icon: <CloseIcon size={15} />,
            onClick: resetCover
          }
        ]
      : [])
  ]

  return (
    <div className="moments-page">
      {/* 2026-12-12：右上角窗口控制按钮（Windows 惯例），标题栏可拖窗口 */}
      <div className="moments-page__header" data-tauri-drag-region>
        <div className="moments-page__title" data-tauri-drag-region>
          朋友圈
        </div>
        <WindowControls />
      </div>
      <div className="moments-scroll">
        <div
          className={coverImage ? 'moments-cover moments-cover--custom' : 'moments-cover'}
          style={
            coverImage
              ? { backgroundImage: `url(${coverImage})`, backgroundSize: 'cover', backgroundPosition: 'center' }
              : undefined
          }
        >
          <div className="moments-cover__slogan">未若柳絮因风起</div>
          {/* 液态玻璃形变菜单加号：发动态 / 更换封面背景 / 恢复默认封面 */}
          <MorphMenu
            triggerLabel="发布动态"
            triggerIcon={<PlusIcon size={18} />}
            items={menuItems}
          />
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

        <input
          ref={coverInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          aria-label="选择封面背景图"
          onChange={(event) => {
            void handlePickCover(event)
          }}
        />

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
