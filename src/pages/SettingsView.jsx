import React, { useState, useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import AppSidebar from '../components/common/AppSidebar'
import MobileBottomNav from '../components/common/MobileBottomNav'
import AccountSettings from '../components/settings/AccountSettings'
import SubscriptionSettings from '../components/settings/SubscriptionSettings'
import NotificationSettings from '../components/settings/NotificationSettings'
import IntegrationSettings from '../components/settings/IntegrationSettings'
import { ChevronRight, ChevronLeft } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'

// Filled / Exact SVG Icons matching Hyperbeam web specification
function AccountIcon({ className = 'w-5 h-5 mr-4 flex-shrink-0' }) {
  return (
    <svg viewBox="0 0 18 18" className={className}>
      <path
        d="M9 14.4A5.424 5.424 0 014.5 12c.022-1.5 3-2.325 4.5-2.325s4.477.825 4.5 2.325A5.424 5.424 0 019 14.4zM9 3.75a2.25 2.25 0 110 4.5 2.25 2.25 0 010-4.5zM9 1.5A7.5 7.5 0 1016.5 9c0-4.147-3.375-7.5-7.5-7.5z"
        fill="currentColor"
      />
    </svg>
  )
}

function SubscriptionIcon({ className = 'w-5 h-5 mr-4 flex-shrink-0' }) {
  return (
    <svg viewBox="0 0 18 18" className={className}>
      <path
        d="M9 12.953l4.635 2.797-1.23-5.273L16.5 6.93l-5.393-.465L9 1.5 6.893 6.465 1.5 6.93l4.088 3.547-1.223 5.273L9 12.953z"
        fill="currentColor"
      />
    </svg>
  )
}

function NotificationsIcon({ className = 'w-5 h-5 mr-4 flex-shrink-0' }) {
  return (
    <svg viewBox="0 0 18 18" className={className}>
      <path
        d="M15.75 14.25V15H2.25v-.75l1.5-1.5v-4.5A5.243 5.243 0 017.5 3.217V3a1.5 1.5 0 013 0v.217a5.243 5.243 0 013.75 5.033v4.5l1.5 1.5zm-5.25 1.5a1.5 1.5 0 11-3 0"
        fill="currentColor"
      />
    </svg>
  )
}

function IntegrationsIcon({ className = 'w-5 h-5 mr-4 flex-shrink-0' }) {
  return (
    <svg viewBox="0 0 18 18" className={className}>
      <path
        d="M7.943 10.057a.73.73 0 010 1.066.756.756 0 01-1.065 0 3.753 3.753 0 010-5.303l2.655-2.655a3.753 3.753 0 015.302 0 3.753 3.753 0 010 5.302l-1.117 1.118a5.18 5.18 0 00-.3-1.815l.352-.36a2.236 2.236 0 000-3.18 2.236 2.236 0 00-3.18 0L7.943 6.877a2.236 2.236 0 000 3.18zm2.115-3.18a.756.756 0 011.065 0 3.753 3.753 0 010 5.303l-2.655 2.655a3.753 3.753 0 01-5.303 0 3.753 3.753 0 010-5.303l1.118-1.117a5.25 5.25 0 00.3 1.823l-.353.352a2.236 2.236 0 000 3.18 2.236 2.236 0 003.18 0l2.648-2.647a2.236 2.236 0 000-3.18.73.73 0 010-1.065z"
        fill="currentColor"
      />
    </svg>
  )
}

function LogoutIcon({ className = 'w-5 h-5 mr-4 flex-shrink-0' }) {
  return (
    <svg viewBox="0 0 24 24" className={className}>
      <path
        d="M16.56 5.44l-1.45 1.45A5.969 5.969 0 0118 12a6 6 0 11-12 0c0-2.17 1.16-4.06 2.88-5.12L7.44 5.44A7.961 7.961 0 004 12a8 8 0 0016 0c0-2.72-1.36-5.12-3.44-6.56zM13 3h-2v10h2"
        fill="currentColor"
      />
    </svg>
  )
}

export default function SettingsView() {
  const navigate = useNavigate()
  const { tab } = useParams()

  // Default active tab on desktop is 'account'
  // On mobile, if no tab param is in URL, activeSubpage is null (renders menu list)
  const [activeTab, setActiveTab] = useState(tab || 'account')
  const [showLogoutModal, setShowLogoutModal] = useState(false)

  // Keep activeTab in sync with the URL, including returning to /settings.
  useEffect(() => {
    setActiveTab(tab || 'account')
  }, [tab])

  const settingsTabs = [
    {
      id: 'account',
      label: 'Account',
      icon: AccountIcon,
    },
    {
      id: 'subscription',
      label: 'Subscription',
      icon: SubscriptionIcon,
    },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: NotificationsIcon,
    },
    {
      id: 'integrations',
      label: 'Integrations',
      icon: IntegrationsIcon,
    },
  ]

  const handleTabSelect = (tabId) => {
    setActiveTab(tabId)
    navigate(`/settings/${tabId}`)
  }

  const { logout } = useAuth()
  const { settingsLoadError } = useSettings()

  const handleMobileBack = () => {
    navigate('/settings')
  }

  const handleLogout = async () => {
    try {
      await logout()
    } catch (err) {
      console.error('Logout error:', err)
    }
    navigate('/')
  }

  const renderActiveContent = () => {
    let content = null
    switch (activeTab) {
      case 'account':
        content = <AccountSettings />
        break
      case 'subscription':
        content = <SubscriptionSettings />
        break
      case 'notifications':
        content = <NotificationSettings />
        break
      case 'integrations':
        content = <IntegrationSettings />
        break
      default:
        content = <AccountSettings />
        break
    }

    return (
      <>
        {settingsLoadError && (
          <div className="text-[var(--hb-red)] text-sm mb-4 font-normal">
            {settingsLoadError}
          </div>
        )}
        {content}
      </>
    )
  }

  // Active subpage on mobile is only active if tab is in URL
  const isMobileSubpageActive = Boolean(tab)

  // Current tab object
  const currentTabObj = settingsTabs.find((t) => t.id === activeTab) || settingsTabs[0]

  return (
    <div className="h-screen overflow-hidden flex bg-[var(--hb-bg-300)] text-[var(--hb-on-bg-primary)] font-lato">
      {/* 72px Left Icon Rail (Hidden on mobile <= 768px) */}
      <AppSidebar />

      {/* ======================================================== */}
      {/* DESKTOP & TABLET LAYOUT (> 768px)                         */}
      {/* One unified layout with fixed navigation rail and         */}
      {/* independently scrollable content column                   */}
      {/* ======================================================== */}
      <div className="hidden md:flex flex-1 h-full min-h-0 overflow-hidden bg-[var(--hb-bg-300)]">
        {/* Settings Navigation menu */}
        <aside
          className="settings-nav h-full flex-shrink-0 flex flex-col w-[280px] ml-[calc(50%-540px)] pt-[120px] pb-10 md:max-w-[240px] md:w-[240px] md:ml-10 min-[1200px]:max-w-none min-[1200px]:w-[280px] min-[1200px]:ml-[calc(50%-540px)] xl:w-[280px] xl:ml-[calc(50%-540px)]"
          aria-label="Settings navigation"
        >
          {/* Subheader */}
          <h3 className="text-[14px] font-[600] uppercase tracking-[1.25px] text-[var(--hb-on-bg-secondary)] mb-4 px-4">
            SETTINGS
          </h3>

          {/* Navigation buttons */}
          <nav className="flex flex-col gap-1" aria-label="Settings categories">
            {settingsTabs.map((item) => {
              const Icon = item.icon
              const isActive = activeTab === item.id

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleTabSelect(item.id)}
                  className={`h-[48px] w-full flex items-center px-4 rounded-[8px] text-[14px] transition-colors cursor-pointer text-left ${
                    isActive
                      ? 'bg-[var(--hb-purple)] text-[var(--hb-on-accent)] font-[600] ring-1 ring-[var(--hb-purple)] shadow-[0_0_0_1px_var(--hb-purple)]'
                      : 'bg-transparent text-[var(--hb-on-bg-primary)] font-medium hover:bg-[var(--hb-bg-screen)]'
                  }`}
                >
                  <Icon
                    className={`w-5 h-5 mr-4 flex-shrink-0 ${
                      isActive ? 'text-[var(--hb-on-accent)] fill-current' : 'text-[var(--hb-on-bg-secondary)] fill-current'
                    }`}
                  />
                  <span className={isActive ? 'text-[var(--hb-on-accent)] font-[600]' : 'text-[var(--hb-on-bg-primary)]'}>
                    {item.label}
                  </span>
                </button>
              )
            })}

            {/* Spacer */}
            <div className="my-3" />

            {/* Red "Log out" button */}
            <button
              type="button"
              onClick={() => setShowLogoutModal(true)}
              className="h-[48px] w-full flex items-center px-4 rounded-[8px] text-[14px] font-medium text-[var(--hb-red)] hover:text-[var(--hb-red-lighten)] hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer text-left"
            >
              <LogoutIcon className="w-5 h-5 mr-4 flex-shrink-0 text-[var(--hb-red)]" />
              <span>Log out</span>
            </button>
          </nav>
        </aside>

        {/* Right Content Column */}
        <main className="flex-1 min-w-0 h-full min-h-0 overflow-y-auto overflow-x-hidden custom-scrollbar md:px-6 min-[1200px]:pl-10 min-[1200px]:pr-8">
          <div className="w-full max-w-[780px] pt-[120px] pb-10">
            {renderActiveContent()}
          </div>
        </main>
      </div>

      {/* ======================================================== */}
      {/* MOBILE LAYOUT (<= 768px)                                 */}
      {/* ======================================================== */}
      <div className="md:hidden flex-1 min-h-0 flex flex-col overflow-hidden pb-[calc(3.5rem+env(safe-area-inset-bottom,0px))]">
        {!isMobileSubpageActive ? (
          /* Main Settings Menu (matches mobile (3).jpg) */
          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar flex flex-col px-4 pt-6 pb-6">
            {/* Header Title */}
            <h1 className="text-2xl font-bold font-plein text-[var(--hb-on-bg-primary)] tracking-wide mb-6">
              Settings
            </h1>

            {/* List Menu Items */}
            <div className="flex flex-col bg-[var(--hb-bg-100)] rounded-xl overflow-hidden shadow-lg border border-[var(--hb-on-bg-highlight)]">
              {settingsTabs.map((item, index) => {
                const Icon = item.icon
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleTabSelect(item.id)}
                    className={`w-full flex items-center justify-between px-4 py-4 text-left transition-colors hover:bg-[var(--hb-bg-screen)] active:bg-[var(--hb-bg-screen-lighten)] cursor-pointer ${
                      index < settingsTabs.length - 1 ? 'border-b border-[var(--hb-on-bg-highlight)]' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3.5">
                      <Icon className="w-5 h-5 scale-110 text-[var(--hb-on-bg-secondary)]" />
                      <span className="text-base font-medium text-[var(--hb-on-bg-primary)]">{item.label}</span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[var(--hb-on-bg-tertiary)]" />
                  </button>
                )
              })}
            </div>

            {/* Separator / Spacer */}
            <div className="my-4" />

            {/* Log Out button (matches mobile (3).jpg) */}
            <div className="bg-[var(--hb-bg-100)] rounded-xl overflow-hidden shadow-lg border border-[var(--hb-on-bg-highlight)]">
              <button
                type="button"
                onClick={() => setShowLogoutModal(true)}
                className="w-full flex items-center gap-3.5 px-4 py-4 text-left text-[var(--hb-red)] hover:bg-[var(--hb-bg-screen)] active:bg-[var(--hb-bg-screen-lighten)] transition-colors cursor-pointer"
              >
                <LogoutIcon className="w-5 h-5 scale-110 text-[var(--hb-red)]" />
                <span className="text-base font-medium text-[var(--hb-red)]">Log out</span>
              </button>
            </div>
          </div>
        ) : (
          /* Mobile Subpage Drill-down (matches mobile (4)-(8).jpg) */
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {/* Top Bar with < Back button and Page Title */}
            <header className="flex-shrink-0 z-30 bg-[var(--hb-bg-300)]/95 backdrop-blur-md border-b border-[var(--hb-on-bg-highlight)] px-4 h-14 flex items-center justify-between">
              {/* Back button on left */}
              <button
                type="button"
                onClick={handleMobileBack}
                className="flex items-center gap-1 text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] py-1 px-1 -ml-1 text-sm font-medium transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
                <span>Back</span>
              </button>

              {/* Centered Title */}
              <h1 className="text-base font-semibold text-[var(--hb-on-bg-primary)] tracking-wide">
                {currentTabObj.label}
              </h1>

              {/* Spacer on right for visual centering */}
              <div className="w-12" />
            </header>

            {/* Subpage content */}
            <main className="flex-1 min-h-0 p-4 pb-6 overflow-y-auto custom-scrollbar">
              {renderActiveContent()}
            </main>
          </div>
        )}

        {/* Mobile Bottom Navigation Bar */}
        <MobileBottomNav activeTab={tab === 'subscription' ? 'premium' : 'settings'} />
      </div>

      {/* Logout Confirmation Modal */}
      {showLogoutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
          <div className="bg-[var(--hb-bg-100)] rounded-[8px] max-w-[360px] w-full p-6 shadow-2xl animate-in fade-in zoom-in-95 border border-[var(--hb-on-bg-highlight)]">
            <h3 className="text-[20px] font-[600] text-[var(--hb-on-bg-primary)] mb-2">Log Out</h3>
            <p className="text-[16px] font-[400] text-[var(--hb-on-bg-secondary)] mb-6">
              Are you sure you want to logout?
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowLogoutModal(false)}
                className="px-4 py-2 text-sm font-medium bg-transparent text-[var(--hb-purple)] hover:bg-[var(--hb-bg-screen)] rounded-[4px] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="px-4 py-2 text-sm font-[600] bg-[var(--hb-red)] text-white hover:bg-[var(--hb-red-darken)] rounded-[4px] transition-colors cursor-pointer"
              >
                Log Out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
