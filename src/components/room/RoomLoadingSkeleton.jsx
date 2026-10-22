import React from 'react'

function SkeletonBlock({ className = '' }) {
  return <div aria-hidden="true" className={`animate-pulse rounded bg-white/[0.07] ${className}`} />
}

export default function RoomLoadingSkeleton({
  isMobile,
  leftPanelWidth,
  rightPanelWidth,
  bottomPanelHeight,
  rightPanelHeight,
}) {
  if (isMobile) {
    return (
      <div role="status" aria-label="Loading room" className="flex h-[100dvh] max-h-[100dvh] w-full flex-col overflow-hidden bg-[#17181c]">
        <section className="flex-[4] min-h-0 flex flex-col overflow-hidden bg-black">
          <div className="h-14 shrink-0 border-b border-white/[0.08] bg-[#25272f] px-4 flex items-center gap-3">
            <SkeletonBlock className="h-6 w-6 rounded-full" />
            <SkeletonBlock className="h-5 w-32" />
            <div className="ml-auto flex gap-2"><SkeletonBlock className="h-8 w-8 rounded-lg" /><SkeletonBlock className="h-8 w-8 rounded-lg" /></div>
          </div>
          <div className="flex-1 min-h-0 flex items-center justify-center bg-black">
            <div className="w-1/3 flex flex-col items-center gap-3">
              <SkeletonBlock className="aspect-square w-2/3 rounded-2xl" />
              <SkeletonBlock className="h-5 w-full" />
              <SkeletonBlock className="h-4 w-4/5" />
              <SkeletonBlock className="h-10 w-3/4 rounded-lg" />
            </div>
          </div>
        </section>
        <div className="h-1.5 shrink-0 bg-white/[0.08]" />
        <section className="flex-[6] min-h-0 flex flex-col overflow-hidden bg-[#25272f]">
          <div className="h-10 shrink-0 grid grid-cols-3 border-b border-white/[0.06] bg-[#17181c]">
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index} className="flex items-center justify-center border-t-2 border-transparent"><SkeletonBlock className="h-6 w-7 rounded" /></div>
            ))}
          </div>
          <div className="flex-1 min-h-0 flex items-center justify-center">
            <div className="w-2/3 flex flex-col items-center gap-4">
              <SkeletonBlock className="h-7 w-3/4" />
              <SkeletonBlock className="h-5 w-full" />
              <SkeletonBlock className="h-12 w-3/5 rounded-lg" />
            </div>
          </div>
          <div className="h-16 shrink-0 border-t border-white/[0.06] bg-[#17181c] px-4 flex items-center"><SkeletonBlock className="h-5 w-2/3" /></div>
        </section>
        <span className="sr-only">Loading room</span>
      </div>
    )
  }

  return (
    <div role="status" aria-label="Loading room" className="flex h-[100dvh] max-h-[100dvh] w-full overflow-hidden bg-[#17181c]">
      <aside style={{ width: leftPanelWidth }} className="shrink-0 bg-[#17181c] px-5 py-6 flex flex-col items-center gap-8">
        <SkeletonBlock className="h-8 w-8 rounded-lg" />
        <SkeletonBlock className="h-6 w-6 rounded-full" />
        <SkeletonBlock className="h-6 w-6 rounded-full" />
        <div className="mt-auto flex flex-col items-center gap-6"><SkeletonBlock className="h-6 w-6 rounded-full" /><SkeletonBlock className="h-10 w-10 rounded-full" /></div>
      </aside>
      <div className="w-1.5 shrink-0 bg-white/[0.08]" />
      <main className="flex-1 min-w-0 h-full flex flex-col overflow-hidden bg-black">
        <div className="flex-1 min-h-0 flex items-center justify-center">
          <div className="w-1/3 flex flex-col items-center gap-3">
            <SkeletonBlock className="aspect-square w-2/3 rounded-2xl" />
            <SkeletonBlock className="h-6 w-full" />
            <SkeletonBlock className="h-4 w-4/5" />
            <SkeletonBlock className="h-10 w-3/4 rounded-lg" />
          </div>
        </div>
        <div className="h-1.5 shrink-0 bg-white/[0.08]" />
        <div style={{ height: bottomPanelHeight }} className="shrink-0 bg-[#1e1f25] flex items-center justify-center gap-4">
          <SkeletonBlock className="h-14 w-14 rounded-full" />
          <SkeletonBlock className="h-14 w-14 rounded-full" />
        </div>
      </main>
      <div className="w-1.5 shrink-0 bg-white/[0.08]" />
      <aside style={{ width: rightPanelWidth, height: rightPanelHeight || '100%', alignSelf: 'flex-end' }} className="shrink-0 flex flex-col overflow-hidden bg-[#25272f] shadow-lg">
        <div className="h-1.5 shrink-0 bg-white/[0.08]" />
        <div className="h-[72px] shrink-0 flex items-center gap-3 px-4 border-b border-white/[0.08]"><SkeletonBlock className="h-10 w-10 rounded-full" /><div className="flex-1 flex flex-col gap-2"><SkeletonBlock className="h-4 w-2/3" /><SkeletonBlock className="h-3 w-1/3" /></div></div>
        <div className="h-10 shrink-0 flex border-b border-white/[0.06] bg-[#17181c]"><SkeletonBlock className="m-auto h-5 w-6 rounded" /><SkeletonBlock className="m-auto h-5 w-6 rounded" /><SkeletonBlock className="m-auto h-5 w-6 rounded" /></div>
        <div className="flex-1 min-h-0" />
        <div className="h-16 shrink-0 border-t border-white/[0.06] px-4 flex items-center"><SkeletonBlock className="h-5 w-2/3" /></div>
      </aside>
      <span className="sr-only">Loading room</span>
    </div>
  )
}
