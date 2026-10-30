import React from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Home, Users, Star, Settings } from 'lucide-react'

export default function MobileBottomNav({ activeTab }) {
  const location = useLocation()

  // Determine active tab
  const getIsActive = (tabId, path) => {
    if (activeTab) {
      return activeTab === tabId
    }
    if (tabId === 'rooms' && (location.pathname === '/rooms' || location.pathname.startsWith('/room/'))) {
      return true
    }
    if (tabId === 'friends' && location.pathname.startsWith('/friends')) {
      return true
    }
    if (tabId === 'premium' && (location.pathname.includes('/subscription') || location.pathname.includes('/premium'))) {
      return true
    }
    if (tabId === 'settings' && location.pathname.startsWith('/settings')) {
      return true
    }
    return false
  }

  const navItems = [
    {
      id: 'rooms',
      label: 'Rooms',
      path: '/rooms',
      renderIcon: (isActive) =>
        isActive ? (
          <svg className="w-6 h-6 mb-0.5" viewBox="0 0 24 24" fill="currentColor">
            <path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8h5z" />
          </svg>
        ) : (
          <Home className="w-6 h-6 mb-0.5 stroke-[2.25]" />
        ),
    },
    {
      id: 'friends',
      label: 'Friends',
      path: '/friends',
      renderIcon: (isActive) =>
        isActive ? (
          <svg className="w-6 h-6 mb-0.5" viewBox="0 0 24 24" fill="currentColor">
            <path d="M16 17v2H2v-2s0-4 7-4 7 4 7 4zm-3.5-9.5a3.5 3.5 0 10-7 0 3.5 3.5 0 007 0zm3.44 5.5A5.32 5.32 0 0118 17v2h4v-2s0-3.63-6.06-4zM15 4a3.39 3.39 0 00-1.93.59 5 5 0 010 5.82A3.39 3.39 0 0015 11a3.5 3.5 0 100-7z" />
          </svg>
        ) : (
          <Users className="w-6 h-6 mb-0.5 stroke-[2.25]" />
        ),
    },
    {
      id: 'premium',
      label: 'Premium',
      path: '/settings/subscription',
      renderIcon: (isActive) =>
        isActive ? (
          <svg className="w-6 h-6 mb-0.5" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.62L12 2 9.19 8.62 2 9.24l5.45 4.73L5.82 21 12 17.27z" />
          </svg>
        ) : (
          <Star className="w-6 h-6 mb-0.5 stroke-[2.25]" />
        ),
    },
    {
      id: 'settings',
      label: 'Settings',
      path: '/settings',
      renderIcon: (isActive) =>
        isActive ? (
          <svg className="w-6 h-6 mb-0.5" viewBox="0 0 24 24" fill="currentColor">
            <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z" />
          </svg>
        ) : (
          <Settings className="w-6 h-6 mb-0.5 stroke-[2.25]" />
        ),
    },
  ]

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 h-14 bg-[var(--hb-bg-200)] border-t border-[var(--hb-on-bg-highlight)] z-40 md:hidden flex items-center justify-around px-2 select-none"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      aria-label="Mobile Navigation Bar"
    >
      {navItems.map((item) => {
        const isActive = getIsActive(item.id, item.path)

        return (
          <Link
            key={item.id}
            to={item.path}
            className={`flex-1 flex flex-col items-center justify-center py-1 transition-colors ${
              isActive
                ? 'text-[var(--hb-purple)]'
                : 'text-[var(--hb-on-bg-tertiary)] hover:text-[var(--hb-on-bg-secondary)]'
            }`}
          >
            {item.renderIcon(isActive)}
            <span
              className={`text-xs leading-tight ${
                isActive ? 'font-semibold text-[var(--hb-purple)]' : 'font-normal text-[var(--hb-on-bg-tertiary)]'
              }`}
            >
              {item.label}
            </span>
          </Link>
        )
      })}
    </nav>
  )
}
