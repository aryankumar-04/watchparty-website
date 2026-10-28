import React, { useEffect } from 'react'
import { AlertCircle, Camera, Mic, X } from 'lucide-react'

export default function MediaPermissionsDialog({ isOpen, onClose, onRetry, kind = 'media' }) {
  useEffect(() => {
    if (!isOpen) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const isVideo = kind === 'video' || kind === 'camera'
  const isAudio = kind === 'audio' || kind === 'mic'
  const title = isVideo
    ? 'Camera Access Blocked'
    : isAudio
      ? 'Microphone Access Blocked'
      : 'Camera & Microphone Access Blocked'

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center bg-[rgba(20,20,20,0.8)] p-4 backdrop-blur-[2px] animate-fadeIn"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="permission-dialog-title"
        className="relative w-[calc(100vw-32px)] max-w-[480px] rounded-[4px] bg-[#25272f] p-6 font-lato text-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 flex h-8 w-8 cursor-pointer items-center justify-center rounded text-white/60 transition-colors hover:bg-white/[0.08] hover:text-white"
          aria-label="Close dialog"
          title="Close"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-4 flex items-center gap-3 pr-8">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#e66868]/20 text-[#e66868]">
            {isVideo ? <Camera className="h-5 w-5" /> : isAudio ? <Mic className="h-5 w-5" /> : <AlertCircle className="h-6 w-6" />}
          </div>
          <div>
            <h2 id="permission-dialog-title" className="text-[19px] font-bold leading-tight text-white">
              {title}
            </h2>
            <p className="mt-0.5 text-xs text-[hsla(0,0%,100%,0.66)]">
              Your browser is preventing access to your {isVideo ? 'camera' : isAudio ? 'microphone' : 'devices'}.
            </p>
          </div>
        </div>

        <div className="space-y-3 rounded bg-[#1c1e24] p-3.5 text-[13px] leading-relaxed text-[hsla(0,0%,100%,0.82)] border border-white/5">
          <p className="font-semibold text-white text-sm">How to unblock in your browser:</p>
          <ol className="list-decimal pl-4 space-y-1.5 text-white/75">
            <li>
              Look at the left side of your browser address bar and click the <strong className="text-white">View site info</strong> or <strong className="text-white">padlock / sliders</strong> icon.
            </li>
            <li>
              Find <strong className="text-white">{isVideo ? 'Camera' : isAudio ? 'Microphone' : 'Camera and Microphone'}</strong> in the site permissions.
            </li>
            <li>
              Switch the permission toggle to <span className="text-[#57c95c] font-semibold">Allow</span>.
            </li>
            <li>
              If you are on macOS or Windows, make sure system-level camera/microphone privacy permissions are also granted to your browser.
            </li>
          </ol>
        </div>

        <div className="mt-5 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="h-[38px] cursor-pointer rounded-[4px] border border-white/20 bg-transparent px-5 text-[14px] font-semibold text-white transition-colors hover:bg-white/[0.08]"
          >
            Cancel
          </button>
          {onRetry && (
            <button
              type="button"
              onClick={() => {
                onClose()
                onRetry()
              }}
              className="flex h-[38px] cursor-pointer items-center justify-center rounded-[4px] border-none bg-[#a888ff] px-6 text-[14px] font-semibold text-black transition-colors hover:bg-[#bba2ff]"
            >
              Try again
            </button>
          )}
        </div>
      </section>
    </div>
  )
}
