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
          className={`w-full h-[52px] bg-white/[0.08] hover:bg-white/[0.12] focus:bg-white/[0.10] text-white text-[16px] rounded-[4px] pt-[19.2px] px-[12.8px] pb-[4.8px] outline-none transition-colors duration-150 ${
            error
              ? 'border border-[#e66868] focus:border-[#e66868]'
              : 'border border-white/[0.16] focus:border-[#a888ff]'
          }`}
          {...props}
        />
        <label
          htmlFor={id}
          className={`absolute left-[12.8px] pointer-events-none transition-all duration-150 select-none leading-none ${
            isFloating
              ? 'top-[6px] text-[12px] font-medium text-white/50'
              : 'top-[16px] text-[16px] text-white/60'
          }`}
        >
          {label}
        </label>
      </div>
      {error && (
        <small className="text-[#e66868] text-xs mt-1 text-left select-none font-normal">
          {error}
        </small>
      )}
    </div>
  )
}
