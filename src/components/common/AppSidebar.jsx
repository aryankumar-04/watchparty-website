import React, { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Upload, X } from 'lucide-react'
import { useSettings } from '../../context/SettingsContext'
import { useFriends } from '../../context/FriendsContext'
import InboxPopover from './InboxPopover'
import Avatar from './Avatar'

export function SidebarTooltip({ id, children, className = '', style, arrowStyle, tooltipRef }) {
  return (
    <span id={id} ref={tooltipRef} role="tooltip" className={`sidebar-tooltip ${className}`} style={style}>
      {children}
      <span className="sidebar-tooltip-arrow" style={arrowStyle} aria-hidden="true" />
    </span>
  )
}

export default function AppSidebar({
  activeRoom = false,
  onUploadMedia,
  railWidth,
  mobileOpen = false,
  onMobileClose = () => {},
  mobileDrawerWidth,
  onMobileResizeStart,
}) {
  const location = useLocation()
  const { displayName, avatarSrc } = useSettings()
  const { incoming } = useFriends()
  const hasIncomingRequests = incoming.length > 0
  const [isInboxOpen, setIsInboxOpen] = useState(false)

  return (
    <>
      {/* Desktop 72px Dark Icon Rail (> 768px or landscape) */}
      <aside className="hidden [@media(orientation:landscape)]:flex min-[769px]:flex w-[72px] flex-shrink-0 bg-[var(--hb-bg-300)] flex-col items-center justify-between pt-2 pb-3 select-none z-[350] min-h-screen sticky top-0 h-screen mobile-landscape-sidebar room-scrollbar" style={railWidth ? { width: railWidth } : undefined}>
        {/* Top Section */}
        <div className="flex flex-col items-center w-full">
          {/* Cat Logo / Home (68x44px, 36x36px icon wrapper, 30x30px icon) */}
          <Link
            to="/rooms"
            className="w-[68px] h-[44px] flex items-center justify-center rounded cursor-pointer transition-all"
            title="Hyperbeam Rooms"
          >
            <div className="w-[36px] h-[36px] rounded-full flex items-center justify-center pt-0.5 hover:opacity-80 transition-opacity">
              <img src="/assets/icons/favicon.svg" alt="Hyperbeam Logo" className="w-[30px] h-[30px]" />
            </div>
          </Link>

          {/* Friends (68x44px button, 36x36px icon wrapper, 24x24px icon) */}
          <Link
            to="/friends"
            className="sidebar-tooltip-trigger relative w-[68px] h-[44px] mt-2 flex items-center justify-center rounded cursor-pointer transition-all"
            aria-describedby="sidebar-friends-tooltip"
          >
            <div
              className={`w-[36px] h-[36px] rounded-full flex items-center justify-center transition-colors relative ${
                location.pathname.startsWith('/friends')
                  ? 'text-[var(--hb-purple)]'
                  : 'text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-purple)]'
              }`}
            >
              <svg className="w-6 h-6 fill-current" viewBox="0 0 24 24">
                <path d="M16 17v2H2v-2s0-4 7-4 7 4 7 4zm-3.5-9.5a3.5 3.5 0 10-7 0 3.5 3.5 0 007 0zm3.44 5.5A5.32 5.32 0 0118 17v2h4v-2s0-3.63-6.06-4zM15 4a3.39 3.39 0 00-1.93.59 5 5 0 010 5.82A3.39 3.39 0 0015 11a3.5 3.5 0 100-7z" />
              </svg>
              {hasIncomingRequests && (
                <span className="absolute right-0.5 top-0.5 w-2.5 h-2.5 rounded-full bg-[var(--hb-red)] border-2 border-[var(--hb-bg-300)]" aria-label="Incoming friend requests" />
              )}
            </div>
            <SidebarTooltip id="sidebar-friends-tooltip">Friends</SidebarTooltip>
          </Link>

          {/* Room media upload replaces the active-room avatar on the room page */}
          {activeRoom && onUploadMedia && (
            <div className="relative w-full flex items-center justify-center my-2">
              <button
                type="button"
                onClick={onUploadMedia}
                className="sidebar-tooltip-trigger relative w-[68px] h-[44px] flex items-center justify-center rounded cursor-pointer transition-all text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-purple)]"
                title="Upload media"
                aria-label="Upload media"
              >
                <span className="w-[36px] h-[36px] rounded-full flex items-center justify-center">
                  <Upload className="w-6 h-6" />
                </span>
                <SidebarTooltip id="sidebar-upload-media-tooltip">Upload media</SidebarTooltip>
              </button>
            </div>
          )}
        </div>

        {/* Bottom Section */}
        <div className="flex flex-col items-center w-full">
          {!activeRoom && (
            <>
              {/* Upgrade / Star (68x44px button, 36x36px icon wrapper, 24x24px icon) */}
              <Link
                to="/settings/subscription"
                className="w-[68px] h-[44px] mt-2 flex items-center justify-center rounded cursor-pointer transition-all"
                title="Upgrade to Premium"
              >
                <div className="w-[36px] h-[36px] rounded-full flex items-center justify-center text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-purple)] transition-colors">
                  <svg className="w-6 h-6 fill-current" viewBox="0 0 24 24">
                    <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.62L12 2 9.19 8.62 2 9.24l5.45 4.73L5.82 21 12 17.27z" />
                  </svg>
                </div>
              </Link>

              {/* Help Center (68x44px button, 36x36px icon wrapper, 24x24px icon) */}
              <a
                href="https://help.hyperbeam.com"
                target="_blank"
                rel="noopener noreferrer"
                className="w-[68px] h-[44px] mt-2 flex items-center justify-center rounded cursor-pointer transition-all"
                title="Help Center"
              >
                <div className="w-[36px] h-[36px] rounded-full flex items-center justify-center text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-purple)] transition-colors">
                  <svg className="w-6 h-6 fill-current" viewBox="0 0 24 24">
                    <path d="M15.07 11.25l-.9.92C13.45 12.89 13 13.5 13 15h-2v-.5c0-1.11.45-2.11 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41a2 2 0 10-4 0H8a4 4 0 018 0 3.2 3.2 0 01-.93 2.25zM13 19h-2v-2h2v2zM12 2a10 10 0 1010 10c0-5.53-4.5-10-10-10z" />
                  </svg>
                </div>
              </a>

              {/* Inbox (68x44px button, 36x36px icon wrapper, 24x24px icon with notification dot) */}
              <button
                type="button"
                data-inbox-trigger="true"
                onClick={(e) => {
                  e.stopPropagation()
                  setIsInboxOpen((prev) => !prev)
                }}
                className="w-[68px] h-[44px] mt-2 flex items-center justify-center rounded cursor-pointer transition-all relative border-none bg-transparent"
                title="Inbox"
                aria-label="Inbox"
              >
                <div className={`w-[36px] h-[36px] rounded-full flex items-center justify-center transition-colors relative ${
                  isInboxOpen
                    ? 'text-[var(--hb-purple)]'
                    : 'text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-purple)]'
                }`}>
                  <svg className="w-6 h-6 fill-current" viewBox="0 0 24 24">
                    <path d="M19 15h-4a3 3 0 01-6 0H5V5h14v10zm0-12H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V5a2 2 0 00-2-2z" />
                  </svg>
                  {/* Unread badge dot */}
                  <span className="absolute top-[3px] right-[4px] w-2 h-2 rounded-full bg-[var(--hb-red)]" />
                </div>
              </button>

              {/* Inbox Popover */}
              <InboxPopover
                isOpen={isInboxOpen}
                onClose={() => setIsInboxOpen(false)}
              />
            </>
          )}

          {/* User Profile Avatar (w-[68px] h-[56px] button, 48px avatar, 2px border) */}
          <Link
            to="/settings"
            className="w-[68px] h-[56px] mt-2 flex items-center justify-center cursor-pointer transition-all"
            title="Settings & Account"
          >
            <div
              className={`w-[48px] h-[48px] rounded-full overflow-hidden border-2 transition-all hover:brightness-[1.12] ${
                location.pathname.startsWith('/settings')
                  ? 'border-[var(--hb-purple)]'
                  : 'border-transparent'
              }`}
            >
              <Avatar
                src={avatarSrc}
                alt={displayName || 'User'}
                className="w-full h-full object-cover"
              />
            </div>
          </Link>
        </div>
      </aside>

      {/* Mobile / Tablet Collapsible Drawer (<= 768px) */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex select-none">
          {/* Backdrop overlay */}
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs transition-opacity cursor-pointer"
            onClick={onMobileClose}
            aria-label="Close navigation overlay"
          />

          {/* Slide-out Drawer Menu */}
          <aside className="relative z-10 w-64 bg-[var(--hb-bg-300)] border-r border-[var(--hb-on-bg-highlight)] h-full flex flex-col justify-between py-4 px-3 shadow-2xl overflow-y-auto" style={mobileDrawerWidth ? { width: mobileDrawerWidth } : undefined}>
            {/* Drawer Top Header & Navigation */}
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between pb-3 border-b border-[var(--hb-on-bg-highlight)] px-1">
                <Link
                  to="/rooms"
                  onClick={onMobileClose}
                  className="flex items-center gap-2.5 hover:opacity-90 transition-opacity"
                >
                  <img
                    src="/assets/icons/favicon.svg"
                    alt="Hyperbeam Logo"
                    className="w-7 h-7"
                  />
                  <span className="font-plein font-bold text-lg text-[var(--hb-on-bg-primary)]">Hyperbeam</span>
                </Link>
                <button
                  type="button"
                  onClick={onMobileClose}
                  className="p-1.5 text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] rounded-lg transition-colors cursor-pointer"
                  aria-label="Close menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Navigation Items */}
              <div className="flex flex-col gap-1.5">
                <Link
                  to="/rooms"
                  onClick={onMobileClose}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    location.pathname.startsWith('/rooms')
                      ? 'bg-[var(--hb-bg-screen)] text-[var(--hb-on-bg-primary)] font-semibold'
                      : 'text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)]'
                  }`}
                >
                  <img src="/assets/icons/favicon.svg" alt="Rooms" className="w-5 h-5" />
                  <span>Rooms Dashboard</span>
                </Link>

                <Link
                  to="/friends"
                  onClick={onMobileClose}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer text-left ${
                    location.pathname.startsWith('/friends')
                      ? 'bg-[var(--hb-bg-screen)] text-[var(--hb-on-bg-primary)] font-semibold'
                      : 'text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)]'
                  }`}
                >
                  <span className="relative flex shrink-0">
                    <svg className="w-5 h-5 text-[var(--hb-on-bg-secondary)]" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M16 17v2H2v-2s0-4 7-4 7 4 7 4zm-3.5-9.5a3.5 3.5 0 10-7 0 3.5 3.5 0 007 0zm3.44 5.5A5.32 5.32 0 0118 17v2h4v-2s0-3.63-6.06-4zM15 4a3.39 3.39 0 00-1.93.59 5 5 0 010 5.82A3.39 3.39 0 0015 11a3.5 3.5 0 100-7z" />
                    </svg>
                    {hasIncomingRequests && <span className="absolute -right-0.5 -top-0.5 w-2.5 h-2.5 rounded-full bg-[var(--hb-red)] border-2 border-[var(--hb-bg-300)]" aria-label="Incoming friend requests" />}
                  </span>
                  <span>Friends</span>
                </Link>

              </div>
            </div>

            {/* Drawer Bottom Utilities & Profile */}
            <div className="flex flex-col gap-1 border-t border-[var(--hb-on-bg-highlight)] pt-3">
              <button
                type="button"
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer text-left"
              >
                <svg className="w-5 h-5 text-[var(--hb-on-bg-tertiary)]" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.62L12 2 9.19 8.62 2 9.24l5.45 4.73L5.82 21 12 17.27z" />
                </svg>
                <span>Favorites</span>
              </button>

              <a
                href="/download/"
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] transition-colors"
              >
                <svg className="w-5 h-5 text-[var(--hb-on-bg-tertiary)]" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" />
                </svg>
                <span>Download App</span>
              </a>

              <a
                href="https://hyperbeam.support"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] transition-colors"
              >
                <svg className="w-5 h-5 text-[var(--hb-on-bg-tertiary)]" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 16h-2v-2h2v2zm1.07-7.75l-.9.92C12.45 11.9 12 12.5 12 14h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2s-2 .9-2 2H7c0-2.76 2.24-5 5-5s5 2.24 5 5c0 1.04-.42 1.99-1.07 2.75z" />
                </svg>
                <span>Help Center</span>
              </a>

              <button
                type="button"
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer text-left"
              >
                <svg className="w-5 h-5 text-[var(--hb-on-bg-tertiary)]" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M20 3H4c-1.1 0-2 .9-2 2v11c0 1.1.9 2 2 2h3l-1 1v2h12v-2l-1-1h3c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 13H4V5h16v11z" />
                </svg>
                <span>Display Settings</span>
              </button>

              {/* User Profile Card */}
              <Link
                to="/settings"
                onClick={onMobileClose}
                className="mt-2 pt-2 border-t border-[var(--hb-on-bg-highlight)] flex items-center gap-3 px-3 py-2 rounded-lg bg-[var(--hb-bg-screen)] hover:bg-[var(--hb-bg-screen-lighten)] transition-colors"
              >
                <div className="w-8 h-8 rounded-full overflow-hidden flex-shrink-0">
                  <Avatar
                    src={avatarSrc}
                    alt={displayName || 'User'}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-[var(--hb-on-bg-primary)] text-xs font-semibold truncate">
                    {displayName || 'User'}
                  </span>
                  <span className="text-emerald-400 text-[10px] flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" />
                    Online
                  </span>
                </div>
              </Link>
            </div>
          </aside>
          {onMobileResizeStart && (
            <div
              role="separator"
              aria-label="Resize navigation panel"
              onPointerDown={onMobileResizeStart}
              className="absolute top-1/2 -translate-y-1/2 z-20 h-16 w-1.5 cursor-ew-resize touch-none rounded-full bg-[var(--hb-on-bg-highlight)] hover:bg-[var(--hb-purple)]/70 transition-colors"
              style={{ left: mobileDrawerWidth || '16rem' }}
            />
          )}
        </div>
      )}
    </>
  )
}
