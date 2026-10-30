import React, { useEffect, useState } from 'react'
import { AlertTriangle, X } from 'lucide-react'

export default function ShutdownRoomDialog({ isOpen, onClose, onConfirm }) {
  const [isClosing, setIsClosing] = useState(false)

  useEffect(() => {
    if (isOpen) setIsClosing(false)
  }, [isOpen])

  useEffect(() => {
    if (!isOpen || isClosing) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, isClosing, onClose])

  if (!isOpen) return null

  const closeRoom = async () => {
    if (isClosing) return
    setIsClosing(true)
    try {
      await onConfirm()
    } catch {
      setIsClosing(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center bg-[rgba(20,20,20,0.8)] p-4 backdrop-blur-[2px] animate-fadeIn"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isClosing) onClose()
      }}
    >
      <section
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="shutdown-room-title"
        className="relative w-[calc(100vw-32px)] max-w-[440px] rounded-[4px] bg-[var(--hb-bg-100)] p-6 font-lato text-[var(--hb-on-bg-primary)] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          disabled={isClosing}
          className="absolute right-4 top-4 flex h-8 w-8 cursor-pointer items-center justify-center rounded text-[var(--hb-on-bg-secondary)] transition-colors hover:bg-[var(--hb-bg-screen)] hover:text-[var(--hb-on-bg-primary)] disabled:cursor-not-allowed disabled:opacity-50"
          aria-label="Close confirmation"
          title="Close"
        >
          <X className="h-5 w-5" />
        </button>
        <div className="mb-3 flex items-center gap-3 pr-8">
          <AlertTriangle className="h-6 w-6 shrink-0 text-[var(--hb-red)]" />
          <h2 id="shutdown-room-title" className="text-[20px] font-bold leading-tight">Close this room for everyone?</h2>
        </div>
        <p className="text-[14px] leading-relaxed text-[var(--hb-on-bg-secondary)]">
          Everyone will be returned to Rooms. The room and its saved data will stay available to join again.
        </p>
        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isClosing}
            className="h-[38px] cursor-pointer rounded-[4px] border border-[var(--hb-on-bg-disabled)] bg-transparent px-5 text-[15px] font-semibold text-[var(--hb-on-bg-primary)] transition-colors hover:bg-[var(--hb-bg-screen)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={closeRoom}
            disabled={isClosing}
            className="flex h-[38px] cursor-pointer items-center justify-center rounded-[4px] border-none bg-[var(--hb-red)] px-6 text-[15px] font-semibold text-[var(--hb-on-dark-accent)] transition-colors hover:bg-[var(--hb-red-lighten)] disabled:cursor-wait disabled:opacity-60"
          >
            {isClosing ? 'Closing...' : 'Close room'}
          </button>
        </div>
      </section>
    </div>
  )
}
