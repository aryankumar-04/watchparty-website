import React from 'react'
import RoomSettingsCheckbox from './RoomSettingsCheckbox'

export default function RoomSettingsExperimentalTab({ className = '' }) {
  return (
    <div className={`w-full ${className}`}>
      {/* Card 1: EXPERIMENTAL FEATURES */}
      <div className="bg-[var(--hb-bg-100)] rounded-xl p-6">
        <h3 className="font-lato text-[14px] font-semibold uppercase tracking-[1.25px] text-[var(--hb-on-bg-secondary)] mb-2">
          EXPERIMENTAL FEATURES
        </h3>
        <RoomSettingsCheckbox
          id="experimental-alt-interface"
          title="Alternative voice & video interface"
          description="Moves voice & video chat to below the shared browser."
          checked={false}
          onChange={() => {}}
        />
      </div>
    </div>
  )
}
