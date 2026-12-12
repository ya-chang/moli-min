// src/renderer/components/layout/SideNav.tsx
// 左侧导航栏 — 头像点击弹出用户信息菜单

import { useState, useRef, useEffect } from 'react'
import { useUIStore, type ViewType } from '../../stores/uiStore'
import { useUserStore } from '../../stores/userStore'
import { SettingsPanel } from '../settings/SettingsPanel'
import { fileToCompressedDataUrl } from '../../lib/image'
import { ChatIcon, ContactsIcon, CameraIcon, SettingsIcon, SparklesIcon, PuzzleIcon } from '../icons/Icons'
import { AvatarFallback, isPlaceholderAvatar } from '../ui/AvatarIcon'
import './SideNav.css'

interface NavItem {
  id: ViewType
  icon: typeof ChatIcon
  label: string
}

const NAV_ITEMS: NavItem[] = [
  { id: 'chat', icon: ChatIcon, label: '消息' },
  { id: 'contacts', icon: ContactsIcon, label: '通讯录' },
  { id: 'characters', icon: SparklesIcon, label: '角色管理' },
  { id: 'moments', icon: CameraIcon, label: '朋友圈' },
]

interface SideNavProps {
  unreadCount?: number
}

export function SideNav({ unreadCount = 0 }: SideNavProps): React.JSX.Element {
  const currentView = useUIStore((s) => s.currentView)
  const setView = useUIStore((s) => s.setView)
  const [showSettings, setShowSettings] = useState(false)
  const [showProfile, setShowProfile] = useState(false)
  const userAvatar = useUserStore((s) => s.avatar)
  const userName = useUserStore((s) => s.name)
  const setUserAvatar = useUserStore((s) => s.setAvatar)
  const setUserName = useUserStore((s) => s.setName)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const profileRef = useRef<HTMLDivElement>(null)

  // 点击外部关闭用户信息菜单
  useEffect(() => {
    if (!showProfile) return
    const handleClickOutside = (e: MouseEvent): void => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setShowProfile(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [showProfile])

  const handleAvatarClick = (): void => {
    setShowProfile(!showProfile)
  }

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0]
    // 同一张图重选要能再次触发 change
    e.target.value = ''
    if (!file) return
    try {
      // 审计修复：原先原图直传，手机照片的 base64 会把 kv.json 撑到数 MB。
      // 用户头像同样按 256px 方图压缩，与角色头像保持同一套规则。
      setUserAvatar(await fileToCompressedDataUrl(file, { size: 256, square: true }))
    } catch (error) {
      console.warn('[SideNav] avatar compress failed:', error)
    }
  }

  const isImage = userAvatar && userAvatar.startsWith('data:image')

  return (
    <div className="side-nav">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleAvatarUpload}
        style={{ display: 'none' }}
      />

      {/* 用户头像 + 弹出菜单 */}
      <div className="side-nav__avatar-wrapper" ref={profileRef}>
        <div className="side-nav__avatar" onClick={handleAvatarClick} title="点击设置个人信息">
          <div className="side-nav__avatar-img">
            {isImage ? (
              <img src={userAvatar} alt="头像" />
            ) : isPlaceholderAvatar(userAvatar) ? (
              <AvatarFallback kind="user" size={30} />
            ) : (
              <span className="side-nav__avatar-emoji">{userAvatar}</span>
            )}
          </div>
        </div>

        {showProfile && (
          <div className="side-nav__profile-popup">
            <div className="side-nav__profile-header">个人信息</div>

            <div className="side-nav__profile-avatar" onClick={() => fileInputRef.current?.click()}>
              {isImage ? (
                <img src={userAvatar} alt="头像" />
              ) : isPlaceholderAvatar(userAvatar) ? (
                <AvatarFallback kind="user" size={34} />
              ) : (
                <span className="side-nav__profile-avatar-emoji">{userAvatar}</span>
              )}
              <div className="side-nav__profile-avatar-overlay">更换头像</div>
            </div>

            <div className="side-nav__profile-field">
              <label>昵称</label>
              <input
                type="text"
                className="side-nav__profile-input"
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                placeholder="输入你的昵称"
                maxLength={20}
              />
            </div>

            <div className="side-nav__profile-hint">
              你的昵称会让AI在对话中称呼你
            </div>
          </div>
        )}
      </div>

      <nav className="side-nav__menu">
        {NAV_ITEMS.map((item) => {
          const ItemIcon = item.icon
          return (
            <button
              key={item.id}
              className={`side-nav__item ${currentView === item.id ? 'side-nav__item--active' : ''}`}
              onClick={() => setView(item.id)}
              title={item.label}
              aria-label={item.label}
              aria-current={currentView === item.id ? 'page' : undefined}
            >
              <span className="side-nav__icon"><ItemIcon size={22} /></span>
              {item.id === 'chat' && unreadCount > 0 && (
                <span className="side-nav__badge">{unreadCount}</span>
              )}
            </button>
          )
        })}
      </nav>

      <div className="side-nav__bottom">
        <button
          className={`side-nav__item ${currentView === 'plugins' ? 'side-nav__item--active' : ''}`}
          title="插件"
          aria-label="插件"
          aria-current={currentView === 'plugins' ? 'page' : undefined}
          onClick={() => setView('plugins')}
        >
          <span className="side-nav__icon"><PuzzleIcon size={22} /></span>
        </button>
        <button className="side-nav__item" title="设置" aria-label="设置" onClick={() => setShowSettings(true)}>
          <span className="side-nav__icon"><SettingsIcon size={22} /></span>
        </button>
      </div>

      {showSettings && <SettingsPanel onClose={() => setShowSettings(false)} />}
    </div>
  )
}