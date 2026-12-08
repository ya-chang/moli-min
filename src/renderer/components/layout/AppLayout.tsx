// src/renderer/components/layout/AppLayout.tsx
// 三栏布局容器 — 支持视图切换 + 实时未读数

import { SideNav } from './SideNav'
import { ChatList } from './ChatList'
import { ChatWindow } from './ChatWindow'
import { ContactList } from '../contacts/ContactList'
import { ContactDetail } from '../contacts/ContactDetail'
import { CharacterSelector } from '../characters/CharacterSelector'
import { PluginCenter } from '../plugins/PluginCenter'
import { ErrorBoundary } from '../ErrorBoundary'
import { UserPlaceholderIcon, CameraIcon } from '../icons/Icons'
import { useUIStore } from '../../stores/uiStore'
import { useUnreadStore } from '../../stores/unreadStore'
import { useContactStore } from '../../stores/contactStore'
import './AppLayout.css'

export function AppLayout(): React.JSX.Element {
  const currentView = useUIStore((s) => s.currentView)
  const totalUnread = useUnreadStore((s) => s.totalUnread)
  const selectedContactId = useContactStore((s) => s.selectedContactId)

  return (
    <div className="app-layout">
      <SideNav unreadCount={totalUnread} />
      {currentView === 'chat' && (
        <>
          <ChatList />
          <ErrorBoundary section="聊天窗口">
            <ChatWindow />
          </ErrorBoundary>
        </>
      )}
      {currentView === 'contacts' && (
        <>
          <ContactList />
          {selectedContactId ? (
            <ErrorBoundary section="联系人详情">
              <ContactDetail />
            </ErrorBoundary>
          ) : (
            <div className="app-layout__placeholder">
              <div className="app-layout__placeholder-icon"><UserPlaceholderIcon size={44} /></div>
              <div className="app-layout__placeholder-text">选择一个对象查看详情</div>
            </div>
          )}
        </>
      )}
      {currentView === 'characters' && (
        <ErrorBoundary section="角色管理">
          <CharacterSelector />
        </ErrorBoundary>
      )}
      {currentView === 'plugins' && (
        <ErrorBoundary section="插件中心">
          <PluginCenter />
        </ErrorBoundary>
      )}
      {currentView === 'moments' && (
        <div className="app-layout__placeholder">
          <div className="app-layout__placeholder-icon"><CameraIcon size={44} /></div>
          <div className="app-layout__placeholder-text">朋友圈还没上线</div>
          <div className="app-layout__placeholder-sub">这个入口先留着，当前版本专注把聊天体验做稳</div>
        </div>
      )}
    </div>
  )
}
