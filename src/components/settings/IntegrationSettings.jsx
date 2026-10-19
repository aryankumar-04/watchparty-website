import React, { useState } from 'react'
import { initialIntegrationSettings } from '../../data/mockData'
import { Check } from 'lucide-react'

function Checkbox({ checked, onChange, disabled = false, ariaLabel }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-label={ariaLabel}
      aria-checked={checked}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation()
        if (!disabled && onChange) onChange(!checked)
      }}
      className={`w-7 h-7 rounded-[4px] flex-shrink-0 flex items-center justify-center transition-colors ${
        disabled
          ? 'bg-white/[0.16] cursor-not-allowed text-black'
          : checked
          ? 'bg-[#a888ff] border-[1.6px] border-[#a888ff] text-black cursor-pointer'
          : 'bg-white/[0.08] border-[1.6px] border-[#ced4da]/40 hover:border-white/70 cursor-pointer'
      }`}
    >
      {checked && (
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-none stroke-current stroke-[3]">
          <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </button>
  )
}

export default function IntegrationSettings() {
  const [discordRoleClaimed, setDiscordRoleClaimed] = useState(
    initialIntegrationSettings.discordRoleClaimed || false
  )
  const [richPresenceEnabled] = useState(
    initialIntegrationSettings.richPresenceEnabled !== undefined
      ? initialIntegrationSettings.richPresenceEnabled
      : true
  )
  const [allowJoinThroughStatus] = useState(
    initialIntegrationSettings.allowJoinThroughStatus !== undefined
      ? initialIntegrationSettings.allowJoinThroughStatus
      : true
  )

  const [toastMessage, setToastMessage] = useState('')

  const handleClaimRole = () => {
    setDiscordRoleClaimed(true)
    setToastMessage('Discord role claimed! Check your Discord server profile.')
    setTimeout(() => setToastMessage(''), 3500)
  }

  return (
    <div className="flex flex-col select-none w-full max-w-[720px]">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-6 right-6 z-50 bg-[#25272f] border border-[#a888ff]/40 text-white px-4 py-2.5 rounded-lg shadow-xl text-sm flex items-center gap-2">
          <Check className="w-4 h-4 text-[#a888ff]" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* ======================================================== */}
      {/* DISCORD ROLE                                             */}
      {/* ======================================================== */}
      <section className="bg-[#25272f] rounded-xl p-6 mb-5 min-w-0">
        <h2 className="text-[14px] font-semibold uppercase tracking-[1.25px] text-[rgba(255,255,255,0.66)] mb-4">
          DISCORD ROLE
        </h2>

        {/* Heading with gold star SVG */}
        <div className="flex items-start gap-2 mb-5 min-w-0">
          <svg
            viewBox="0 0 24 24"
            className="w-[22px] h-[22px] fill-[#efc55a] flex-shrink-0 mt-0.5"
            aria-hidden="true"
          >
            <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.62L12 2 9.19 8.62 2 9.24l5.45 4.73L5.82 21 12 17.27z" />
          </svg>
          <h3 className="text-[16px] font-semibold text-white leading-normal min-w-0 break-words flex-1">
            Upgrade to Premium to claim the Subscriber role on Hyperbeam's Discord server!
          </h3>
        </div>

        {/* Claim Discord Role button */}
        <button
          type="button"
          onClick={handleClaimRole}
          className="h-11 px-4 rounded bg-[#a888ff] hover:bg-[#bba2ff] active:scale-[0.98] text-black font-semibold text-base flex items-center gap-2 transition-colors cursor-pointer max-w-full"
        >
          <svg
            viewBox="0 0 24 24"
            className="w-6 h-6 fill-black flex-shrink-0"
            aria-hidden="true"
          >
            <path d="M18.93 5.264A16.491 16.491 0 0014.86 4a.062.062 0 00-.066.031c-.175.313-.37.72-.506 1.041a15.226 15.226 0 00-4.573 0A10.538 10.538 0 009.2 4.032a.064.064 0 00-.065-.031 16.447 16.447 0 00-4.07 1.263.058.058 0 00-.028.023C2.444 9.16 1.734 12.939 2.083 16.67a.069.069 0 00.026.047 16.584 16.584 0 004.994 2.525.065.065 0 00.07-.023c.385-.526.728-1.08 1.022-1.662a.063.063 0 00-.035-.088 10.917 10.917 0 01-1.56-.744.064.064 0 01-.007-.106c.105-.079.21-.16.31-.243a.062.062 0 01.065-.009c3.273 1.494 6.817 1.494 10.051 0a.062.062 0 01.066.008c.1.083.204.165.31.244a.064.064 0 01-.005.106c-.499.291-1.017.537-1.561.743a.064.064 0 00-.034.089c.3.582.643 1.135 1.02 1.66a.063.063 0 00.07.025 16.53 16.53 0 005.003-2.525.064.064 0 00.026-.046c.417-4.314-.699-8.061-2.957-11.384a.05.05 0 00-.026-.023zM8.684 14.398c-.985 0-1.797-.905-1.797-2.016 0-1.11.796-2.015 1.797-2.015 1.01 0 1.813.912 1.798 2.015 0 1.111-.796 2.016-1.798 2.016zm6.646 0c-.986 0-1.797-.905-1.797-2.016 0-1.11.796-2.015 1.797-2.015 1.009 0 1.813.912 1.797 2.015 0 1.111-.788 2.016-1.797 2.016z" />
          </svg>
          <span className="truncate">{discordRoleClaimed ? 'Discord Role Claimed' : 'Claim Discord Role'}</span>
        </button>
      </section>

      {/* ======================================================== */}
      {/* DISCORD RICH PRESENCE                                    */}
      {/* ======================================================== */}
      <section className="bg-[#25272f] rounded-xl p-6 min-w-0">
        <h2 className="text-[14px] font-semibold uppercase tracking-[1.25px] text-[rgba(255,255,255,0.66)] mb-4">
          DISCORD RICH PRESENCE
        </h2>

        {/* Informational text */}
        <p className="text-[16px] font-semibold text-white mb-4 break-words">
          Download the Hyperbeam Desktop Client to use the Discord Rich Presence integration.
        </p>

        {/* Download Desktop Client button */}
        <div className="max-w-full">
          <a
            href="/download/"
            role="button"
            className="h-12 px-4 rounded bg-[#a888ff] hover:bg-[#bba2ff] active:scale-[0.98] text-black font-semibold text-base flex items-center gap-2 mb-6 inline-flex w-fit max-w-full transition-colors"
          >
            <svg
              viewBox="0 0 24 24"
              className="w-6 h-6 fill-black flex-shrink-0"
              aria-hidden="true"
            >
              <path d="M5 20h14v-2H5v2zM19 9h-4V3H9v6H5l7 7 7-7z" />
            </svg>
            <span className="truncate">Download Desktop Client</span>
          </a>
        </div>

        {/* Two disabled checkboxes */}
        <div className="flex flex-col gap-4">
          {/* Toggle 1: Enable Rich Presence Integration */}
          <div
            className="flex items-start gap-3.5 opacity-50 cursor-not-allowed select-none min-w-0"
            aria-disabled="true"
          >
            <div className="mt-0.5 flex-shrink-0">
              <Checkbox
                checked={richPresenceEnabled}
                disabled={true}
                ariaLabel="Enable Rich Presence Integration"
              />
            </div>
            <div className="flex flex-col min-w-0 flex-1">
              <span className="text-[16px] font-semibold text-white leading-snug break-words">
                Enable Rich Presence Integration
              </span>
              <span className="text-[14px] font-normal text-[rgba(255,255,255,0.66)] leading-snug mt-1 break-words">
                Displays your current open room on your Discord profile
              </span>
            </div>
          </div>

          {/* Toggle 2: Allow joining active room through status */}
          <div
            className="flex items-start gap-3.5 opacity-50 cursor-not-allowed select-none min-w-0"
            aria-disabled="true"
          >
            <div className="mt-0.5 flex-shrink-0">
              <Checkbox
                checked={allowJoinThroughStatus}
                disabled={true}
                ariaLabel="Allow joining active room through status"
              />
            </div>
            <div className="flex flex-col min-w-0 flex-1">
              <span className="text-[16px] font-semibold text-white leading-snug break-words">
                Allow joining active room through status
              </span>
              <span className="text-[14px] font-normal text-[rgba(255,255,255,0.66)] leading-snug mt-1 break-words">
                Displays an 'Ask to Join' button on your Discord profile and enables chat invitations
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
