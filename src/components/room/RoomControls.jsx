import React, { useState } from 'react'
import { currentUser } from '../../data/mockData'

// Exact Hyperbeam vector SVGs extracted from original app.js
const SvgPower = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 17" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M12.56 2.44l-1.45 1.45A5.969 5.969 0 0114 9 6 6 0 112 9c0-2.17 1.16-4.06 2.88-5.12L3.44 2.44A7.961 7.961 0 000 9a8 8 0 0016 0c0-2.72-1.36-5.12-3.44-6.56zM9 0H7v10h2" fill="currentColor"/>
  </svg>
)

const SvgRequestsCursor = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="7 3 11.5 18.1" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M13.2 21.1l-2.7-5.9L7 18V3l11.5 9.6-4.4.9 2.7 5.9-3.6 1.7z" fill="currentColor"/>
  </svg>
)

const SvgVolumeHigh = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.84-5 6.7v2.07c4-.91 7-4.49 7-8.77 0-4.28-3-7.86-7-8.77zM16.5 12c0-1.77-1-3.29-2.5-4.03V16c1.5-.71 2.5-2.24 2.5-4zM3 9v6h4l5 5V4L7 9H3z" fill="currentColor"/>
  </svg>
)

const SvgVolumeMute = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M12 4L9.91 6.09 12 8.18V4zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.26c-.67.51-1.6 1.02-2.25 1.02v2.06c1.38 0 2.63-.44 3.69-1.19l2.73 2.73 1.27-1.27L4.27 3zM19 12c0 .82-.15 1.61-.41 2.34l1.53 1.53c.56-1.17.88-2.48.88-3.87 0-4.28-3-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zm-2.5 0c0-1.77-1-3.29-2.5-4.03v2.21l2.45 2.45c.05-.2.05-.42.05-.63z" fill="currentColor"/>
  </svg>
)

const SvgPopout = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7zm5 16H5V5h7V3H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7h-2v7z" fill="currentColor"/>
  </svg>
)

const SvgTheaterLayout = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M20 4H4a2 2 0 00-2 2v12a2 2 0 002 2h16a2 2 0 002-2V6a2 2 0 00-2-2zm-5 14H4V6h11v12z" fill="currentColor"/>
  </svg>
)

const SvgFullscreenEnter = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M3 3h6.429v2.571H5.57V9.43H3V3zm11.571 0H21v6.429h-2.571V5.57H14.57V3zm3.858 11.571H21V21h-6.429v-2.571h3.858V14.57zm-9 3.858V21H3v-6.429h2.571v3.858H9.43z" fill="currentColor"/>
  </svg>
)

const SvgFullscreenExit = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M14.571 14.571H21v2.572h-3.857V21H14.57v-6.429zM3 14.571h6.429V21H6.857v-3.857H3V14.57zM6.857 3H9.43v6.429H3V6.857h3.857V3zM21 6.857V9.43h-6.429V3h2.572v3.857H21z" fill="currentColor"/>
  </svg>
)

const SvgLock = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M12 17a2 2 0 100-4 2 2 0 000 4zm6-9a2 2 0 012 2v10a2 2 0 01-2 2H6a2 2 0 01-2-2V10a2 2 0 012-2h1V6a5 5 0 1110 0v2h1zm-6-5a3 3 0 00-3 3v2h6V6a3 3 0 00-3-3z" fill="currentColor"/>
  </svg>
)

const SvgUnlock = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M18 20V10H6v10h12zm0-12a2 2 0 012 2v10a2 2 0 01-2 2H6a2 2 0 01-2-2V10a2 2 0 012-2h9V6a3 3 0 00-6 0H7a5 5 0 1110 0v2h1zm-6 9a2 2 0 110-4 2 2 0 010 4z" fill="currentColor"/>
  </svg>
)

const SvgMoreVertical = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M12 16a2 2 0 110 4 2 2 0 010-4zm0-6a2 2 0 110 4 2 2 0 010-4zm0-6a2 2 0 110 4 2 2 0 010-4z" fill="currentColor"/>
  </svg>
)

const SvgAddUser = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M15 14c-2.67 0-8 1.33-8 4v2h16v-2c0-2.67-5.33-4-8-4zm-9-4V7H4v3H1v2h3v3h2v-3h3v-2H6zm9 2a4 4 0 100-8 4 4 0 000 8z" fill="currentColor"/>
  </svg>
)

