import React from 'react'

export default function RoomSettingsInvitesTab() {
  return (
    <div className="w-full font-lato">
      {/* Card 1: ACTIVE INVITE LINKS */}
      <div className="overflow-hidden rounded-xl bg-[var(--hb-bg-100)]">
        <div className="overflow-x-auto">
          <div className="min-w-[480px]">
            {/* Top header row */}
            <div className="grid grid-cols-[minmax(0,1.5fr)_110px_90px_40px] items-center gap-3 border-b border-[var(--hb-on-bg-highlight)] p-4">
              <span className="text-[14px] font-semibold uppercase tracking-[1.25px] text-[var(--hb-on-bg-secondary)]">
                ACTIVE INVITE LINKS
              </span>
              <span className="text-[14px] font-semibold uppercase tracking-[1.25px] text-[var(--hb-on-bg-secondary)]">
                EXPIRES IN
              </span>
              <span className="text-[14px] font-semibold uppercase tracking-[1.25px] text-[var(--hb-on-bg-secondary)]">
                IS VANITY
              </span>
              <div className="flex justify-end">
                <button
                  type="button"
                  aria-label="Add invite link"
                  className="flex cursor-pointer items-center justify-center rounded border-none bg-transparent p-1.5 text-[var(--hb-on-bg-secondary)] transition-colors hover:bg-[var(--hb-bg-screen)] hover:text-[var(--hb-on-bg-primary)]"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
                    <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Table row */}
            <div className="grid grid-cols-[minmax(0,1.5fr)_110px_90px_40px] items-center gap-3 p-4">
              <span className="truncate font-mono text-sm text-[var(--hb-on-bg-primary)]">
                https://hyperbeam.com/i/jjY8f4ls
              </span>
              <span className="text-sm text-[var(--hb-on-bg-primary)]">
                5h 59m
              </span>
              <span className="text-sm text-[var(--hb-on-bg-primary)]">
                No
              </span>
              <div className="flex justify-end">
                <button
                  type="button"
                  aria-label="Revoke invite link"
                  className="flex cursor-pointer items-center justify-center rounded border-none bg-transparent p-1.5 text-[var(--hb-on-bg-secondary)] transition-colors hover:bg-[var(--hb-bg-screen)] hover:text-[var(--hb-on-bg-primary)]"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
                    <path d="M19 13H5v-2h14v2z" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Subtext below card (outside card) */}
      <p className="mt-2.5 text-[14px] text-[var(--hb-on-bg-secondary)]">
        Invite links auto expire in 6h by default. For permanent invites, create a vanity link.
      </p>

      {/* Card 2: VANITY LINKS */}
      <div className="mt-5 overflow-hidden rounded-xl bg-[var(--hb-bg-100)]">
        <div className="overflow-x-auto">
          <div className="min-w-[480px]">
            {/* Top header row */}
            <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1.2fr)_40px] items-center gap-3 border-b border-[var(--hb-on-bg-highlight)] p-4">
              <div className="flex items-center gap-1.5 text-[14px] font-semibold uppercase tracking-[1.25px] text-[var(--hb-on-bg-secondary)]">
                <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-[var(--hb-yellow)]">
                  <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.62L12 2 9.19 8.62 2 9.24l5.45 4.73L5.82 21 12 17.27z" />
                </svg>
                <span>VANITY LINKS</span>
              </div>
              <div className="text-[14px] font-semibold uppercase tracking-[1.25px] text-[var(--hb-on-bg-secondary)]">
                POINTING TO ROOM
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  aria-label="Add vanity link"
                  className="flex cursor-pointer items-center justify-center rounded border-none bg-transparent p-1.5 text-[var(--hb-on-bg-secondary)] transition-colors hover:bg-[var(--hb-bg-screen)] hover:text-[var(--hb-on-bg-primary)]"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
                    <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Card inner content */}
        <div className="flex flex-col items-center p-6 text-center">
          <h4 className="text-[16px] font-semibold text-[var(--hb-on-bg-primary)]">
            Claim a custom invite URL by creating a Vanity Link!
          </h4>
          <div className="mt-3.5 rounded-lg border border-[var(--hb-on-bg-disabled)] bg-[var(--hb-bg-screen)] px-4 py-2 font-mono text-sm text-[var(--hb-on-bg-secondary)]">
            hyperbeam.com/v/<span className="text-[var(--hb-purple)]">whatever-you-want-👾!</span>
          </div>
          <button
            type="button"
            className="mt-4 flex cursor-pointer items-center gap-1.5 rounded border-none bg-[var(--hb-purple)] px-4 py-2.5 text-sm font-semibold text-[var(--hb-on-accent)] transition-colors hover:bg-[var(--hb-purple-lighten)]"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
              <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" />
            </svg>
            <span>Create vanity link</span>
          </button>
        </div>
      </div>
    </div>
  )
}
