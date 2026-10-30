import React, { useState, useEffect } from 'react'
import { useSettings } from '../../context/SettingsContext'
import { getNetworkMessage } from '../../services/networkUtils'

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
          ? 'bg-[var(--hb-on-bg-disabled)] cursor-not-allowed text-[var(--hb-on-accent)]'
          : checked
          ? 'bg-[var(--hb-purple)] border-[1.6px] border-[var(--hb-purple)] text-[var(--hb-on-accent)] cursor-pointer'
          : 'bg-[var(--hb-bg-screen)] border-[1.6px] border-[var(--hb-on-bg-disabled)] hover:border-[var(--hb-on-bg-secondary)] cursor-pointer'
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
  const { notificationSettings, updateNotifications } = useSettings()

  const [pushError, setPushError] = useState('')
  const [emailError, setEmailError] = useState('')
  const [isUpdatingPush, setIsUpdatingPush] = useState(false)
  const [isUpdatingEmail, setIsUpdatingEmail] = useState(false)

  // Immediately stop spinners and disabled states when browser goes offline
  useEffect(() => {
    const handleOffline = () => {
      setIsUpdatingPush(false)
      setIsUpdatingEmail(false)
    }
    window.addEventListener('offline', handleOffline)
    return () => window.removeEventListener('offline', handleOffline)
  }, [])

  const pushSessionStart = Boolean(notificationSettings?.pushSessionStart)
  const emailSessionStart =
    notificationSettings?.emailSessionStart !== undefined
      ? Boolean(notificationSettings.emailSessionStart)
      : true

  const handleTogglePush = async (newValue) => {
    if (isUpdatingPush) return
    setIsUpdatingPush(true)
    setPushError('')
    try {
      await updateNotifications({ pushSessionStart: newValue })
    } catch (err) {
      setPushError(getNetworkMessage(err))
    } finally {
      setIsUpdatingPush(false)
    }
  }

  const handleToggleEmail = async (newValue) => {
    if (isUpdatingEmail) return
    setIsUpdatingEmail(true)
    setEmailError('')
    try {
      await updateNotifications({ emailSessionStart: newValue })
    } catch (err) {
      setEmailError(getNetworkMessage(err))
    } finally {
      setIsUpdatingEmail(false)
    }
  }

  return (
    <div className="flex flex-col select-none w-full max-w-[720px]">
      {/* ======================================================== */}
      {/* PUSH NOTIFICATIONS                                       */}
      {/* ======================================================== */}
      <section className="bg-[var(--hb-bg-100)] rounded-xl p-6 mb-5 min-w-0">
        <h2 className="text-[14px] font-semibold uppercase tracking-[1.25px] text-[var(--hb-on-bg-secondary)] mb-4">
          Push Notifications
        </h2>

        {/* Toggle checkbox row */}
        <div
          className="flex items-start gap-3.5 cursor-pointer group min-w-0"
          onClick={() => handleTogglePush(!pushSessionStart)}
        >
          <div className="mt-0.5 flex-shrink-0">
            <Checkbox
              checked={pushSessionStart}
              onChange={handleTogglePush}
              disabled={isUpdatingPush}
              ariaLabel="Notify me when a session starts (push)"
            />
          </div>

          <div className="flex flex-col min-w-0 flex-1">
            <span className="text-[16px] font-semibold text-[var(--hb-on-bg-primary)] leading-snug break-words">
              Notify me when a session starts
            </span>
            <span className="text-[14px] font-normal text-[var(--hb-on-bg-secondary)] leading-snug mt-1 break-words">
              Receive a push notification when a room you're a member of goes live.
            </span>
          </div>
        </div>

        {pushError && (
          <span className="text-[var(--hb-red)] text-xs mt-2 ml-10 font-normal block">
            {pushError}
          </span>
        )}
      </section>

      {/* ======================================================== */}
      {/* EMAIL NOTIFICATIONS                                      */}
      {/* ======================================================== */}
      <section className="bg-[var(--hb-bg-100)] rounded-xl p-6 mb-5 min-w-0">
        <h2 className="text-[14px] font-semibold uppercase tracking-[1.25px] text-[var(--hb-on-bg-secondary)] mb-4">
          Email Notifications
        </h2>

        {/* Toggle checkbox row */}
        <div
          className="flex items-start gap-3.5 cursor-pointer group min-w-0"
          onClick={() => handleToggleEmail(!emailSessionStart)}
        >
          <div className="mt-0.5 flex-shrink-0">
            <Checkbox
              checked={emailSessionStart}
              onChange={handleToggleEmail}
              disabled={isUpdatingEmail}
              ariaLabel="Notify me when a session starts (email)"
            />
          </div>

          <div className="flex flex-col min-w-0 flex-1">
            <span className="text-[16px] font-semibold text-[var(--hb-on-bg-primary)] leading-snug break-words">
              Notify me when a session starts
            </span>
            <span className="text-[14px] font-normal text-[var(--hb-on-bg-secondary)] leading-snug mt-1 break-words">
              Receive an email when a room you're a member of goes live.
            </span>
          </div>
        </div>

        {emailError && (
          <span className="text-[var(--hb-red)] text-xs mt-2 ml-10 font-normal block">
            {emailError}
          </span>
        )}
      </section>
    </div>
  )
}
