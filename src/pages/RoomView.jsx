import React, { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AppSidebar from '../components/common/AppSidebar'
import VirtualBrowser from '../components/room/VirtualBrowser'
import RoomControls from '../components/room/RoomControls'
import RoomRightPanel from '../components/room/RoomRightPanel'
import { initialRooms } from '../data/mockData'

// Exact Hyperbeam vector SVGs extracted from original app.js
const SvgBackArrow = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M20 11v2H8l5.5 5.5-1.42 1.42L4.16 12l7.92-7.92L13.5 5.5 8 11h12z"/>
  </svg>
)

const SvgSettingsGear = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 00.12-.61l-1.92-3.32a.488.488 0 00-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54A.484.484 0 0014 2.3h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.81 8.77c-.12.21-.08.47.12.61L4.96 11c-.05.3-.07.62-.07.94s.02.64.07.94l-2.03 1.58a.49.49 0 00-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/>
  </svg>
)

const SvgAddUser = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M15 14c-2.67 0-8 1.33-8 4v2h16v-2c0-2.67-5.33-4-8-4zm-9-4V7H4v3H1v2h3v3h2v-3h3v-2H6zm9 2a4 4 0 100-8 4 4 0 000 8z"/>
  </svg>
)

const SvgCursorPointer = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="7 3 11.5 18.1" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M13.2 21.1l-2.7-5.9L7 18V3l11.5 9.6-4.4.9 2.7 5.9-3.6 1.7z"/>
  </svg>
)

const SvgChatTab = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M17 12V3a1 1 0 00-1-1H3a1 1 0 00-1 1v14l4-4h10a1 1 0 001-1zm4-6h-2v9H6v2a1 1 0 001 1h11l4 4V7a1 1 0 00-1-1z"/>
  </svg>
)

const SvgCallTab = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M6.62 10.79c1.44 2.83 3.76 5.15 6.59 6.59l2.2-2.2c.28-.28.67-.36 1.02-.25 1.12.37 2.32.57 3.57.57a1 1 0 011 1V20a1 1 0 01-1 1A17 17 0 013 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"/>
  </svg>
)

