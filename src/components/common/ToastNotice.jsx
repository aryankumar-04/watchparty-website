import React, { useEffect, useRef } from 'react'
import { Check, X } from 'lucide-react'

export default function ToastNotice({ toast, onClose }) {
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    if (!toast) return undefined
    const timer = setTimeout(() => closeRef.current?.(), 6000)
    return () => clearTimeout(timer)
  }, [toast])

  if (!toast) return null

  return (
    <div
      role="alert"
      aria-live="assertive"
      className={`fixed top-4 right-4 z-[1200] w-[min(500px,calc(100vw-2rem))] rounded-md px-4 py-4 shadow-xl flex items-start gap-3 animate-fadeIn ${toast.type === 'success' ? 'bg-[#4dcc57] text-black' : 'bg-[#e85b63] text-white'}`}
    >
      {toast.type === 'success'
        ? <Check className="w-8 h-8 mt-1 shrink-0" />
        : <X className="w-6 h-6 mt-0.5 shrink-0" />}
      <div className="flex-1 min-w-0">
        <div className="font-semibold text-base">{toast.title}</div>
        {toast.message && <div className="mt-1 text-sm leading-snug">{toast.message}</div>}
        {toast.actionLabel && typeof toast.onAction === 'function' && (
          <button type="button" onClick={() => { toast.onAction(); onClose?.() }} className="mt-2 rounded bg-black/15 px-2.5 py-1 text-sm font-semibold hover:bg-black/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/70">
            {toast.actionLabel}
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={onClose}
        className="shrink-0 p-1 -mr-1 -mt-1 hover:bg-black/10 rounded transition-colors"
        aria-label="Dismiss notification"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  )
}
