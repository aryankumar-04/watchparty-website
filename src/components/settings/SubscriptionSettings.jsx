import React from 'react'
import { premiumPerks } from '../../data/mockData'
import { useSettings } from '../../context/SettingsContext'
import ComingSoonPopover from '../common/ComingSoonPopover'

export default function SubscriptionSettings() {
  const { subscriptionSettings } = useSettings()

  const planName = subscriptionSettings?.plan
    ? subscriptionSettings.plan.charAt(0).toUpperCase() + subscriptionSettings.plan.slice(1)
    : 'Free'

  const renderPerkIcon = (iconKey) => {
    switch (iconKey) {
      case 'clock':
      case 'no-interruptions':
        return (
          <svg viewBox="0 0 24 24" className="w-7 h-7 fill-[var(--hb-purple)]">
            <path d="M19.03 7.39l1.42-1.42c-.45-.51-.9-.97-1.41-1.41L17.62 6c-1.55-1.26-3.5-2-5.62-2a9 9 0 000 18c5 0 9-4.03 9-9 0-2.12-.74-4.07-1.97-5.61zM13 14h-2V7h2v7zm2-13H9v2h6V1z" />
          </svg>
        )
      case 'hd':
      case 'ultra-bitrate':
        return (
          <svg viewBox="0 0 24 24" className="w-7 h-7 fill-[var(--hb-purple)]">
            <path d="M5 7h2v4h2V7h2v10H9v-4H7v4H5V7m8 0h3a3 3 0 013 3v4a3 3 0 01-3 3h-3V7m3 8a1 1 0 001-1v-4a1 1 0 00-1-1h-1v6h1z" />
          </svg>
        )
      case 'save':
      case 'save-states':
        return (
          <svg viewBox="0 0 24 24" className="w-7 h-7 fill-[var(--hb-purple)]">
            <path d="M15 9H5V5h10v4zm-3 10a3 3 0 110-6 3 3 0 010 6zm5-16H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V7l-4-4z" />
          </svg>
        )
      case 'palette':
      case 'profile-colors':
        return (
          <svg viewBox="0 0 24 24" className="w-7 h-7 fill-[var(--hb-purple)]">
            <path d="M17.5 12a1.5 1.5 0 110-3 1.5 1.5 0 010 3zm-3-4a1.5 1.5 0 110-3 1.5 1.5 0 010 3zm-5 0a1.5 1.5 0 110-3 1.5 1.5 0 010 3zm-3 4a1.5 1.5 0 110-3 1.5 1.5 0 010 3zM12 3a9 9 0 100 18 1.5 1.5 0 001.5-1.5c0-.39-.15-.74-.39-1-.23-.27-.38-.62-.38-1a1.5 1.5 0 011.5-1.5H16a5 5 0 005-5c0-4.42-4.03-8-9-8z" />
          </svg>
        )
      case 'refresh':
      case 'autosave':
        return (
          <svg viewBox="0 0 24 24" className="w-7 h-7 fill-[var(--hb-purple)]">
            <path d="M12 3a9 9 0 00-9 9H0l4 4 4-4H5a7 7 0 017-7 7 7 0 017 7 7 7 0 01-7 7c-1.5 0-2.91-.5-4.06-1.3L6.5 19.14A9.115 9.115 0 0012 21a9 9 0 009-9 9 9 0 00-9-9m2 9a2 2 0 00-2-2 2 2 0 00-2 2 2 2 0 002 2 2 2 0 002-2z" />
          </svg>
        )
      case 'link':
      case 'custom-room-url':
        return (
          <svg viewBox="0 0 24 24" className="w-7 h-7 fill-[var(--hb-purple)]">
            <path d="M10.59 13.41c.41.39.41 1.03 0 1.42-.39.39-1.03.39-1.42 0a5.003 5.003 0 010-7.07l3.54-3.54a5.003 5.003 0 017.07 0 5.003 5.003 0 010 7.07l-1.49 1.49c.01-.82-.12-1.64-.4-2.42l.47-.48a2.982 2.982 0 000-4.24 2.982 2.982 0 00-4.24 0l-3.53 3.53a2.982 2.982 0 000 4.24zm2.82-4.24c.39-.39 1.03-.39 1.42 0a5.003 5.003 0 010 7.07l-3.54 3.54a5.003 5.003 0 01-7.07 0 5.003 5.003 0 010-7.07l1.49-1.49c-.01.82.12 1.64.4 2.43l-.47.47a2.982 2.982 0 000 4.24 2.982 2.982 0 004.24 0l3.53-3.53a2.982 2.982 0 000-4.24.973.973 0 010-1.42z" />
          </svg>
        )
      case 'gif':
      case 'animated-avatars':
        return (
          <svg viewBox="0 0 24 24" className="w-7 h-7 fill-[var(--hb-purple)]">
            <path d="M11 8h2v8h-2V8zM7.67 8H4.33C3.53 8 3 8.67 3 9.33v5.34c0 .66.53 1.33 1.33 1.33h3.34c.8 0 1.33-.67 1.33-1.33V12H7v2H5v-4h4v-.67C9 8.67 8.47 8 7.67 8zM21 10V8h-6v8h2v-2h2.5v-2H17v-2h4z" />
          </svg>
        )
      case 'heart':
      case 'support-us':
        return (
          <svg viewBox="0 0 24 24" className="w-7 h-7 fill-[var(--hb-purple)]">
            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.27 2 8.5 2 5.41 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.08C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.41 22 8.5c0 3.77-3.4 6.86-8.55 11.53L12 21.35z" />
          </svg>
        )
      default:
        return null
    }
  }

  return (
    <div className="flex flex-col gap-6 select-none w-full">
      {/* ======================================================== */}
      {/* PLAN CARD                                                */}
      {/* ======================================================== */}
      <section className="bg-[var(--hb-bg-100)] rounded-xl p-6">
        {/* Header */}
        <h2 className="text-[14px] font-semibold text-[var(--hb-on-bg-secondary)] uppercase tracking-[1.25px] pb-4 mb-2">
          PLAN
        </h2>

        {/* Content row */}
        <div className="flex items-center justify-between min-w-0 gap-3">
          <span className="text-[16px] font-normal text-[var(--hb-on-bg-primary)] truncate min-w-0">
            {planName}
          </span>

          <ComingSoonPopover>
            <button
              type="button"
              className="w-[90px] h-[34px] rounded bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-lighten)] text-[var(--hb-on-accent)] font-semibold text-base transition-colors flex items-center justify-center cursor-pointer flex-shrink-0"
            >
              Upgrade
            </button>
          </ComingSoonPopover>
        </div>
      </section>

      {/* ======================================================== */}
      {/* PREMIUM PERKS                                            */}
      {/* ======================================================== */}
      <div>
        <h3 className="text-[16px] font-semibold text-[var(--hb-purple)] mt-2 mb-4">
          Premium Perks
        </h3>

        {/* Responsive Grid: 3 cols on desktop (>1200px), 2 cols on tablet/sm, 1 col on mobile */}
        <div className="grid grid-cols-1 sm:grid-cols-2 min-[1200px]:grid-cols-3 gap-4">
          {premiumPerks.map((perk) => (
            <div
              key={perk.id}
              className="bg-[var(--hb-bg-100)] rounded-xl p-6 md:p-4 lg:p-5 min-[1200px]:p-6 flex flex-col justify-start min-w-0"
            >
              {/* Card header row */}
              <div className="flex items-center justify-start min-h-[28px]">
                <div className="w-7 h-7 flex-shrink-0 mr-2 -ml-0.5">
                  {renderPerkIcon(perk.icon || perk.id)}
                </div>
                <h4 className="text-[20px] font-semibold text-[var(--hb-on-bg-primary)] leading-normal m-0 min-w-0 break-words">
                  {perk.title}
                </h4>
              </div>

              {/* Description */}
              <p className="text-[14px] leading-relaxed text-[var(--hb-on-bg-secondary)] mt-3 break-words">
                {perk.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