export default function RoomView() {
  const navigate = useNavigate()
  const room = initialRooms[0] || {
    id: 'mute-shadows-room',
    name: "Mute Shadow's Room",
    avatarUrl: '/assets/icons/room-avatar.png',
    onlineCount: 1,
  }

  const [windowSize, setWindowSize] = useState({
    width: typeof window !== 'undefined' ? window.innerWidth : 1200,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  })
  const [mobileTab, setMobileTab] = useState('chat') // 'chat' | 'call'
  const [cursorPos, setCursorPos] = useState({ x: 50, y: 50 })

  useEffect(() => {
    const handleResize = () => {
      setWindowSize({
        width: window.innerWidth,
        height: window.innerHeight,
      })
    }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  const isMobile = windowSize.width <= 768
  const isLandscapeMobile = isMobile && windowSize.width > windowSize.height
  const isTablet = windowSize.width > 768 && windowSize.width <= 992
  const isDesktop = windowSize.width > 992

  const handleDisconnect = () => {
    if (confirm('Leave this room and return to rooms dashboard?')) {
      navigate('/rooms')
    }
  }

  return (
    <div className="room-container flex h-full h-[100dvh] max-h-[100dvh] w-full max-w-full overflow-hidden bg-[#17181c] text-white font-sans select-none overscroll-none">
      {/* 1. Mobile Portrait Layout (<= 768px portrait) matching original mobile view */}
      {isMobile && !isLandscapeMobile ? (
        <div className="flex-1 flex flex-col h-full h-[100dvh] max-h-[100dvh] w-full max-w-full overflow-hidden bg-[#17181c]">
          {/* Mobile Top Header (56px, bg #25272f) */}
          <header className="h-14 bg-[#25272f] border-b border-white/[0.08] px-3 flex items-center justify-between z-30 flex-shrink-0">
            {/* Left: Back Arrow + Large 20px Room Title (wraps onto 2 lines if long) */}
            <div className="flex items-center gap-2.5 min-w-0">
              <Link
                to="/rooms"
                className="p-1.5 -ml-1 text-white/80 hover:text-white transition-colors cursor-pointer flex-shrink-0"
                title="Back to Rooms"
              >
                <SvgBackArrow className="w-6 h-6" />
              </Link>
              <h1 className="text-[20px] font-semibold text-white leading-tight break-words line-clamp-2 max-w-[210px] min-[400px]:max-w-[240px]">
                {room.name}
              </h1>
            </div>

            {/* Right: Settings gear, Add friend, Cursor indicator (large touch targets) */}
            <div className="flex items-center gap-1 flex-shrink-0 text-white/80">
              <button
                type="button"
                onClick={() => alert('Room Settings')}
                className="w-10 h-10 flex items-center justify-center hover:text-white rounded-lg hover:bg-white/[0.08] transition-colors cursor-pointer"
                title="Room Settings"
              >
                <SvgSettingsGear className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => alert('Invite link copied!')}
                className="w-10 h-10 flex items-center justify-center hover:text-white rounded-lg hover:bg-white/[0.08] transition-colors cursor-pointer"
                title="Invite Friends"
              >
                <SvgAddUser className="w-5 h-5" />
              </button>

              <button
                type="button"
                className="w-10 h-10 flex items-center justify-center text-[#a888ff] hover:text-white rounded-lg hover:bg-white/[0.08] transition-colors cursor-pointer"
                title="Mute Shadow has the remote control"
              >
                <SvgCursorPointer className="w-5 h-5 fill-[#a888ff]" />
              </button>
            </div>
          </header>

          {/* Upper Section: 16:9 Virtual Browser Preview */}
          <div className="w-full aspect-video bg-black flex items-center justify-center overflow-hidden flex-shrink-0 border-b border-white/[0.08] relative">
            <VirtualBrowser isMobile={true} remoteCursor={cursorPos} />
          </div>

          {/* Under Stage: Two-Tab Bar (Chat & Call, 50px) */}
          <div className="h-[50px] bg-[#1e1f25] border-b border-white/[0.08] flex items-center flex-shrink-0">
            {/* Chat Tab */}
            <button
              type="button"
              onClick={() => setMobileTab('chat')}
              className={`flex-1 h-full flex items-center justify-center transition-colors relative cursor-pointer ${
                mobileTab === 'chat'
                  ? 'text-white'
                  : 'text-white/40 hover:text-white/70'
              }`}
              title="Chat"
            >
              <SvgChatTab className="w-6 h-6" />
              {mobileTab === 'chat' && (
                <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-[#a888ff]" />
              )}
            </button>

            {/* Call Tab */}
            <button
              type="button"
              onClick={() => setMobileTab('call')}
              className={`flex-1 h-full flex items-center justify-center transition-colors relative cursor-pointer ${
                mobileTab === 'call'
                  ? 'text-white'
                  : 'text-white/40 hover:text-white/70'
              }`}
              title="Call"
            >
              <SvgCallTab className="w-6 h-6" />
              {mobileTab === 'call' && (
                <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-[#a888ff]" />
              )}
            </button>
          </div>

          {/* Middle section: Flex column container that takes all remaining space */}
          <div className="flex-1 flex flex-col min-h-0 bg-[#25272f] overflow-hidden relative">
            <RoomRightPanel
              isMobile={true}
              isMobilePortrait={true}
              hideHeader={true}
              activeMobileTab={mobileTab}
              showMobileTabs={true}
            />
          </div>
        </div>
      ) : isLandscapeMobile ? (
        /* 2. Mobile Landscape Layout */
        <div className="flex-1 flex h-full w-full overflow-hidden">
          {/* Left Narrow Rail */}
          <AppSidebar activeRoom={true} />

          {/* Center Expanded 16:9 Browser + Compact Controls */}
          <div className="flex-1 flex flex-col min-w-0 h-full relative overflow-hidden bg-black">
            <div className="flex-1 w-full h-full flex items-center justify-center overflow-hidden bg-[#101114]">
              <VirtualBrowser isMobile={true} remoteCursor={cursorPos} />
            </div>
            <RoomControls
              isLandscapeMobile={true}
              onDisconnect={handleDisconnect}
            />
          </div>

          {/* Right Side Panel */}
          <div className="w-[300px] flex-shrink-0 h-full border-l border-white/[0.08] bg-[#25272f]">
            <RoomRightPanel
              isMobile={true}
              hideHeader={false}
              activeMobileTab={mobileTab}
              onMobileTabChange={setMobileTab}
            />
          </div>
        </div>
      ) : (
        /* 3. Desktop (>992px) & Tablet (769px-992px) Layout: Side-by-Side 3 columns */
        <>
          {/* Left 72px App Icon Rail */}
          <AppSidebar activeRoom={true} />

          {/* Center Stage & Bottom Hub */}
          <main className="flex-1 flex flex-col min-w-0 h-full relative overflow-hidden bg-black">
            {/* Center Browser Canvas: Letterboxed on Tablet with black bars top and bottom */}
            <div className="flex-1 w-full h-full flex items-center justify-center overflow-hidden bg-black">
              {isTablet ? (
                <div className="w-full max-h-full aspect-video flex items-center justify-center bg-[#101114]">
                  <VirtualBrowser remoteCursor={cursorPos} />
                </div>
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-[#101114]">
                  <VirtualBrowser remoteCursor={cursorPos} />
                </div>
              )}
            </div>

            {/* Bottom Control Hub (2 stacked rows: 44px Controls + 80px Participants Dock) */}
            <RoomControls onDisconnect={handleDisconnect} />
          </main>

          {/* Right Side Panel: Permanently Docked (300px, #25272f) on BOTH Desktop and Tablet! */}
          <div className="w-[300px] flex-shrink-0 h-full z-10 shadow-lg">
            <RoomRightPanel />
          </div>
        </>
      )}
    </div>
  )
}
