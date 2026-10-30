import React, { useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Search,
  Plus,
  X,
  Shield,
  Puzzle,
  MoreVertical,
  Lock,
  Star,
  Home,
  ChevronDown,
  MousePointer,
  ExternalLink,
} from 'lucide-react'
import { browserShortcuts } from '../../data/mockData'

export default function VirtualBrowser({ isMobile = false, remoteCursor = null }) {
  const [tabs, setTabs] = useState([
    { id: 1, title: 'New tab', url: '', isHome: true },
  ])
  const [activeTabId, setActiveTabId] = useState(1)
  const [urlInput, setUrlInput] = useState('')
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isBookmarked, setIsBookmarked] = useState(false)
  const [shortcuts, setShortcuts] = useState(browserShortcuts)

  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0]

  const handleAddTab = () => {
    const newId = Date.now()
    const newTab = {
      id: newId,
      title: 'New tab',
      url: '',
      isHome: true,
    }
    setTabs([...tabs, newTab])
    setActiveTabId(newId)
    setUrlInput('')
  }

  const handleCloseTab = (id, e) => {
    e.stopPropagation()
    if (tabs.length === 1) {
      // Keep at least one tab
      setTabs([{ id: Date.now(), title: 'New tab', url: '', isHome: true }])
      setUrlInput('')
      return
    }
    const filtered = tabs.filter((t) => t.id !== id)
    setTabs(filtered)
    if (activeTabId === id) {
      setActiveTabId(filtered[filtered.length - 1].id)
      setUrlInput(filtered[filtered.length - 1].url || '')
    }
  }

  const handleRefresh = () => {
    setIsRefreshing(true)
    setTimeout(() => setIsRefreshing(false), 700)
  }

  const handleGoHome = () => {
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTabId ? { ...t, isHome: true, url: '', title: 'New tab' } : t
      )
    )
    setUrlInput('')
  }

  const handleNavigate = (url, title) => {
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTabId
          ? {
              ...t,
              isHome: false,
              url,
              title: title || url.replace(/^https?:\/\/(www\.)?/, ''),
            }
          : t
      )
    )
    setUrlInput(url)
  }

  const handleSearchSubmit = (e) => {
    e.preventDefault()
    if (!urlInput.trim()) return
    let target = urlInput.trim()
    if (!target.startsWith('http://') && !target.startsWith('https://')) {
      if (target.includes('.') && !target.includes(' ')) {
        target = `https://${target}`
      } else {
        target = `https://duckduckgo.com/?q=${encodeURIComponent(target)}`
      }
    }
    handleNavigate(target, urlInput.trim())
  }

  const handleShortcutClick = (shortcut) => {
    if (shortcut.isAdd) {
      const title = prompt('Enter shortcut name:')
      if (!title) return
      const url = prompt('Enter website URL:', 'https://') || '#'
      const newShortcut = {
        id: `sc-${Date.now()}`,
        title,
        color: '#3e3a4e',
        iconType: 'default',
        url,
      }
      setShortcuts((prev) => [
        ...prev.slice(0, prev.length - 1),
        newShortcut,
        prev[prev.length - 1],
      ])
    } else {
      handleNavigate(shortcut.url, shortcut.title)
    }
  }

  const renderShortcutIcon = (sc) => {
    switch (sc.iconType) {
      case 'infinity':
        return (
          <span className="text-base min-[400px]:text-lg sm:text-2xl font-bold text-[var(--hb-on-bg-primary)] leading-none select-none">
            ∞
          </span>
        )
      case 'sandbox':
        return (
          <div className="w-full h-full bg-[#1e2836] flex flex-col items-center justify-center text-[7px] min-[400px]:text-[8px] sm:text-[10px] text-amber-200 font-mono select-none">
            <span className="text-blue-300">░▒▓</span>
            <span className="text-amber-300">███</span>
          </div>
        )
      case 'youtube':
        return (
          <div className="w-full h-full bg-[#cc0000] flex items-center justify-center">
            <div className="w-0 h-0 border-y-[3px] min-[400px]:border-y-[4px] sm:border-y-[5px] border-y-transparent border-l-[6px] min-[400px]:border-l-[7px] sm:border-l-[9px] border-l-white ml-0.5" />
          </div>
        )
      case 'paint':
        return (
          <div className="w-full h-full bg-white flex items-center justify-center text-[11px] min-[400px]:text-xs sm:text-base">
            🎨
          </div>
        )
      case 'fidget':
        return (
          <div className="w-full h-full bg-[#1c2128] flex items-center justify-center text-[8px] min-[400px]:text-[9px] sm:text-xs font-black tracking-tighter">
            <span className="text-red-400">m</span>
            <span className="text-yellow-400">F</span>
            <span className="text-cyan-400">i</span>
          </div>
        )
      case 'newgrounds':
        return (
          <div className="w-full h-full bg-[#f6921e] flex items-center justify-center text-[9px] min-[400px]:text-[10px] sm:text-xs font-black text-black select-none">
            NG
          </div>
        )
      case 'soundcloud':
        return (
          <div className="w-full h-full bg-[#ff5500] flex items-center justify-center text-[10px] min-[400px]:text-xs sm:text-sm font-bold text-white select-none">
            ☁
          </div>
        )
      case 'plus':
      default:
        return (
          <Plus className="w-3 h-3 min-[400px]:w-3.5 min-[400px]:h-3.5 sm:w-5 sm:h-5 text-[var(--hb-on-bg-secondary)]" />
        )
    }
  }

  return (
    <div className="w-full h-full flex flex-col bg-[var(--hb-bg-300)] overflow-hidden select-none relative font-sans text-[var(--hb-on-bg-primary)]">
      {/* 1. Chrome-Style Top Tab Strip */}
      <div className="bg-[var(--hb-bg-300-darken)] px-1 sm:px-2 pt-1 sm:pt-1.5 flex items-center border-b border-black/30 flex-shrink-0 min-h-[30px] sm:min-h-[36px]">
        {/* Left window/tab dropdown chevron */}
        <button
          type="button"
          className="p-1 text-[var(--hb-on-bg-tertiary)] hover:text-[var(--hb-on-bg-primary)] rounded hover:bg-[var(--hb-bg-screen)] transition-colors mr-1 cursor-pointer hidden sm:block"
          title="Tab list"
        >
          <ChevronDown className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
        </button>

        {/* Tab List */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar max-w-[calc(100%-40px)]">
          {tabs.map((tab) => (
            <div
              key={tab.id}
              onClick={() => {
                setActiveTabId(tab.id)
                setUrlInput(tab.url || '')
              }}
              className={`group flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-t-lg text-[10px] min-[400px]:text-[11px] sm:text-xs cursor-pointer transition-all max-w-[130px] min-[400px]:max-w-[150px] sm:max-w-[180px] border-t border-x ${
                activeTabId === tab.id
                  ? 'bg-[var(--hb-bg-200)] text-[var(--hb-on-bg-primary)] border-[var(--hb-on-bg-disabled)] shadow-sm'
                  : 'bg-[var(--hb-bg-300)] text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-200)] border-transparent'
              }`}
            >
              {/* Chrome/Globe icon */}
              <div className="w-3 h-3 min-[400px]:w-3.5 min-[400px]:h-3.5 rounded-full bg-blue-500/80 flex items-center justify-center text-[7px] sm:text-[8px] text-[var(--hb-on-bg-primary)] flex-shrink-0">
                🌐
              </div>
              <span className="truncate font-normal min-w-0">
                {tab.title || 'New tab'}
              </span>
              <button
                type="button"
                onClick={(e) => handleCloseTab(tab.id, e)}
                className="p-0.5 rounded text-[var(--hb-on-bg-tertiary)] hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] transition-colors ml-auto flex-shrink-0"
                title="Close tab"
              >
                <X className="w-2.5 h-2.5 min-[400px]:w-3 min-[400px]:h-3" />
              </button>
            </div>
          ))}
        </div>

        {/* New Tab (+) Button */}
        <button
          type="button"
          onClick={handleAddTab}
          className="p-1 sm:p-1.5 text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] rounded-full transition-colors ml-1 cursor-pointer flex-shrink-0"
          title="New Tab"
        >
          <Plus className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
        </button>
      </div>

      {/* 2. Chrome-Style Navigation & Address Bar Row */}
      <div className="bg-[var(--hb-bg-200)] px-1.5 min-[400px]:px-2 sm:px-3 py-1 sm:py-1.5 flex items-center gap-1 min-[400px]:gap-1.5 sm:gap-2 border-b border-black/30 flex-shrink-0">
        {/* Navigation buttons: Back, Forward, Refresh, Home */}
        <div className="flex items-center gap-0.5 sm:gap-1 text-[var(--hb-on-bg-secondary)]">
          <button
            type="button"
            onClick={handleGoHome}
            className="p-1 hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] rounded transition-colors cursor-pointer"
            title="Back"
          >
            <ArrowLeft className="w-3 h-3 min-[400px]:w-3.5 min-[400px]:h-3.5 sm:w-4 sm:h-4" />
          </button>
          <button
            type="button"
            className="p-1 text-[var(--hb-on-bg-tertiary)] cursor-default rounded"
            title="Forward"
            disabled
          >
            <ArrowRight className="w-3 h-3 min-[400px]:w-3.5 min-[400px]:h-3.5 sm:w-4 sm:h-4" />
          </button>
          <button
            type="button"
            onClick={handleRefresh}
            className="p-1 hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] rounded transition-colors cursor-pointer"
            title="Reload"
          >
            <RotateCw
              className={`w-3 h-3 min-[400px]:w-3.5 min-[400px]:h-3.5 sm:w-4 sm:h-4 ${
                isRefreshing ? 'animate-spin text-[var(--hb-purple)]' : ''
              }`}
            />
          </button>
          <button
            type="button"
            onClick={handleGoHome}
            className="p-1 hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] rounded transition-colors cursor-pointer hidden min-[480px]:block"
            title="Home"
          >
            <Home className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
          </button>
        </div>

        {/* Address & Search Input Pill with purple focus ring */}
        <form
          onSubmit={handleSearchSubmit}
          className="flex-1 bg-[var(--hb-bg-300)] hover:bg-[var(--hb-bg-300-darken)] focus-within:bg-[var(--hb-bg-300-darken)] border border-[var(--hb-on-bg-disabled)] focus-within:ring-2 focus-within:ring-[var(--hb-purple)] focus-within:border-transparent rounded-full px-2 min-[400px]:px-2.5 sm:px-3 py-0.5 sm:py-1 flex items-center gap-1.5 sm:gap-2 transition-all min-w-0"
        >
          {/* Lock icon */}
          <Lock className="w-2.5 h-2.5 min-[400px]:w-3 min-[400px]:h-3 sm:w-3.5 sm:h-3.5 text-[var(--hb-on-bg-tertiary)] flex-shrink-0" />

          {/* Search / URL input */}
          <input
            type="text"
            placeholder="Search DuckDuckGo or type a URL"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            className="bg-transparent text-[var(--hb-on-bg-primary)] text-[10px] min-[400px]:text-[11px] sm:text-xs w-full outline-none placeholder:text-[var(--hb-on-bg-tertiary)] truncate font-sans"
          />

          {/* Bookmark Star Icon */}
          <button
            type="button"
            onClick={() => setIsBookmarked(!isBookmarked)}
            className="p-0.5 text-[var(--hb-on-bg-tertiary)] hover:text-[var(--hb-on-bg-primary)] transition-colors flex-shrink-0 cursor-pointer"
            title={isBookmarked ? 'Bookmarked' : 'Bookmark this tab'}
          >
            <Star
              className={`w-2.5 h-2.5 min-[400px]:w-3 min-[400px]:h-3 sm:w-3.5 sm:h-3.5 ${
                isBookmarked
                  ? 'text-yellow-400 fill-yellow-400'
                  : 'hover:text-yellow-300'
              }`}
            />
          </button>
        </form>

        {/* Browser Tools on the right */}
        <div className="flex items-center gap-0.5 sm:gap-1 text-[var(--hb-on-bg-secondary)]">
          <button
            type="button"
            className="p-1 hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] rounded transition-colors hidden sm:block cursor-pointer"
            title="Privacy Shield"
          >
            <Shield className="w-3.5 h-3.5 text-red-400" />
          </button>
          <button
            type="button"
            className="p-1 hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] rounded transition-colors hidden md:block cursor-pointer"
            title="Extensions"
          >
            <Puzzle className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            className="p-1 hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] rounded transition-colors cursor-pointer"
            title="Customize and control Hyperbeam"
          >
            <MoreVertical className="w-3 h-3 min-[400px]:w-3.5 min-[400px]:h-3.5 sm:w-4 sm:h-4" />
          </button>
        </div>
      </div>

      {/* 3. Browser Viewport Body */}
      <div className="flex-1 flex flex-col items-center justify-center bg-gradient-to-b from-[var(--hb-bg-200)] via-[var(--hb-bg-300)] to-[var(--hb-bg-300-darken)] relative overflow-hidden p-2 sm:p-4 md:p-6">
        {activeTab.isHome ? (
          /* New Tab Page with DuckDuckGo Search and 8 Shortcuts matching (11).png */
          <div className="w-full max-w-[620px] flex flex-col items-center justify-center my-auto">
            {/* Hyperbeam Wordmark + Icon */}
            <div className="flex items-center justify-center gap-2 sm:gap-4 mb-2 min-[400px]:mb-3 sm:mb-6 md:mb-8">
              <img
                src="/assets/icons/favicon.svg"
                alt="Hyperbeam"
                className="w-7 h-7 min-[400px]:w-8 min-[400px]:h-8 sm:w-12 sm:h-12 md:w-16 md:h-16 flex-shrink-0 drop-shadow-md"
              />
              <span className="font-plein font-bold text-lg min-[400px]:text-xl sm:text-3xl md:text-5xl text-[var(--hb-on-bg-primary)] tracking-widest uppercase truncate drop-shadow-sm">
                HYPERBEAM
              </span>
            </div>

            {/* DuckDuckGo Search Bar Pill */}
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const val = e.currentTarget.elements.search?.value
                if (val) handleNavigate(`https://duckduckgo.com/?q=${encodeURIComponent(val)}`, val)
              }}
              className="w-full bg-white text-black rounded-full px-3 sm:px-5 py-1.5 min-[400px]:py-2 sm:py-3 flex items-center gap-2 sm:gap-3 shadow-xl mb-3 sm:mb-6 md:mb-8"
            >
              <Search className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-gray-500 flex-shrink-0" />
              <input
                name="search"
                type="text"
                placeholder="Search DuckDuckGo or type a URL"
                className="w-full bg-transparent text-[11px] min-[400px]:text-xs sm:text-sm text-gray-800 outline-none placeholder:text-gray-500 font-sans"
              />
            </form>

            {/* 8 Shortcuts Grid / Row matching (11).png */}
            <div className="w-full flex items-center justify-center gap-1.5 min-[380px]:gap-2 sm:gap-4 md:gap-5 flex-nowrap overflow-x-hidden">
              {shortcuts.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => handleShortcutClick(sc)}
                  className="flex flex-col items-center gap-1 group cursor-pointer focus:outline-none flex-shrink-0"
                >
                  <div className="w-8 h-8 min-[400px]:w-9 min-[400px]:h-9 sm:w-11 sm:h-11 rounded-lg sm:rounded-xl overflow-hidden flex items-center justify-center bg-[var(--hb-bg-screen)] border border-[var(--hb-on-bg-disabled)] group-hover:scale-105 group-hover:border-[var(--hb-purple)]/60 transition-all shadow-md">
                    {renderShortcutIcon(sc)}
                  </div>
                  <span className="text-[8px] min-[400px]:text-[9px] sm:text-[11px] text-[var(--hb-on-bg-secondary)] group-hover:text-[var(--hb-on-bg-primary)] transition-colors truncate max-w-[42px] min-[400px]:max-w-[48px] sm:max-w-[64px] text-center">
                    {sc.title}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          /* Active Website Simulator Preview */
          <div className="w-full h-full flex flex-col items-center justify-center bg-[var(--hb-bg-200)] rounded-lg border border-[var(--hb-on-bg-disabled)] p-4 text-center">
            <div className="max-w-md flex flex-col items-center gap-3">
              <div className="w-12 h-12 rounded-full bg-[var(--hb-purple)]/20 text-[var(--hb-purple)] flex items-center justify-center">
                <ExternalLink className="w-6 h-6" />
              </div>
              <h3 className="text-base sm:text-lg font-bold text-[var(--hb-on-bg-primary)] truncate max-w-full">
                {activeTab.title}
              </h3>
              <p className="text-xs text-[var(--hb-on-bg-secondary)] font-mono break-all max-w-full px-2 py-1 bg-black/30 rounded border border-[var(--hb-on-bg-highlight)]">
                {activeTab.url}
              </p>
              <p className="text-xs text-[var(--hb-on-bg-secondary)] leading-relaxed">
                Hyperbeam virtual cloud session is streaming this site to everyone in the room in real time.
              </p>
              <button
                type="button"
                onClick={handleGoHome}
                className="mt-2 bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-darken)] text-[var(--hb-on-accent)] text-xs font-semibold px-4 py-2 rounded-lg transition-colors cursor-pointer"
              >
                Return to New Tab
              </button>
            </div>
          </div>
        )}

        {/* Remote Virtual Cursor Overlay (when moved by mobile trackpad) */}
        {remoteCursor && isMobile && (
          <div
            className="absolute pointer-events-none transition-all duration-75 z-50 flex items-center gap-1.5"
            style={{
              left: `${remoteCursor.x}%`,
              top: `${remoteCursor.y}%`,
              transform: 'translate(-2px, -2px)',
            }}
          >
            <MousePointer className="w-5 h-5 text-[var(--hb-on-bg-primary)] fill-black drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]" />
            <span className="bg-[var(--hb-purple)] text-[var(--hb-on-accent)] text-[9px] font-bold px-1.5 py-0.5 rounded shadow whitespace-nowrap">
              Mute Shadow
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
