import React from 'react'

export default function RoomCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-[12px] border border-[var(--hb-on-bg-highlight)] bg-[var(--hb-bg-200)] animate-pulse" aria-hidden="true">
      <div className="aspect-[16/9] bg-[var(--hb-bg-screen)]" />
      <div className="flex items-center gap-4 p-4">
        <div className="h-[52px] w-[52px] shrink-0 rounded-full bg-[var(--hb-bg-screen)]" />
        <div className="min-w-0 flex-1 space-y-3">
          <div className="h-4 w-3/5 rounded bg-[var(--hb-bg-screen)]" />
          <div className="h-3 w-2/5 rounded bg-[var(--hb-bg-screen)]" />
        </div>
        <div className="h-9 w-9 shrink-0 rounded-full bg-[var(--hb-bg-screen)]" />
      </div>
    </div>
  )
}
