import React, { useEffect, useRef } from 'react'
import { Copy } from 'lucide-react'

export default function InviteRoomDialog({ isOpen, roomCode, onClose, onToast = () => {} }) {
  const inputRef = useRef(null)
  const roomLink = typeof window === 'undefined' ? '' : `${window.location.origin}/room/${roomCode}`

  useEffect(() => {
    if (!isOpen) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const copyLink = async () => {
    let copied = false
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(roomLink)
        copied = true
      }
    } catch {}

    if (!copied) {
      try {
        inputRef.current?.focus()
        inputRef.current?.select()
        copied = Boolean(document.execCommand?.('copy'))
      } catch {}
    }

    onToast(copied
      ? { type: 'success', title: 'Link copied' }
      : { type: 'error', title: 'Could not copy link', message: 'Select and copy the room link manually.' })
  }

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center bg-[rgba(20,20,20,0.8)] p-4 backdrop-blur-[2px] animate-fadeIn"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="invite-room-title"
        className="relative w-[calc(100vw-32px)] max-w-[440px] rounded-[4px] bg-[var(--hb-bg-100)] p-6 font-lato text-[var(--hb-on-bg-primary)] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 flex h-8 w-8 cursor-pointer items-center justify-center rounded text-[var(--hb-on-bg-secondary)] transition-colors hover:bg-[var(--hb-bg-screen)] hover:text-[var(--hb-on-bg-primary)] md:right-6 md:top-6"
          aria-label="Close invite dialog"
          title="Close"
        >
          <svg className="h-6 w-6 fill-current" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
          </svg>
        </button>

        <h2 id="invite-room-title" className="mb-4 pr-9 text-[20px] font-bold leading-tight">Invite</h2>
        <label htmlFor="invite-room-link" className="mb-2 block text-[13px] font-semibold uppercase tracking-[0.04em] text-[var(--hb-on-bg-secondary)]">
          Share this link with friends
        </label>
        <div className="relative">
          <input
            id="invite-room-link"
            ref={inputRef}
            type="text"
            readOnly
            value={roomLink}
            className="h-[52px] w-full rounded-[4px] border border-[var(--hb-on-bg-disabled)] bg-[var(--hb-bg-screen)] py-3 pl-3 pr-12 text-[15px] text-[var(--hb-on-bg-primary)] outline-none focus:border-[var(--hb-purple)]/60"
            onFocus={(event) => event.currentTarget.select()}
          />
          <button
            type="button"
            onClick={copyLink}
            className="absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center text-[var(--hb-purple)] transition-colors hover:text-[var(--hb-purple-lighten)]"
            aria-label="Copy room link"
            title="Copy link"
          >
            <Copy className="h-5 w-5" />
          </button>
        </div>
      </section>
    </div>
  )
}
