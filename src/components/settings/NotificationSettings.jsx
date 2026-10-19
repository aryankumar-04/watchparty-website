import React, { useState } from 'react'
import { initialNotificationSettings } from '../../data/mockData'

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

export default function NotificationSettings() {
  const [pushOnSessionStart, setPushOnSessionStart] = useState(
    initialNotificationSettings.pushOnSessionStart || false
  )
  const [emailOnSessionStart, setEmailOnSessionStart] = useState(
    initialNotificationSettings.emailOnSessionStart !== undefined
      ? initialNotificationSettings.emailOnSessionStart
      : true
  )

  return (
    <div className="flex flex-col select-none w-full max-w-[720px]">
      {/* ======================================================== */}
      {/* PUSH NOTIFICATIONS                                       */}
      {/* ======================================================== */}
      <section className="bg-[#25272f] rounded-xl p-6 mb-5 min-w-0">
        <h2 className="text-[14px] font-semibold uppercase tracking-[1.25px] text-[rgba(255,255,255,0.66)] mb-4">
          Push Notifications
        </h2>

        {/* Toggle checkbox row */}
        <div
          className="flex items-start gap-3.5 cursor-pointer group min-w-0"
          onClick={() => setPushOnSessionStart(!pushOnSessionStart)}
        >
          <div className="mt-0.5 flex-shrink-0">
            <Checkbox
              checked={pushOnSessionStart}
              onChange={setPushOnSessionStart}
              ariaLabel="Notify me when a session starts (push)"
            />
          </div>

          <div className="flex flex-col min-w-0 flex-1">
            <span className="text-[16px] font-semibold text-white leading-snug break-words">
              Notify me when a session starts
            </span>
            <span className="text-[14px] font-normal text-[rgba(255,255,255,0.66)] leading-snug mt-1 break-words">
              Receive a push notification when a room you're a member of goes live.
            </span>
          </div>
        </div>
      </section>

      {/* ======================================================== */}
      {/* EMAIL NOTIFICATIONS                                      */}
      {/* ======================================================== */}
      <section className="bg-[#25272f] rounded-xl p-6 mb-5 min-w-0">
        <h2 className="text-[14px] font-semibold uppercase tracking-[1.25px] text-[rgba(255,255,255,0.66)] mb-4">
          Email Notifications
        </h2>

        {/* Toggle checkbox row */}
        <div
          className="flex items-start gap-3.5 cursor-pointer group min-w-0"
          onClick={() => setEmailOnSessionStart(!emailOnSessionStart)}
        >
          <div className="mt-0.5 flex-shrink-0">
            <Checkbox
              checked={emailOnSessionStart}
              onChange={setEmailOnSessionStart}
              ariaLabel="Notify me when a session starts (email)"
            />
          </div>

          <div className="flex flex-col min-w-0 flex-1">
            <span className="text-[16px] font-semibold text-white leading-snug break-words">
              Notify me when a session starts
            </span>
            <span className="text-[14px] font-normal text-[rgba(255,255,255,0.66)] leading-snug mt-1 break-words">
              Receive an email when a room you're a member of goes live.
            </span>
          </div>
        </div>
      </section>
    </div>
  )
}

