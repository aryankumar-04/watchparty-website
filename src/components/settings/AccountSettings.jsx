import React, { useState, useRef, useEffect } from 'react'
import {
  currentUser,
  profileColors,
  themeOptions,
} from '../../data/mockData'
import {
  Star,
  MoreVertical,
  Check,
  ChevronDown,
  X,
  AlertTriangle,
} from 'lucide-react'

export default function AccountSettings() {
  // Current user state
  const [user, setUser] = useState(currentUser)

  // Profile appearance state
  const [selectedColorName, setSelectedColorName] = useState(currentUser.profileColor || 'Purple')
  const [selectedTheme, setSelectedTheme] = useState(currentUser.theme || 'Default')
  const [forceAutoplayChat, setForceAutoplayChat] = useState(currentUser.forceAutoplayChat || false)
  const [autoplayAnimatedAvatars, setAutoplayAnimatedAvatars] = useState(
    currentUser.autoplayAnimatedAvatars !== undefined ? currentUser.autoplayAnimatedAvatars : true
  )

  // Dropdown & menu open states
  const [isColorDropdownOpen, setIsColorDropdownOpen] = useState(false)
  const [isThemeDropdownOpen, setIsThemeDropdownOpen] = useState(false)
  const [isAvatarMenuOpen, setIsAvatarMenuOpen] = useState(false)

  // Refs for dropdowns, avatar menu, and file input
  const colorDropdownRef = useRef(null)
  const themeDropdownRef = useRef(null)
  const avatarMenuRef = useRef(null)
  const fileInputRef = useRef(null)

  // Modal visibility states
  const [showUsernameModal, setShowUsernameModal] = useState(false)
  const [showEmailModal, setShowEmailModal] = useState(false)
  const [showPasswordModal, setShowPasswordModal] = useState(false)
  const [showDeleteModal, setShowDeleteModal] = useState(false)

  // Modal 1: Update Username state
  const [usernameModalInput, setUsernameModalInput] = useState('')
  const [tagModalInput, setTagModalInput] = useState('')
  const [usernameModalError, setUsernameModalError] = useState('')
  const [usernameModalTouched, setUsernameModalTouched] = useState(false)

  // Modal 2: Update Email state
  const [emailModalInput, setEmailModalInput] = useState('')
  const [emailCurrentPassword, setEmailCurrentPassword] = useState('')
  const [emailModalError, setEmailModalError] = useState('')
  const [emailPasswordError, setEmailPasswordError] = useState('')
  const [emailModalTouched, setEmailModalTouched] = useState(false)
  const [emailPasswordTouched, setEmailPasswordTouched] = useState(false)

  // Modal 3: Update Password state
  const [newPasswordInput, setNewPasswordInput] = useState('')
  const [passwordCurrentPassword, setPasswordCurrentPassword] = useState('')
  const [newPasswordModalError, setNewPasswordModalError] = useState('')
  const [passwordModalError, setPasswordModalError] = useState('')
  const [newPasswordModalTouched, setNewPasswordModalTouched] = useState(false)
  const [passwordModalTouched, setPasswordModalTouched] = useState(false)

  // Modal 4: Delete Account state
  const [deleteCurrentPassword, setDeleteCurrentPassword] = useState('')
  const [deleteModalError, setDeleteModalError] = useState('')
  const [deleteModalTouched, setDeleteModalTouched] = useState(false)

  // Success toast
  const [successToast, setSuccessToast] = useState('')

  const triggerToast = (msg) => {
    setSuccessToast(msg)
    setTimeout(() => setSuccessToast(''), 3000)
  }

  // Active color item
  const activeColorObj =
    profileColors.find((c) => c.value === selectedColorName) || profileColors[0]
  const activeColorHex = activeColorObj ? activeColorObj.hex : '#a888ff'

  // Email validation helper
  const validateEmail = (val) => {
    if (!val || val.trim().length === 0) {
      return 'Email cannot be empty'
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(val.trim())) {
      return 'Invalid email format'
    }
    return ''
  }

  // Close menus/dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (colorDropdownRef.current && !colorDropdownRef.current.contains(e.target)) {
        setIsColorDropdownOpen(false)
      }
      if (themeDropdownRef.current && !themeDropdownRef.current.contains(e.target)) {
        setIsThemeDropdownOpen(false)
      }
      if (avatarMenuRef.current && !avatarMenuRef.current.contains(e.target)) {
        setIsAvatarMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Close modals or menus on Escape
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsColorDropdownOpen(false)
        setIsThemeDropdownOpen(false)
        setIsAvatarMenuOpen(false)
        setShowUsernameModal(false)
        setShowEmailModal(false)
        setShowPasswordModal(false)
        setShowDeleteModal(false)
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  // Avatar handlers
  const handleAvatarChange = (e) => {
    const file = e.target.files?.[0]
    if (file) {
      const url = URL.createObjectURL(file)
      setUser((prev) => ({ ...prev, avatarUrl: url }))
      triggerToast('Avatar updated successfully')
    }
  }

  const handleRemoveAvatar = () => {
    setIsAvatarMenuOpen(false)
    setUser((prev) => ({
      ...prev,
      avatarUrl: '/assets/icons/avatar-mute-shadow.png',
    }))
    triggerToast('Avatar reset to default')
  }

  // Modal open triggers
  const handleOpenUsernameModal = () => {
    const parts = (user.username || 'Mute Shadow#5533').split('#')
    setUsernameModalInput(parts[0] || user.name || 'Mute Shadow')
    setTagModalInput(parts[1] || (user.tag ? user.tag.replace('#', '') : '5533'))
    setUsernameModalError('')
    setUsernameModalTouched(false)
    setShowUsernameModal(true)
  }

  const handleOpenEmailModal = () => {
    setEmailModalInput(user.email || 'theunrealuser3@gmail.com')
    setEmailCurrentPassword('')
    setEmailModalError('')
    setEmailPasswordError('')
    setEmailModalTouched(false)
    setEmailPasswordTouched(false)
    setShowEmailModal(true)
  }

  const handleOpenPasswordModal = () => {
    setNewPasswordInput('')
    setPasswordCurrentPassword('')
    setNewPasswordModalError('')
    setPasswordModalError('')
    setNewPasswordModalTouched(false)
    setPasswordModalTouched(false)
    setShowPasswordModal(true)
  }

  const handleOpenDeleteModal = () => {
    setDeleteCurrentPassword('')
    setDeleteModalError('')
    setDeleteModalTouched(false)
    setShowDeleteModal(true)
  }

  // Modal save handlers
  const handleSaveUsernameModal = (e) => {
    e.preventDefault()
    setUsernameModalTouched(true)
    const trimmed = usernameModalInput.trim()
    if (!trimmed) {
      setUsernameModalError('Username cannot be empty')
      return
    }
    if (trimmed.length < 3) {
      setUsernameModalError('Username must be at least 3 characters')
      return
    }

    const tag = tagModalInput ? `#${tagModalInput}` : (user.tag || '#5533')
    setUser((prev) => ({
      ...prev,
      name: trimmed,
      tag,
      username: `${trimmed}${tag}`,
    }))
    setShowUsernameModal(false)
    triggerToast('Username updated successfully')
  }

  const handleSaveEmailModal = (e) => {
    e.preventDefault()
    setEmailModalTouched(true)
    setEmailPasswordTouched(true)

    const err = validateEmail(emailModalInput)
    if (err) {
      setEmailModalError(err)
      return
    }
    if (!emailCurrentPassword) {
      setEmailPasswordError('Current password is required')
      return
    }

    setUser((prev) => ({
      ...prev,
      email: emailModalInput.trim(),
    }))
    setShowEmailModal(false)
    triggerToast('Email updated successfully')
  }

  const handleSavePasswordModal = (e) => {
    e.preventDefault()
    setNewPasswordModalTouched(true)
    setPasswordModalTouched(true)

    let hasErr = false
    if (!newPasswordInput) {
      setNewPasswordModalError('New password is required')
      hasErr = true
    } else if (newPasswordInput.length < 8) {
      setNewPasswordModalError('Password must be at least 8 characters')
      hasErr = true
    }

    if (!passwordCurrentPassword) {
      setPasswordModalError('Current password is required')
      hasErr = true
    }

    if (hasErr) return

    setShowPasswordModal(false)
    triggerToast('Password updated successfully')
  }

  const handleDeleteAccountModal = (e) => {
    e.preventDefault()
    setDeleteModalTouched(true)

    if (!deleteCurrentPassword) {
      setDeleteModalError('Password is required to confirm deletion')
      return
    }

    setShowDeleteModal(false)
    triggerToast('Account deletion request registered.')
  }

  return (
    <div className="flex flex-col gap-6 select-none w-full">
      {/* Toast Notification */}
      {successToast && (
        <div className="fixed top-6 right-6 z-50 bg-[#25272f] border border-[#a888ff]/40 text-white px-4 py-2.5 rounded-lg shadow-xl text-sm flex items-center gap-2 animate-in fade-in slide-in-from-top-2">
          <Check className="w-4 h-4 text-[#a888ff]" />
          <span>{successToast}</span>
        </div>
      )}

      {/* ======================================================== */}
      {/* CARD 1: ACCOUNT                                          */}
      {/* ======================================================== */}
      <section className="bg-[#25272f] rounded-[12px] p-5 md:p-6 shadow-md transition-all">
        {/* Section Header */}
        <h2 className="text-[14px] font-semibold text-white/[0.66] tracking-wider uppercase mb-5">
          ACCOUNT
        </h2>

        {/* User Profile Overview */}
        <div className="flex items-center justify-between pb-6 border-b border-white/[0.08] min-w-0 gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            {/* Hidden file input */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleAvatarChange}
            />

            {/* Avatar with selected profile color border */}
            <div
              className="w-12 h-12 rounded-full overflow-hidden flex-shrink-0 transition-all duration-200 cursor-pointer"
              style={{
                border: `2px solid ${activeColorHex}`,
                boxShadow: `0 0 10px ${activeColorHex}30`,
              }}
              onClick={() => fileInputRef.current?.click()}
              title="Change Avatar"
            >
              <img
                src={user.avatarUrl || '/assets/icons/avatar-mute-shadow.png'}
                alt={user.name || 'User'}
                className="w-full h-full object-cover"
              />
            </div>

            {/* Username label */}
            <div className="flex flex-col min-w-0">
              <span className="text-white font-medium text-[16px] leading-tight truncate">
                {user.username}
              </span>
            </div>
          </div>

          {/* Three dots button with menu */}
          <div className="relative flex-shrink-0" ref={avatarMenuRef}>
            <button
              type="button"
              onClick={() => setIsAvatarMenuOpen(!isAvatarMenuOpen)}
              className="p-1.5 text-white/40 hover:text-white hover:bg-white/5 rounded-lg transition-colors cursor-pointer"
              aria-label="Account options"
              title="Account options"
            >
              <MoreVertical className="w-5 h-5" />
            </button>

            {isAvatarMenuOpen && (
              <div className="absolute right-0 top-full mt-1 w-44 bg-[#1e2026] border border-white/10 rounded-md shadow-2xl py-1 z-20 overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    setIsAvatarMenuOpen(false)
                    fileInputRef.current?.click()
                  }}
                  className="w-full px-3.5 py-2 text-left text-sm text-white/90 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  Change Avatar
                </button>
                <button
                  type="button"
                  onClick={handleRemoveAvatar}
                  className="w-full px-3.5 py-2 text-left text-sm text-[#e66868] hover:bg-white/10 transition-colors cursor-pointer"
                >
                  Remove Avatar
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Username Row */}
        <div className="py-4 border-b border-white/[0.08] flex items-center justify-between gap-3 min-w-0">
          <div className="flex flex-col min-w-0 mr-2">
            <span className="text-[14px] font-semibold text-white/[0.66] mb-1">Username</span>
            <span className="text-[16px] font-[500] text-white truncate">{user.username}</span>
          </div>
          <button
            type="button"
            onClick={handleOpenUsernameModal}
            className="w-[90px] h-[34px] rounded bg-[#a888ff] hover:bg-[#bba2ff] text-black font-semibold text-base flex items-center justify-center cursor-pointer transition-colors shadow-sm flex-shrink-0"
          >
            Change
          </button>
        </div>

        {/* Email Row */}
        <div className="pt-4 flex items-center justify-between gap-3 min-w-0">
          <div className="flex flex-col min-w-0 mr-2">
            <span className="text-[14px] font-semibold text-white/[0.66] mb-1">Email</span>
            <span className="text-[16px] font-[500] text-white truncate">{user.email}</span>
          </div>
          <button
            type="button"
            onClick={handleOpenEmailModal}
            className="w-[90px] h-[34px] rounded bg-[#a888ff] hover:bg-[#bba2ff] text-black font-semibold text-base flex items-center justify-center cursor-pointer transition-colors shadow-sm flex-shrink-0"
          >
            Change
          </button>
        </div>
      </section>

      {/* ======================================================== */}
      {/* CARD 2: APPEARANCE                                       */}
      {/* ======================================================== */}
      <section className="bg-[#25272f] rounded-[12px] p-5 md:p-6 shadow-md transition-all">
        <h2 className="text-[14px] font-semibold text-white/[0.66] tracking-wider uppercase mb-5">
          APPEARANCE
        </h2>

        {/* Profile Color Section + Live Chat Preview */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 mb-6 flex-wrap">
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2 mb-2.5">
              <Star className="w-[22px] h-[22px] text-[#efc55a] fill-[#efc55a] flex-shrink-0" />
              <span className="text-base font-semibold text-white">Profile Color</span>
            </div>

            {/* Dropdown trigger: w-[180px] h-[50px] rounded bg-white/[0.08] border border-white/[0.16] px-3 flex items-center justify-between */}
            <div className="relative max-w-full" ref={colorDropdownRef}>
              <button
                type="button"
                onClick={() => setIsColorDropdownOpen(!isColorDropdownOpen)}
                className="w-[180px] max-w-full h-[50px] rounded bg-white/[0.08] border border-white/[0.16] hover:border-white/30 px-3 flex items-center justify-between cursor-pointer transition-colors text-left"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-3.5 h-3.5 rounded-full flex-shrink-0"
                    style={{ backgroundColor: activeColorHex }}
                  />
                  <span className="text-sm text-white font-medium">{selectedColorName}</span>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-white/50 transition-transform ${
                    isColorDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isColorDropdownOpen && (
                <div className="absolute top-full left-0 w-[180px] mt-1 bg-[#1e2026] border border-white/10 rounded-md shadow-2xl z-20 py-1 overflow-hidden">
                  {profileColors.map((col) => (
                    <button
                      key={col.value}
                      type="button"
                      onClick={() => {
                        setSelectedColorName(col.value)
                        setIsColorDropdownOpen(false)
                      }}
                      className={`w-full px-3 py-2 text-left text-sm flex items-center justify-between hover:bg-white/5 transition-colors cursor-pointer ${
                        selectedColorName === col.value ? 'bg-white/[0.08]' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-3.5 h-3.5 rounded-full flex-shrink-0"
                          style={{ backgroundColor: col.hex }}
                        />
                        <span className="text-white font-medium">{col.label}</span>
                      </div>
                      {selectedColorName === col.value && (
                        <Check className="w-4 h-4 text-[#a888ff]" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Live Chat message preview card: w-[280px] p-4 bg-[#17181c] rounded-xl flex items-start gap-3 */}
          <div className="w-full sm:w-[280px] max-w-full p-4 bg-[#17181c] rounded-xl flex items-start gap-3 shadow-inner min-w-0">
            <div
              className="w-10 h-10 rounded-full overflow-hidden flex-shrink-0 transition-all duration-200"
              style={{
                border: `2px solid ${activeColorHex}`,
                boxShadow: `0 0 8px ${activeColorHex}30`,
              }}
            >
              <img
                src={user.avatarUrl || '/assets/icons/avatar-mute-shadow.png'}
                alt={user.name || 'User'}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex flex-col min-w-0 flex-1">
              <span
                className="text-sm font-semibold transition-colors truncate"
                style={{ color: activeColorHex }}
              >
                {user.name || 'Mute Shadow'}
              </span>
              <span className="text-xs text-white/80 mt-0.5 break-words">Check out my new color!</span>
            </div>
          </div>
        </div>

        {/* Theme (Beta) */}
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-2.5">
            <Star className="w-[22px] h-[22px] text-[#efc55a] fill-[#efc55a] flex-shrink-0" />
            <span className="text-base font-semibold text-white">Theme (Beta)</span>
          </div>

          <div className="relative max-w-full" ref={themeDropdownRef}>
            <button
              type="button"
              onClick={() => setIsThemeDropdownOpen(!isThemeDropdownOpen)}
              className="w-[180px] max-w-full h-[50px] rounded bg-white/[0.08] border border-white/[0.16] hover:border-white/30 px-3 flex items-center justify-between cursor-pointer transition-colors text-left"
            >
              <span className="text-sm text-white font-medium">{selectedTheme}</span>
              <ChevronDown
                className={`w-4 h-4 text-white/50 transition-transform ${
                  isThemeDropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isThemeDropdownOpen && (
              <div className="absolute top-full left-0 w-[180px] mt-1 bg-[#1e2026] border border-white/10 rounded-md shadow-2xl z-20 py-1 overflow-hidden">
                {themeOptions.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setSelectedTheme(opt.value)
                      setIsThemeDropdownOpen(false)
                    }}
                    className={`w-full px-3 py-2 text-left text-sm flex items-center justify-between hover:bg-white/5 transition-colors cursor-pointer ${
                      selectedTheme === opt.value ? 'bg-white/[0.08]' : ''
                    }`}
                  >
                    <span className="text-white font-medium">{opt.label}</span>
                    {selectedTheme === opt.value && (
                      <Check className="w-4 h-4 text-[#a888ff]" />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Chat toggles (custom check switches) */}
        <div
          className="flex items-start gap-3 py-3 cursor-pointer group min-w-0"
          onClick={() => setForceAutoplayChat(!forceAutoplayChat)}
          role="checkbox"
          aria-checked={forceAutoplayChat}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault()
              setForceAutoplayChat(!forceAutoplayChat)
            }
          }}
        >
          <div
            className={`w-7 h-7 rounded-[4px] mt-0.5 flex-shrink-0 flex items-center justify-center transition-colors ${
              forceAutoplayChat
                ? 'bg-[#a888ff] border-[1.6px] border-[#a888ff] text-black'
                : 'bg-white/[0.08] border-[1.6px] border-[#ced4da]/40 group-hover:border-white/70'
            }`}
          >
            {forceAutoplayChat && <Check className="w-4 h-4 stroke-[3]" />}
          </div>
          <div className="flex flex-col min-w-0 flex-1">
            <span className="text-sm font-medium text-white leading-snug break-words">
              Force Autoplay GIFs and Videos in chat
            </span>
            <span className="text-xs text-white/60 leading-snug mt-0.5 break-words">
              We may disable autoplay depending on your device performance if this is turned off.
            </span>
          </div>
        </div>

        <div
          className="flex items-start gap-3 py-3 cursor-pointer group min-w-0"
          onClick={() => setAutoplayAnimatedAvatars(!autoplayAnimatedAvatars)}
          role="checkbox"
          aria-checked={autoplayAnimatedAvatars}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault()
              setAutoplayAnimatedAvatars(!autoplayAnimatedAvatars)
            }
          }}
        >
          <div
            className={`w-7 h-7 rounded-[4px] mt-0.5 flex-shrink-0 flex items-center justify-center transition-colors ${
              autoplayAnimatedAvatars
                ? 'bg-[#a888ff] border-[1.6px] border-[#a888ff] text-black'
                : 'bg-white/[0.08] border-[1.6px] border-[#ced4da]/40 group-hover:border-white/70'
            }`}
          >
            {autoplayAnimatedAvatars && <Check className="w-4 h-4 stroke-[3]" />}
          </div>
          <div className="flex flex-col min-w-0 flex-1">
            <span className="text-sm font-medium text-white leading-snug break-words">
              Autoplay animated profile pictures
            </span>
            <span className="text-xs text-white/60 leading-snug mt-0.5 break-words">
              Automatically play animated room and user profile pictures.
            </span>
          </div>
        </div>
      </section>

      {/* ======================================================== */}
      {/* CARD 3: SECURITY                                         */}
      {/* ======================================================== */}
      <section className="bg-[#25272f] rounded-[12px] p-5 md:p-6 shadow-md transition-all">
        <h2 className="text-[14px] font-semibold text-white/[0.66] tracking-wider uppercase mb-5">
          SECURITY
        </h2>

        <div className="flex items-center justify-between gap-3 min-w-0">
          <div className="flex flex-col min-w-0 mr-2">
            <span className="text-[14px] font-semibold text-white/[0.66] mb-1">Password</span>
            <span className="text-[16px] text-white tracking-widest truncate">
              {user.passwordMasked || '*************'}
            </span>
          </div>
          <button
            type="button"
            onClick={handleOpenPasswordModal}
            className="text-[#a888ff] hover:text-[#bba2ff] font-semibold text-base cursor-pointer transition-colors flex-shrink-0"
          >
            Change
          </button>
        </div>
      </section>

      {/* ======================================================== */}
      {/* CARD 4: DANGER ZONE                                      */}
      {/* ======================================================== */}
      <section className="bg-[#25272f] rounded-[12px] p-5 md:p-6 shadow-md transition-all">
        <h2 className="text-[14px] font-semibold uppercase text-white/[0.66] tracking-wider mb-5">
          DANGER
        </h2>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
          <span className="text-[16px] text-white min-w-0 break-words flex-1">
            Caution! Deleting your account is irreversible!
          </span>
          <button
            type="button"
            onClick={handleOpenDeleteModal}
            className="h-9 px-3 rounded text-[#e66868] hover:text-[#ea7e7e] font-semibold text-base cursor-pointer transition-colors flex items-center justify-center text-left sm:text-right flex-shrink-0"
          >
            Delete Account
          </button>
        </div>
      </section>

      {/* ======================================================== */}
      {/* MODAL 1: UPDATE USERNAME                                 */}
      {/* ======================================================== */}
      {showUsernameModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowUsernameModal(false)
          }}
        >
          <div className="bg-[#25272f] rounded-lg p-6 max-w-[360px] w-full shadow-2xl relative animate-in fade-in zoom-in-95">
            <button
              type="button"
              onClick={() => setShowUsernameModal(false)}
              className="absolute top-4 right-4 text-white/60 hover:text-white p-1 rounded transition-colors cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>

            <form onSubmit={handleSaveUsernameModal}>
              <h3 className="text-lg font-bold text-white mb-4">Update Username</h3>

              <div className="flex flex-col">
                <label className="text-[14px] font-semibold text-white/[0.66] mb-1.5 block">
                  Username
                </label>
                {/* Compound input for Username (Mute Shadow) and Tag (#5533) */}
                <div
                  className={`flex items-center w-full h-[46px] rounded bg-white/[0.08] border ${
                    usernameModalError
                      ? 'border-[#e66868]'
                      : 'border-white/[0.16] focus-within:border-[#a888ff]'
                  } overflow-hidden transition-colors`}
                >
                  <input
                    type="text"
                    value={usernameModalInput}
                    onChange={(e) => {
                      setUsernameModalInput(e.target.value)
                      if (e.target.value.trim().length >= 3) {
                        setUsernameModalError('')
                      }
                    }}
                    onBlur={() => {
                      setUsernameModalTouched(true)
                      if (!usernameModalInput.trim()) {
                        setUsernameModalError('Username cannot be empty')
                      } else if (usernameModalInput.trim().length < 3) {
                        setUsernameModalError('Username must be at least 3 characters')
                      }
                    }}
                    placeholder="Username"
                    className="flex-1 h-full px-3 bg-transparent text-white text-[15px] outline-none"
                    autoFocus
                  />
                  <div className="h-full flex items-center bg-white/[0.04] border-l border-white/[0.12] px-2.5 text-white/60 text-[14px] font-mono">
                    <span className="text-white/40">#</span>
                    <input
                      type="text"
                      maxLength={4}
                      value={tagModalInput}
                      onChange={(e) => {
                        const val = e.target.value.replace(/\D/g, '').slice(0, 4)
                        setTagModalInput(val)
                      }}
                      placeholder="5533"
                      className="w-11 bg-transparent text-white/90 text-[14px] font-mono outline-none ml-0.5"
                    />
                  </div>
                </div>

                {usernameModalError && (
                  <span className="text-[#e66868] text-xs mt-1.5 font-normal">
                    {usernameModalError}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => setShowUsernameModal(false)}
                  className="px-4 py-2 rounded text-sm font-medium text-white/70 hover:text-white transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-[90px] h-[34px] rounded bg-[#a888ff] hover:bg-[#bba2ff] text-black font-semibold text-base transition-colors cursor-pointer flex items-center justify-center shadow-sm"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 2: UPDATE EMAIL                                    */}
      {/* ======================================================== */}
      {showEmailModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowEmailModal(false)
          }}
        >
          <div className="bg-[#25272f] rounded-lg p-6 max-w-[360px] w-full shadow-2xl relative animate-in fade-in zoom-in-95">
            <button
              type="button"
              onClick={() => setShowEmailModal(false)}
              className="absolute top-4 right-4 text-white/60 hover:text-white p-1 rounded transition-colors cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>

            <form onSubmit={handleSaveEmailModal}>
              <h3 className="text-lg font-bold text-white mb-4">Update Email</h3>

              <div className="flex flex-col gap-4">
                {/* New Email */}
                <div>
                  <label className="text-[14px] font-semibold text-white/[0.66] mb-1.5 block">
                    New Email
                  </label>
                  <input
                    type="email"
                    value={emailModalInput}
                    onChange={(e) => {
                      setEmailModalInput(e.target.value)
                      if (!validateEmail(e.target.value)) {
                        setEmailModalError('')
                      }
                    }}
                    onBlur={() => {
                      setEmailModalTouched(true)
                      setEmailModalError(validateEmail(emailModalInput))
                    }}
                    placeholder="Enter new email"
                    className={`w-full h-[46px] px-3 rounded bg-white/[0.08] border ${
                      emailModalError
                        ? 'border-[#e66868]'
                        : 'border-white/[0.16] focus:border-[#a888ff]'
                    } text-white text-[15px] outline-none transition-colors`}
                    autoFocus
                  />
                  {emailModalError && (
                    <span className="text-[#e66868] text-xs mt-1.5 font-normal block">
                      {emailModalError}
                    </span>
                  )}
                </div>

                {/* Current Password */}
                <div>
                  <label className="text-[14px] font-semibold text-white/[0.66] mb-1.5 block">
                    Current Password
                  </label>
                  <input
                    type="password"
                    value={emailCurrentPassword}
                    onChange={(e) => {
                      setEmailCurrentPassword(e.target.value)
                      if (e.target.value) setEmailPasswordError('')
                    }}
                    onBlur={() => {
                      setEmailPasswordTouched(true)
                      if (!emailCurrentPassword) {
                        setEmailPasswordError('Current password is required')
                      }
                    }}
                    placeholder="Enter current password"
                    className={`w-full h-[46px] px-3 rounded bg-white/[0.08] border ${
                      emailPasswordError
                        ? 'border-[#e66868]'
                        : 'border-white/[0.16] focus:border-[#a888ff]'
                    } text-white text-[15px] outline-none transition-colors`}
                  />
                  {emailPasswordError && (
                    <span className="text-[#e66868] text-xs mt-1.5 font-normal block">
                      {emailPasswordError}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => setShowEmailModal(false)}
                  className="px-4 py-2 rounded text-sm font-medium text-white/70 hover:text-white transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-[90px] h-[34px] rounded bg-[#a888ff] hover:bg-[#bba2ff] text-black font-semibold text-base transition-colors cursor-pointer flex items-center justify-center shadow-sm"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 3: UPDATE PASSWORD                                 */}
      {/* ======================================================== */}
      {showPasswordModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowPasswordModal(false)
          }}
        >
          <div className="bg-[#25272f] rounded-lg p-6 max-w-[360px] w-full shadow-2xl relative animate-in fade-in zoom-in-95">
            <button
              type="button"
              onClick={() => setShowPasswordModal(false)}
              className="absolute top-4 right-4 text-white/60 hover:text-white p-1 rounded transition-colors cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>

            <form onSubmit={handleSavePasswordModal}>
              <h3 className="text-lg font-bold text-white mb-4">Update Password</h3>

              <div className="flex flex-col gap-4">
                {/* New Password */}
                <div>
                  <label className="text-[14px] font-semibold text-white/[0.66] mb-1.5 block">
                    New Password
                  </label>
                  <input
                    type="password"
                    value={newPasswordInput}
                    onChange={(e) => {
                      setNewPasswordInput(e.target.value)
                      if (e.target.value.length >= 8) {
                        setNewPasswordModalError('')
                      }
                    }}
                    onBlur={() => {
                      setNewPasswordModalTouched(true)
                      if (!newPasswordInput) {
                        setNewPasswordModalError('New password is required')
                      } else if (newPasswordInput.length < 8) {
                        setNewPasswordModalError('Password must be at least 8 characters')
                      }
                    }}
                    placeholder="At least 8 characters"
                    className={`w-full h-[46px] px-3 rounded bg-white/[0.08] border ${
                      newPasswordModalError
                        ? 'border-[#e66868]'
                        : 'border-white/[0.16] focus:border-[#a888ff]'
                    } text-white text-[15px] outline-none transition-colors`}
                    autoFocus
                  />
                  {newPasswordModalError && (
                    <span className="text-[#e66868] text-xs mt-1.5 font-normal block">
                      {newPasswordModalError}
                    </span>
                  )}
                </div>

                {/* Current Password */}
                <div>
                  <label className="text-[14px] font-semibold text-white/[0.66] mb-1.5 block">
                    Current Password
                  </label>
                  <input
                    type="password"
                    value={passwordCurrentPassword}
                    onChange={(e) => {
                      setPasswordCurrentPassword(e.target.value)
                      if (e.target.value) setPasswordModalError('')
                    }}
                    onBlur={() => {
                      setPasswordModalTouched(true)
                      if (!passwordCurrentPassword) {
                        setPasswordModalError('Current password is required')
                      }
                    }}
                    placeholder="Enter current password"
                    className={`w-full h-[46px] px-3 rounded bg-white/[0.08] border ${
                      passwordModalError
                        ? 'border-[#e66868]'
                        : 'border-white/[0.16] focus:border-[#a888ff]'
                    } text-white text-[15px] outline-none transition-colors`}
                  />
                  {passwordModalError && (
                    <span className="text-[#e66868] text-xs mt-1.5 font-normal block">
                      {passwordModalError}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(false)}
                  className="px-4 py-2 rounded text-sm font-medium text-white/70 hover:text-white transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-[90px] h-[34px] rounded bg-[#a888ff] hover:bg-[#bba2ff] text-black font-semibold text-base transition-colors cursor-pointer flex items-center justify-center shadow-sm"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 4: DELETE ACCOUNT                                  */}
      {/* ======================================================== */}
      {showDeleteModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowDeleteModal(false)
          }}
        >
          <div className="bg-[#25272f] rounded-lg p-6 max-w-[360px] w-full shadow-2xl relative animate-in fade-in zoom-in-95">
            <button
              type="button"
              onClick={() => setShowDeleteModal(false)}
              className="absolute top-4 right-4 text-white/60 hover:text-white p-1 rounded transition-colors cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>

            <form onSubmit={handleDeleteAccountModal}>
              <h3 className="text-lg font-bold text-white mb-3">Delete Account</h3>

              {/* Red caution callout */}
              <div className="bg-[#e66868]/10 border border-[#e66868]/40 rounded-lg p-3 mb-3 flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-[#e66868] flex-shrink-0 mt-0.5" />
                <span className="text-xs font-semibold text-[#e66868] leading-snug">
                  Caution! Deleting your account is irreversible!
                </span>
              </div>

              <p className="text-xs text-white/70 mb-4 leading-relaxed">
                All of your data, saved rooms, and subscriptions will be permanently erased.
                Please enter your password to confirm.
              </p>

              <div>
                <label className="text-[14px] font-semibold text-white/[0.66] mb-1.5 block">
                  Current Password
                </label>
                <input
                  type="password"
                  value={deleteCurrentPassword}
                  onChange={(e) => {
                    setDeleteCurrentPassword(e.target.value)
                    if (e.target.value) setDeleteModalError('')
                  }}
                  onBlur={() => {
                    setDeleteModalTouched(true)
                    if (!deleteCurrentPassword) {
                      setDeleteModalError('Password is required to confirm deletion')
                    }
                  }}
                  placeholder="Enter your password"
                  className={`w-full h-[46px] px-3 rounded bg-white/[0.08] border ${
                    deleteModalError
                      ? 'border-[#e66868]'
                      : 'border-white/[0.16] focus:border-[#e66868]'
                  } text-white text-[15px] outline-none transition-colors`}
                  autoFocus
                />
                {deleteModalError && (
                  <span className="text-[#e66868] text-xs mt-1.5 font-normal block">
                    {deleteModalError}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => setShowDeleteModal(false)}
                  className="px-4 py-2 rounded text-sm font-medium text-white/70 hover:text-white transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 rounded bg-[#e66868] hover:bg-[#ea7e7e] text-white font-semibold text-sm transition-colors cursor-pointer flex items-center justify-center shadow-sm"
                >
                  Delete Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
