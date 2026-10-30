import React, { useState, useEffect, useRef } from 'react'

export default function InboxPopover({ isOpen, onClose }) {
  const [activeTab, setActiveTab] = useState(0) // 0: Notifications, 1: Invitations
  const popoverRef = useRef(null)

  // Handle outside click
  useEffect(() => {
    if (!isOpen) return

    const handleClickOutside = (e) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target)) {
        // Check if the click was on the inbox button itself (handled by toggle)
        const inboxBtn = e.target.closest('[data-inbox-trigger]')
        if (!inboxBtn) {
          onClose()
        }
      }
    }

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }

    // Delay slightly so the opening click doesn't immediately close
    const timer = setTimeout(() => {
      window.addEventListener('click', handleClickOutside)
    }, 10)

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      clearTimeout(timer)
      window.removeEventListener('click', handleClickOutside)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, onClose])

  if (!isOpen) return null

  return (
    <div
      ref={popoverRef}
      className="hidden md:block absolute left-[84px] bottom-[12px] z-[300] w-[360px] bg-[var(--hb-bg-100)] border border-[var(--hb-on-bg-highlight)] rounded-[8px] shadow-[0_2px_4px_0_rgba(0,0,0,0.16)] overflow-hidden font-lato select-none animate-fadeIn"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="inboxContainer_2wkEo flex flex-col w-full">
        {/* Tabs Bar (TabSwipe) */}
        <div className="tabswipe-tabs relative flex w-full h-[40px] bg-[var(--hb-bg-100)]">
          {/* Tab 0: Notifications (Bell icon) */}
          <button
            type="button"
            onClick={() => setActiveTab(0)}
            className={`w-1/2 h-[40px] flex items-center justify-center cursor-pointer transition-colors border-none bg-[var(--hb-bg-100)] p-0 ${
              activeTab === 0
                ? 'text-[var(--hb-on-bg-primary)]'
                : 'text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)]'
            }`}
            title="Notifications"
            aria-label="Notifications"
          >
            <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
              <path d="M21 19v1H3v-1l2-2v-6c0-3.1 2.03-5.83 5-6.71V4a2 2 0 114 0v.29c2.97.88 5 3.61 5 6.71v6l2 2zm-7 2a2 2 0 01-4 0" />
            </svg>
          </button>

          {/* Tab 1: Invitations (Paper plane icon) */}
          <button
            type="button"
            onClick={() => setActiveTab(1)}
            className={`w-1/2 h-[40px] flex items-center justify-center cursor-pointer transition-colors border-none bg-[var(--hb-bg-100)] p-0 ${
              activeTab === 1
                ? 'text-[var(--hb-on-bg-primary)]'
                : 'text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)]'
            }`}
            title="Invitations"
            aria-label="Invitations"
          >
            <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
              <path d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.3 3.64 12c-.88-.25-.89-.86.2-1.3l15.97-6.16c.73-.33 1.43.18 1.15 1.3l-2.72 12.81c-.19.91-.74 1.13-1.5.71L12.6 16.3l-1.99 1.93c-.23.23-.42.42-.83.42z" />
            </svg>
          </button>

          {/* Active Underline (active-panel-border) */}
          <div
            className="active-panel-border absolute bottom-0 left-0 w-1/2 h-[3px] bg-[var(--hb-purple)] transition-transform duration-200 ease-out pointer-events-none"
            style={{ transform: `translateX(${activeTab * 100}%)` }}
          />
        </div>

        {/* Content Area (card-content) */}
        <div className="card-content min-h-[180px] max-h-[260px] p-4 flex items-center justify-center bg-[var(--hb-bg-100)]">
          <div className="emptyNotificationState_1a_yu flex items-center justify-center w-full">
            <h3 className="text-[var(--hb-on-bg-primary)] font-bold text-[16px] text-center">
              No new notifications
            </h3>
          </div>
        </div>
      </div>
    </div>
  )
}
