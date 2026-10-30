import React, { useState, useRef, useEffect } from 'react'
import { ChevronDown } from 'lucide-react'

export default function CustomDropdown({
  label,
  options = [],
  value,
  onChange,
  onBlur,
  error,
  className = '',
  id,
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [highlightedIndex, setHighlightedIndex] = useState(-1)
  const dropdownRef = useRef(null)
  const buttonRef = useRef(null)
  const listRef = useRef(null)

  const selectedIndex = options.findIndex((opt) => opt.value === value)
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : null
  const hasValue = Boolean(selectedOption && selectedOption.value)

  const listboxId = id ? `${id}-listbox` : 'custom-dropdown-listbox'

  // Sync highlighted index when dropdown opens or closes
  useEffect(() => {
    if (isOpen) {
      const idx = options.findIndex((opt) => opt.value === value)
      setHighlightedIndex(idx >= 0 ? idx : 0)
    } else {
      setHighlightedIndex(-1)
    }
  }, [isOpen, value, options])

  // Scroll highlighted item into view within the dropdown options container
  useEffect(() => {
    if (isOpen && highlightedIndex >= 0 && listRef.current) {
      const listEl = listRef.current
      const itemEl = listEl.children[highlightedIndex]
      if (itemEl) {
        const listTop = listEl.scrollTop
        const listBottom = listTop + listEl.clientHeight
        const itemTop = itemEl.offsetTop
        const itemBottom = itemTop + itemEl.offsetHeight

        if (itemTop < listTop) {
          listEl.scrollTop = itemTop
        } else if (itemBottom > listBottom) {
          listEl.scrollTop = itemBottom - listEl.clientHeight
        }
      }
    }
  }, [highlightedIndex, isOpen])

  // Handle outside click and Escape key on document
  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        if (isOpen) {
          setIsOpen(false)
          if (onBlur) onBlur()
        }
      }
    }

    function handleDocumentKeyDown(event) {
      if (event.key === 'Escape' && isOpen) {
        setIsOpen(false)
        if (onBlur) onBlur()
        buttonRef.current?.blur()
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleDocumentKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleDocumentKeyDown)
    }
  }, [isOpen, onBlur])

  const handleSelectIndex = (index) => {
    if (index >= 0 && index < options.length) {
      onChange(options[index].value)
      setIsOpen(false)
      buttonRef.current?.focus()
    }
  }

  const handleKeyDown = (e) => {
    if (options.length === 0) return

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!isOpen) {
        setIsOpen(true)
        const idx = options.findIndex((opt) => opt.value === value)
        setHighlightedIndex(idx >= 0 ? idx : 0)
      } else {
        setHighlightedIndex((prev) =>
          prev < options.length - 1 ? prev + 1 : 0
        )
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (!isOpen) {
        setIsOpen(true)
        const idx = options.findIndex((opt) => opt.value === value)
        setHighlightedIndex(idx >= 0 ? idx : options.length - 1)
      } else {
        setHighlightedIndex((prev) =>
          prev > 0 ? prev - 1 : options.length - 1
        )
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (!isOpen) {
        setIsOpen(true)
        const idx = options.findIndex((opt) => opt.value === value)
        setHighlightedIndex(idx >= 0 ? idx : 0)
      } else {
        if (highlightedIndex >= 0 && highlightedIndex < options.length) {
          handleSelectIndex(highlightedIndex)
        } else {
          setIsOpen(false)
        }
      }
    } else if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault()
        setIsOpen(false)
        if (onBlur) onBlur()
        buttonRef.current?.blur()
      }
    } else if (e.key === 'Tab') {
      if (isOpen) {
        setIsOpen(false)
        if (onBlur) onBlur()
      }
    } else if (e.key === 'Home' && isOpen) {
      e.preventDefault()
      setHighlightedIndex(0)
    } else if (e.key === 'End' && isOpen) {
      e.preventDefault()
      setHighlightedIndex(options.length - 1)
    } else if (
      e.key.length === 1 &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      e.key !== ' '
    ) {
      const char = e.key.toLowerCase()
      const matchIdx = options.findIndex((opt) =>
        opt.label.toLowerCase().startsWith(char)
      )
      if (matchIdx >= 0) {
        if (!isOpen) {
          setIsOpen(true)
        }
        setHighlightedIndex(matchIdx)
        e.preventDefault()
      }
    }
  }

  return (
    <div className={`relative ${className}`} ref={dropdownRef}>
      <button
        ref={buttonRef}
        type="button"
        id={id}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-activedescendant={
          isOpen && highlightedIndex >= 0
            ? `${listboxId}-option-${highlightedIndex}`
            : undefined
        }
        onClick={() => setIsOpen(!isOpen)}
        onKeyDown={handleKeyDown}
        className={`w-full h-[52px] bg-[var(--hb-bg-screen)] hover:bg-[var(--hb-bg-screen-lighten)] focus:bg-[var(--hb-bg-screen-lighten)] text-[var(--hb-on-bg-primary)] rounded-[4px] px-[12.8px] pt-[19.2px] pb-[4.8px] flex items-center justify-between transition-colors select-none text-left relative cursor-pointer outline-none ${
          error
            ? 'border border-[var(--hb-red)] focus:border-[var(--hb-red)]'
            : 'border border-[var(--hb-on-bg-highlight)] focus:border-[var(--hb-purple)]'
        }`}
      >
        <span
          className={`absolute left-[12.8px] pointer-events-none transition-all duration-150 select-none leading-none ${
            hasValue
              ? 'top-[6px] text-[12px] font-medium text-[var(--hb-on-bg-tertiary)]'
              : 'top-[16px] text-[16px] text-[var(--hb-on-bg-secondary)]'
          }`}
        >
          {label}
        </span>
        <div className="flex-1 truncate pr-2 pt-[1px]">
          {hasValue ? (
            <span className="text-[16px] text-[var(--hb-on-bg-primary)] font-normal truncate block leading-tight">
              {selectedOption.label}
            </span>
          ) : (
            <span className="invisible text-[16px] leading-tight select-none">
              {label}
            </span>
          )}
        </div>
        <ChevronDown
          className={`w-4 h-4 text-[var(--hb-on-bg-secondary)] flex-shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          ref={listRef}
          id={listboxId}
          role="listbox"
          aria-label={label}
          tabIndex={-1}
          className="absolute top-full left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-[var(--hb-bg-100)] border border-[var(--hb-on-bg-highlight)] rounded-[4px] shadow-2xl z-50 py-1 custom-scrollbar dropdown-scrollbar"
        >
          {options.map((option, index) => {
            const isSelected = option.value === value
            const isHighlighted = index === highlightedIndex

            return (
              <button
                key={option.value}
                id={`${listboxId}-option-${index}`}
                role="option"
                aria-selected={isSelected}
                tabIndex={-1}
                type="button"
                onMouseEnter={() => setHighlightedIndex(index)}
                onClick={() => handleSelectIndex(index)}
                className={`w-full text-left px-3.5 py-2 text-sm transition-colors select-none cursor-pointer ${
                  isSelected
                    ? isHighlighted
                      ? 'bg-[var(--hb-purple)]/30 text-[var(--hb-purple)] font-semibold'
                      : 'bg-[var(--hb-purple)]/20 text-[var(--hb-purple)] font-semibold'
                    : isHighlighted
                      ? 'bg-[var(--hb-bg-screen)] text-[var(--hb-on-bg-primary)]'
                      : 'text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)]'
                }`}
              >
                {option.label}
              </button>
            )
          })}
        </div>
      )}

      {typeof error === 'string' && error.length > 0 && (
        <small className="text-[var(--hb-red)] text-xs mt-1 text-left select-none font-normal block">
          {error}
        </small>
      )}
    </div>
  )
}
