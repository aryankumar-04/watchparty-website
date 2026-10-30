import React, { useState } from 'react'

export default function FloatInput({
  id,
  type = 'text',
  label,
  value,
  onChange,
  onBlur,
  onFocus,
  error,
  autoFocus = false,
  required = false,
  className = '',
  ...props
}) {
  const [isFocused, setIsFocused] = useState(false)
  const isFloating = isFocused || (value !== undefined && value !== null && String(value).length > 0)

  const handleFocus = (e) => {
    setIsFocused(true)
    if (onFocus) onFocus(e)
  }

  const handleBlur = (e) => {
    setIsFocused(false)
    if (onBlur) onBlur(e)
  }

  return (
    <div className={`w-full flex flex-col mb-4 ${className}`}>
      <div className="relative w-full">
        <input
          id={id}
          type={type}
          value={value}
          onChange={onChange}
          onFocus={handleFocus}
          onBlur={handleBlur}
          autoFocus={autoFocus}
          required={required}
          className={`w-full h-[52px] bg-[var(--hb-bg-screen)] hover:bg-[var(--hb-bg-screen-lighten)] focus:bg-[var(--hb-bg-screen-lighten)] text-[var(--hb-on-bg-primary)] text-[16px] rounded-[4px] pt-[19.2px] px-[12.8px] pb-[4.8px] outline-none transition-colors duration-150 ${
            error
              ? 'border border-[var(--hb-red)] focus:border-[var(--hb-red)]'
              : 'border border-[var(--hb-on-bg-highlight)] focus:border-[var(--hb-purple)]'
          }`}
          {...props}
        />
        <label
          htmlFor={id}
          className={`absolute left-[12.8px] pointer-events-none transition-all duration-150 select-none leading-none ${
            isFloating
              ? 'top-[6px] text-[12px] font-medium text-[var(--hb-on-bg-tertiary)]'
              : 'top-[16px] text-[16px] text-[var(--hb-on-bg-secondary)]'
          }`}
        >
          {label}
        </label>
      </div>
      {error && (
        <small className="text-[var(--hb-red)] text-xs mt-1 text-left select-none font-normal">
          {error}
        </small>
      )}
    </div>
  )
}