export default function RoomControls({
  onDisconnect,
  isLandscapeMobile = false,
}) {
  const [volume, setVolume] = useState(80)
  const [isMuted, setIsMuted] = useState(false)
  const [isLocked, setIsLocked] = useState(true)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [hasControl, setHasControl] = useState(true)
  const [requestsCount, setRequestsCount] = useState(0)

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {})
      setIsFullscreen(true)
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {})
      }
      setIsFullscreen(false)
    }
  }

  // Mobile Landscape compact view matching mobile landscape specifications
  if (isLandscapeMobile) {
    return (
      <div className="h-12 bg-[#101114] border-t border-white/10 px-3 flex items-center justify-between select-none z-20 flex-shrink-0 w-full">
        {/* Left: Volume control */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsMuted(!isMuted)}
            className="hover:text-white text-white/70 transition-colors p-1"
            title={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted || volume === 0 ? (
              <SvgVolumeMute className="w-4 h-4 text-red-400" />
            ) : (
              <SvgVolumeHigh className="w-4 h-4" />
            )}
          </button>
          <input
            type="range"
            min="0"
            max="100"
            value={isMuted ? 0 : volume}
            onChange={(e) => {
              setVolume(Number(e.target.value))
              if (isMuted) setIsMuted(false)
            }}
            className="w-16 h-1 bg-white/20 rounded-lg appearance-none cursor-pointer accent-[#a888ff]"
          />
        </div>

        {/* Center: Avatar & Invite */}
        <div className="flex items-center gap-2">
          <div className="relative group cursor-pointer" title={`${currentUser.name} (has control)`}>
            <div className="w-8 h-8 rounded-full overflow-hidden border-2 border-[#a888ff] shadow-md">
              <img
                src={currentUser.avatarUrl}
                alt={currentUser.name}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="absolute -bottom-1 -right-1 bg-black rounded-full p-0.5 border border-white/20 shadow">
              <SvgRequestsCursor className="w-2 h-2 text-white fill-white" />
            </div>
          </div>

          <button
            type="button"
            onClick={() => alert('Invite link copied!')}
            className="w-7 h-7 rounded-full bg-white/[0.08] hover:bg-white/[0.14] flex items-center justify-center text-white/70 hover:text-white transition-colors cursor-pointer"
            title="Invite friend"
          >
            <SvgAddUser className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right: Lock & More */}
        <div className="flex items-center gap-2 text-white/70">
          <button
            type="button"
            onClick={() => setIsLocked(!isLocked)}
            className="p-1 hover:text-white"
            title={isLocked ? 'Room is locked' : 'Room is unlocked'}
          >
            {isLocked ? (
              <SvgLock className="w-4 h-4 text-white/80" />
            ) : (
              <SvgUnlock className="w-4 h-4 text-[#57c95c]" />
            )}
          </button>
          <button type="button" className="p-1 hover:text-white" title="More options">
            <SvgMoreVertical className="w-4 h-4" />
          </button>
        </div>
      </div>
    )
  }

  // Desktop & Tablet: Exact 2-Row Bottom Area (124px: 44px Row 1 + 80px Row 2)
  return (
    <div className="flex flex-col bg-[#1e1f25] border-t border-white/[0.08] select-none z-20 flex-shrink-0 w-full font-sans">
      {/* Row 1: Controls (44px) */}
      <div className="h-11 px-4 flex items-center justify-between border-b border-white/[0.06] text-white">
        {/* Left Cluster */}
        <div className="flex items-center gap-2.5">
          {/* Power / Disconnect button (hidden on tablet) */}
          <button
            type="button"
            onClick={onDisconnect}
            className="p-1.5 text-white/50 hover:text-white rounded hover:bg-white/[0.08] transition-colors cursor-pointer max-[992px]:hidden"
            title="Power off / Leave room"
          >
            <SvgPower className="w-4 h-4" />
          </button>

          {/* Red "Report Issue" button (hidden on tablet) */}
          <button
            type="button"
            onClick={() => alert('Report Issue dialog opened')}
            className="bg-[#e66868] hover:bg-[#ff7b7b] text-black font-semibold text-sm px-3.5 py-1 rounded-[4px] shadow-sm flex items-center justify-center cursor-pointer transition-colors max-[992px]:hidden"
          >
            Report Issue
          </button>

          {/* "Requests" button (hidden on tablet) */}
          <button
            type="button"
            onClick={() => alert(requestsCount > 0 ? `${requestsCount} control requests pending` : 'No pending control requests')}
            className="bg-white/[0.08] hover:bg-white/[0.14] text-white/90 text-sm px-3 py-1 rounded-[4px] flex items-center gap-2 transition-colors cursor-pointer max-[992px]:hidden"
            title="Control request status"
          >
            <SvgRequestsCursor className="w-3.5 h-3.5 text-white/70" />
            <span>Requests</span>
            {requestsCount > 0 && (
              <span className="ml-0.5 px-1.5 py-0.2 bg-[#a888ff] text-black text-[11px] font-bold rounded">
                {requestsCount}
              </span>
            )}
          </button>

          {/* On Tablet (<=992px): Volume control sits on the left! */}
          <div className="hidden max-[992px]:flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsMuted(!isMuted)}
              className="hover:text-white text-white/70 transition-colors p-1 cursor-pointer"
              title={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted || volume === 0 ? (
                <SvgVolumeMute className="w-4 h-4 text-red-400" />
              ) : (
                <SvgVolumeHigh className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              min="0"
              max="100"
              value={isMuted ? 0 : volume}
              onChange={(e) => {
                setVolume(Number(e.target.value))
                if (isMuted) setIsMuted(false)
              }}
              className="w-24 h-1.5 bg-white/20 rounded-full appearance-none cursor-pointer accent-[#a888ff]"
            />
          </div>
        </div>

        {/* Right Cluster */}
        <div className="flex items-center gap-3 text-white/60">
          {/* Volume controls (Desktop >992px) */}
          <div className="flex items-center gap-2 max-[992px]:hidden">
            <button
              type="button"
              onClick={() => setIsMuted(!isMuted)}
              className="hover:text-white text-white/70 transition-colors p-1 cursor-pointer"
              title={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted || volume === 0 ? (
                <SvgVolumeMute className="w-4 h-4 text-red-400" />
              ) : (
                <SvgVolumeHigh className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              min="0"
              max="100"
              value={isMuted ? 0 : volume}
              onChange={(e) => {
                setVolume(Number(e.target.value))
                if (isMuted) setIsMuted(false)
              }}
              className="w-24 h-1.5 bg-white/20 rounded-full appearance-none cursor-pointer accent-[#a888ff]"
            />
          </div>

          {/* Open external / Popout (Desktop only) */}
          <button
            type="button"
            className="hover:text-white p-1 hover:bg-white/[0.08] rounded transition-colors max-[992px]:hidden cursor-pointer"
            title="Popout Browser"
          >
            <SvgPopout className="w-4 h-4" />
          </button>

          {/* Side panel toggle (Desktop only) */}
          <button
            type="button"
            className="hover:text-white p-1 hover:bg-white/[0.08] rounded transition-colors max-[992px]:hidden cursor-pointer"
            title="Toggle Side Panel"
          >
            <SvgTheaterLayout className="w-4 h-4" />
          </button>

          {/* Fullscreen button (Desktop only) */}
          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="hover:text-white p-1 hover:bg-white/[0.08] rounded transition-colors max-[992px]:hidden cursor-pointer"
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          >
            {isFullscreen ? (
              <SvgFullscreenExit className="w-4 h-4" />
            ) : (
              <SvgFullscreenEnter className="w-4 h-4" />
            )}
          </button>

          {/* Room Lock button (Visible on both Desktop and Tablet) */}
          <button
            type="button"
            onClick={() => setIsLocked(!isLocked)}
            className="hover:text-white p-1 hover:bg-white/[0.08] rounded transition-colors cursor-pointer"
            title={isLocked ? 'Room is locked' : 'Room is unlocked'}
          >
            {isLocked ? (
              <SvgLock className="w-4 h-4 text-white/80" />
            ) : (
              <SvgUnlock className="w-4 h-4 text-[#57c95c]" />
            )}
          </button>

          {/* Three-dot menu button (Visible on both Desktop and Tablet) */}
          <button
            type="button"
            className="hover:text-white p-1 hover:bg-white/[0.08] rounded transition-colors cursor-pointer"
            title="More options"
          >
            <SvgMoreVertical className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Row 2: Participants Dock (80px) */}
      <div className="h-20 bg-[#1e1f25] flex items-center justify-center gap-4 relative">
        {/* Large 64px User Avatar with remote cursor indicator */}
        <div
          className="relative group cursor-pointer"
          title={`${currentUser.name} (${hasControl ? 'Has Remote Control' : 'Viewer'})`}
          onClick={() => setHasControl(!hasControl)}
        >
          <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-[#a888ff] shadow-xl hover:scale-105 transition-transform">
            <img
              src={currentUser.avatarUrl}
              alt={currentUser.name}
              className="w-full h-full object-cover"
            />
          </div>
          {hasControl && (
            <div className="absolute -bottom-0.5 -right-0.5 bg-black rounded-full w-5 h-5 border border-white/20 shadow flex items-center justify-center">
              <SvgRequestsCursor className="w-3 h-3 text-white fill-white" />
            </div>
          )}
        </div>

        {/* Large 64px Round Add User Button */}
        <button
          type="button"
          onClick={() => alert('Invite link copied!')}
          className="w-16 h-16 rounded-full bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-white/70 hover:text-white transition-colors cursor-pointer shadow-xl"
          title="Invite member"
        >
          <SvgAddUser className="w-6 h-6" />
        </button>
      </div>
    </div>
  )
}
