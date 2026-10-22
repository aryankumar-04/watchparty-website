import React from 'react'

export default function RoomCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-[12px] border border-white/[0.04] bg-[#1e1f25] animate-pulse" aria-hidden="true">
      <div className="aspect-[16/9] bg-white/[0.06]" />
      <div className="flex items-center gap-4 p-4">
        <div className="h-[52px] w-[52px] shrink-0 rounded-full bg-white/[0.08]" />
        <div className="min-w-0 flex-1 space-y-3">
          <div className="h-4 w-3/5 rounded bg-white/[0.08]" />
          <div className="h-3 w-2/5 rounded bg-white/[0.06]" />
        </div>
        <div className="h-9 w-9 shrink-0 rounded-full bg-white/[0.06]" />
      </div>
    </div>
  )
}
