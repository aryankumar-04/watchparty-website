import React, { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { profileColors, themeOptions } from '../../data/mockData'
import { useSettings } from '../../context/SettingsContext'
import { auth, googleProvider } from '../../services/firebase'
import { reauthenticateWithPopup } from 'firebase/auth'
import getCroppedImg from '../../utils/cropImage'
import Cropper from 'react-easy-crop'
import Avatar from '../common/Avatar'
import { validateAvatarFile } from '../../services/avatar'
import {
  Star,
  MoreVertical,
  Check,
  ChevronDown,
  X,
  AlertTriangle,
  Pencil,
  RotateCw,
} from 'lucide-react'
import { isNetworkError, getNetworkMessage } from '../../services/networkUtils'

export default function AccountSettings() {
  const navigate = useNavigate()
  const {
    displayName,
    username,
    email,
    avatarSrc,
    profileColor,
    theme,
    forceAutoplayMedia,
    autoplayAnimatedAvatars,
    hasPassword,
    updateAccount,
    changeUsername,
    changeDisplayName,
    changePassword,
    verifyPassword,
    createPassword,
    deleteAccount,
    uploadCustomAvatar,
    removeAvatar,
  } = useSettings()

  // Dropdown & menu open states
  const [isColorDropdownOpen, setIsColorDropdownOpen] = useState(false)
  const [isThemeDropdownOpen, setIsThemeDropdownOpen] = useState(false)
  const [isAvatarMenuOpen, setIsAvatarMenuOpen] = useState(false)

  // Refs for dropdowns, avatar menu, and file input
  const colorDropdownRef = useRef(null)
  const themeDropdownRef = useRef(null)
  const avatarMenuRef = useRef(null)
  const fileInputRef = useRef(null)

  // Modals visibility states
  const [showNameModal, setShowNameModal] = useState(false)
  const [showUsernameModal, setShowUsernameModal] = useState(false)
  const [showPasswordModal, setShowPasswordModal] = useState(false)
  const [showCreatePasswordModal, setShowCreatePasswordModal] = useState(false)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [showCropperModal, setShowCropperModal] = useState(false)

  // Modal 0: Update Display Name state
  const [nameModalInput, setNameModalInput] = useState('')
  const [nameModalError, setNameModalError] = useState('')
  const [isSavingName, setIsSavingName] = useState(false)

  // Modal 1: Update Username state
  const [usernameModalInput, setUsernameModalInput] = useState('')
  const [tagModalInput, setTagModalInput] = useState('')
  const [usernameModalError, setUsernameModalError] = useState('')
  const [isSavingUsername, setIsSavingUsername] = useState(false)

  // Modal 2: Create Password state (Google-only user)
  const [createPasswordStep, setCreatePasswordStep] = useState(1) // 1 = Verify Google, 2 = Set Password
  const [isVerifyingGoogle, setIsVerifyingGoogle] = useState(false)
  const [createPasswordGoogleError, setCreatePasswordGoogleError] = useState('')
  const [createPasswordInput, setCreatePasswordInput] = useState('')
  const [createConfirmInput, setCreateConfirmInput] = useState('')
  const [createPasswordError, setCreatePasswordError] = useState('')
  const [createConfirmError, setCreateConfirmError] = useState('')
  const [isSavingCreatePassword, setIsSavingCreatePassword] = useState(false)

  // Modal 3: Update Password state
  const [passwordCurrentPassword, setPasswordCurrentPassword] = useState('')
  const [newPasswordInput, setNewPasswordInput] = useState('')
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('')
  const [passwordCurrentError, setPasswordCurrentError] = useState('')
  const [newPasswordError, setNewPasswordError] = useState('')
  const [confirmPasswordError, setConfirmPasswordError] = useState('')
  const [isSavingPassword, setIsSavingPassword] = useState(false)
  const [isCurrentPasswordVerified, setIsCurrentPasswordVerified] = useState(false)
  const [isCheckingCurrentPassword, setIsCheckingCurrentPassword] = useState(false)

  const currentPasswordDebounceRef = useRef(null)
  const currentPasswordSeqRef = useRef(0)
  const newPasswordInputRef = useRef(null)

  // Modal 4: Delete Account state
  const [deleteCurrentPassword, setDeleteCurrentPassword] = useState('')
  const [deleteModalError, setDeleteModalError] = useState('')
  const [isDeletingAccount, setIsDeletingAccount] = useState(false)

  // Avatar Cropper state
  const [cropperImage, setCropperImage] = useState(null)
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [rotation, setRotation] = useState(0)
  const [croppedAreaPixels, setCroppedAreaPixels] = useState(null)
  const [isCropping, setIsCropping] = useState(false)
  const [cropperModalError, setCropperModalError] = useState('')
  const [avatarOverviewError, setAvatarOverviewError] = useState('')
  const [isCurrentPasswordNetworkError, setIsCurrentPasswordNetworkError] = useState(false)
  const [profileColorError, setProfileColorError] = useState('')
  const [themeError, setThemeError] = useState('')
  const [autoplayMediaError, setAutoplayMediaError] = useState('')
  const [autoplayAvatarsError, setAutoplayAvatarsError] = useState('')

  // Toast
  const [successToast, setSuccessToast] = useState('')

  const triggerToast = (msg) => {
    setSuccessToast(msg)
    setTimeout(() => setSuccessToast(''), 3000)
  }

  // Active color item
  const activeColorObj =
    profileColors.find((c) => c.value === profileColor) || profileColors[0]
  const activeColorHex = activeColorObj ? activeColorObj.hex : '#a888ff'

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
        setShowNameModal(false)
        setShowUsernameModal(false)
        handleClosePasswordModal()
        handleCloseCreatePasswordModal()
        setShowDeleteModal(false)
        handleCloseCropperModal()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      if (currentPasswordDebounceRef.current) {
        clearTimeout(currentPasswordDebounceRef.current)
      }
    }
  }, [])

  // Immediately stop spinners and disabled states when browser goes offline
  useEffect(() => {
    const handleOffline = () => {
      setIsSavingName(false)
      setIsSavingUsername(false)
      setIsSavingPassword(false)
      setIsSavingCreatePassword(false)
      setIsDeletingAccount(false)
      setIsCropping(false)
      setIsVerifyingGoogle(false)
      setIsCheckingCurrentPassword(false)
    }
    window.addEventListener('offline', handleOffline)
    return () => window.removeEventListener('offline', handleOffline)
  }, [])

  // Avatar handlers
  function handleCloseCropperModal() {
    setShowCropperModal(false)
    setCropperImage(null)
    setCrop({ x: 0, y: 0 })
    setZoom(1)
    setRotation(0)
    setCroppedAreaPixels(null)
    setCropperModalError('')
  }

  const handleAvatarFileSelected = (e) => {
    const file = e.target.files?.[0]
    if (file) {
      try {
        validateAvatarFile(file)
        setAvatarOverviewError('')
      } catch (error) {
        setAvatarOverviewError(error.message || 'Choose a valid avatar image and try again.')
        e.target.value = ''
        return
      }

      const reader = new FileReader()
      reader.addEventListener('load', () => {
        setCropperImage(reader.result)
        setCrop({ x: 0, y: 0 })
        setZoom(1)
        setRotation(0)
        setCroppedAreaPixels(null)
        setCropperModalError('')
        setShowCropperModal(true)
      })
      reader.readAsDataURL(file)
    }
    e.target.value = ''
  }

  const handleSaveCroppedAvatar = async () => {
    if (!cropperImage || !croppedAreaPixels) return
    setCropperModalError('')
    try {
      setIsCropping(true)
      const blob = await getCroppedImg(cropperImage, croppedAreaPixels, rotation)
      await uploadCustomAvatar(blob)
      handleCloseCropperModal()
      triggerToast('Avatar updated successfully')
    } catch (err) {
      setCropperModalError(
        isNetworkError(err) ? getNetworkMessage(err) : (err?.message || 'Failed to update avatar')
      )
    } finally {
      setIsCropping(false)
    }
  }

  const handleRemoveAvatar = async () => {
    setIsAvatarMenuOpen(false)
    setAvatarOverviewError('')
    try {
      await removeAvatar()
      triggerToast('Avatar reset to default')
    } catch (err) {
      setAvatarOverviewError(
        isNetworkError(err) ? getNetworkMessage(err) : (err?.message || 'Failed to remove avatar')
      )
    }
  }

  // Name Modal triggers & handler
  const handleOpenNameModal = () => {
    setNameModalInput(displayName || '')
    setNameModalError('')
    setShowNameModal(true)
  }

  const handleSaveNameModal = async (e) => {
    e.preventDefault()
    const trimmed = nameModalInput.trim()
    if (!trimmed) {
      setNameModalError('Display name cannot be empty')
      return
    }
    if (trimmed.length > 32) {
      setNameModalError('Display name cannot exceed 32 characters')
      return
    }

    try {
      setIsSavingName(true)
      await changeDisplayName(trimmed)
      setShowNameModal(false)
      triggerToast('Display name updated successfully')
    } catch (err) {
      setNameModalError(getNetworkMessage(err) || err.message || 'Failed to update name')
    } finally {
      setIsSavingName(false)
    }
  }

  // Username Modal triggers & handler
  const handleOpenUsernameModal = () => {
    const parts = (username || '').split('#')
    setUsernameModalInput(parts[0] || displayName || 'User')
    setTagModalInput(parts[1] || '0000')
    setUsernameModalError('')
    setShowUsernameModal(true)
  }

  const handleSaveUsernameModal = async (e) => {
    e.preventDefault()
    const trimmedName = usernameModalInput.trim()
    if (!trimmedName) {
      setUsernameModalError('Username cannot be empty')
      return
    }
    if (trimmedName.length < 2) {
      setUsernameModalError('Username must be at least 2 characters')
      return
    }
    if (trimmedName.length > 32) {
      setUsernameModalError('Username cannot exceed 32 characters')
      return
    }

    const tag = tagModalInput.trim() ? `#${tagModalInput.trim()}` : ''
    const candidate = `${trimmedName}${tag}`

    try {
      setIsSavingUsername(true)
      setUsernameModalError('')
      await changeUsername(candidate)
      setShowUsernameModal(false)
      triggerToast('Username updated successfully')
    } catch (err) {
      setUsernameModalError(getNetworkMessage(err) || err.message || 'Failed to update username')
    } finally {
      setIsSavingUsername(false)
    }
  }

  // Create Password Modal triggers & handlers (Google-only user)
  const handleOpenCreatePasswordModal = () => {
    setCreatePasswordStep(1)
    setCreatePasswordGoogleError('')
    setCreatePasswordInput('')
    setCreateConfirmInput('')
    setCreatePasswordError('')
    setCreateConfirmError('')
    setShowCreatePasswordModal(true)
  }

  const handleCloseCreatePasswordModal = () => {
    setShowCreatePasswordModal(false)
    setCreatePasswordStep(1)
    setCreatePasswordGoogleError('')
    setCreatePasswordInput('')
    setCreateConfirmInput('')
    setCreatePasswordError('')
    setCreateConfirmError('')
  }

  const handleVerifyGoogleForCreatePassword = async () => {
    try {
      setIsVerifyingGoogle(true)
      setCreatePasswordGoogleError('')
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setCreatePasswordGoogleError(getNetworkMessage('offline'))
        return
      }
      await reauthenticateWithPopup(auth.currentUser, googleProvider)
      setCreatePasswordStep(2)
    } catch (err) {
      if (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') {
        return
      }
      if (isNetworkError(err)) {
        setCreatePasswordGoogleError(getNetworkMessage(err))
        return
      }
      if (err.code === 'auth/user-mismatch') {
        setCreatePasswordGoogleError('Please sign in with the same Google account.')
        return
      }
      setCreatePasswordGoogleError(err.message || 'Verification failed. Please try again.')
    } finally {
      setIsVerifyingGoogle(false)
    }
  }

  const handleSaveCreatePassword = async (e) => {
    e.preventDefault()
    setCreatePasswordError('')
    setCreateConfirmError('')

    let hasErr = false
    if (!createPasswordInput) {
      setCreatePasswordError('Password is required')
      hasErr = true
    } else if (createPasswordInput.length < 8) {
      setCreatePasswordError('Password must be at least 8 characters')
      hasErr = true
    }

    if (!createConfirmInput) {
      setCreateConfirmError('Please confirm your password')
      hasErr = true
    } else if (createPasswordInput !== createConfirmInput) {
      setCreateConfirmError('Passwords do not match')
      hasErr = true
    }

    if (hasErr) return

    try {
      setIsSavingCreatePassword(true)
      await createPassword(createPasswordInput)
      handleCloseCreatePasswordModal()
      triggerToast('Password created successfully')
    } catch (err) {
      if (isNetworkError(err)) {
        setCreatePasswordError(getNetworkMessage(err))
      } else if (err.code === 'requires-recent-login') {
        setCreatePasswordStep(1)
        setCreatePasswordGoogleError('Session expired. Please confirm with Google again.')
      } else {
        setCreatePasswordError(err.message || 'Failed to create password')
      }
    } finally {
      setIsSavingCreatePassword(false)
    }
  }

  // Update Password Modal triggers & handler (For users with an existing password)
  const handleClosePasswordModal = () => {
    if (currentPasswordDebounceRef.current) {
      clearTimeout(currentPasswordDebounceRef.current)
      currentPasswordDebounceRef.current = null
    }
    currentPasswordSeqRef.current += 1
    setShowPasswordModal(false)
    setPasswordCurrentPassword('')
    setNewPasswordInput('')
    setConfirmPasswordInput('')
    setPasswordCurrentError('')
    setNewPasswordError('')
    setConfirmPasswordError('')
    setIsCurrentPasswordVerified(false)
    setIsCurrentPasswordNetworkError(false)
    setIsCheckingCurrentPassword(false)
  }

  const handleOpenPasswordModal = () => {
    if (currentPasswordDebounceRef.current) {
      clearTimeout(currentPasswordDebounceRef.current)
      currentPasswordDebounceRef.current = null
    }
    currentPasswordSeqRef.current += 1
    setPasswordCurrentPassword('')
    setNewPasswordInput('')
    setConfirmPasswordInput('')
    setPasswordCurrentError('')
    setNewPasswordError('')
    setConfirmPasswordError('')
    setIsCurrentPasswordVerified(false)
    setIsCurrentPasswordNetworkError(false)
    setIsCheckingCurrentPassword(false)
    setShowPasswordModal(true)
  }

  const runVerifyCurrentPassword = async (pwd) => {
    const trimmed = (pwd || '')
    if (!trimmed) {
      setIsCurrentPasswordVerified(false)
      setIsCheckingCurrentPassword(false)
      setIsCurrentPasswordNetworkError(false)
      setPasswordCurrentError('')
      return
    }

    const seq = ++currentPasswordSeqRef.current
    setIsCheckingCurrentPassword(true)

    try {
      await verifyPassword(trimmed)
      if (currentPasswordSeqRef.current !== seq) return

      setIsCurrentPasswordVerified(true)
      setIsCurrentPasswordNetworkError(false)
      setPasswordCurrentError('')
      setIsCheckingCurrentPassword(false)
      setTimeout(() => {
        newPasswordInputRef.current?.focus()
      }, 50)
    } catch (err) {
      if (currentPasswordSeqRef.current !== seq) return

      setIsCurrentPasswordVerified(false)
      setIsCheckingCurrentPassword(false)

      if (isNetworkError(err)) {
        setIsCurrentPasswordNetworkError(true)
        setPasswordCurrentError(getNetworkMessage(err))
      } else if (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
        setIsCurrentPasswordNetworkError(false)
        setPasswordCurrentError('Incorrect password.')
      } else if (err.code === 'auth/too-many-requests') {
        setIsCurrentPasswordNetworkError(false)
        setPasswordCurrentError('Too many attempts. Try again later.')
      } else {
        setIsCurrentPasswordNetworkError(false)
        setPasswordCurrentError(err.message || 'Incorrect password.')
      }
    }
  }

  const handleCurrentPasswordChange = (val) => {
    setPasswordCurrentPassword(val)

    // If previously verified, editing immediately locks and clears the new password fields
    if (isCurrentPasswordVerified) {
      setIsCurrentPasswordVerified(false)
      setNewPasswordInput('')
      setConfirmPasswordInput('')
      setNewPasswordError('')
      setConfirmPasswordError('')
    }

    setIsCurrentPasswordNetworkError(false)
    setPasswordCurrentError('')

    if (currentPasswordDebounceRef.current) {
      clearTimeout(currentPasswordDebounceRef.current)
    }

    if (!val) {
      currentPasswordSeqRef.current += 1
      setIsCheckingCurrentPassword(false)
      setIsCurrentPasswordVerified(false)
      setIsCurrentPasswordNetworkError(false)
      return
    }

    currentPasswordDebounceRef.current = setTimeout(() => {
      runVerifyCurrentPassword(val)
    }, 700)
  }

  const handleCurrentPasswordKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (currentPasswordDebounceRef.current) {
        clearTimeout(currentPasswordDebounceRef.current)
        currentPasswordDebounceRef.current = null
      }
      if (passwordCurrentPassword && !isCurrentPasswordVerified) {
        runVerifyCurrentPassword(passwordCurrentPassword)
      }
    }
  }

  const handleCurrentPasswordBlur = () => {
    if (passwordCurrentPassword && !isCurrentPasswordVerified && !isCheckingCurrentPassword) {
      if (currentPasswordDebounceRef.current) {
        clearTimeout(currentPasswordDebounceRef.current)
        currentPasswordDebounceRef.current = null
      }
      runVerifyCurrentPassword(passwordCurrentPassword)
    }
  }

  const handleSavePasswordModal = async (e) => {
    e.preventDefault()
    setPasswordCurrentError('')
    setNewPasswordError('')
    setConfirmPasswordError('')

    if (!isCurrentPasswordVerified) {
      if (!passwordCurrentPassword) {
        setPasswordCurrentError('Current password is required')
      } else {
        await runVerifyCurrentPassword(passwordCurrentPassword)
      }
      return
    }

    let hasError = false
    if (!newPasswordInput) {
      setNewPasswordError('New password is required')
      hasError = true
    } else if (newPasswordInput.length < 8) {
      setNewPasswordError('Password must be at least 8 characters')
      hasError = true
    } else if (newPasswordInput === passwordCurrentPassword) {
      setNewPasswordError('New password must be different from current password.')
      hasError = true
    }

    if (confirmPasswordInput !== newPasswordInput) {
      setConfirmPasswordError('Passwords do not match.')
      hasError = true
    }

    if (hasError) return

    try {
      setIsSavingPassword(true)
      await changePassword(passwordCurrentPassword, newPasswordInput)
      handleClosePasswordModal()
      triggerToast('Password updated successfully')
    } catch (err) {
      if (isNetworkError(err)) {
        setPasswordCurrentError(getNetworkMessage(err))
      } else if (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
        setPasswordCurrentError('Incorrect password.')
      } else if (err.code === 'auth/too-many-requests') {
        setPasswordCurrentError('Too many attempts. Try again later.')
      } else {
        setPasswordCurrentError(err.message || 'Failed to update password')
      }
    } finally {
      setIsSavingPassword(false)
    }
  }

  // Delete Account Modal triggers & handler
  const handleOpenDeleteModal = () => {
    setDeleteCurrentPassword('')
    setDeleteModalError('')
    setShowDeleteModal(true)
  }

  const handleDeleteAccountConfirm = async (e) => {
    if (e && e.preventDefault) e.preventDefault()
    setDeleteModalError('')

    if (hasPassword && !deleteCurrentPassword) {
      setDeleteModalError('Password is required to confirm deletion')
      return
    }

    try {
      setIsDeletingAccount(true)
      await deleteAccount(hasPassword ? deleteCurrentPassword : null)
      setShowDeleteModal(false)
      navigate('/')
    } catch (err) {
      if (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') {
        return
      }
      if (isNetworkError(err)) {
        setDeleteModalError(getNetworkMessage(err))
        return
      }
      if (err.code === 'auth/user-mismatch') {
        setDeleteModalError('Please sign in with the same Google account.')
        return
      }
      setDeleteModalError(err.message || 'Failed to delete account')
    } finally {
      setIsDeletingAccount(false)
    }
  }

  const handleSelectProfileColor = async (colValue) => {
    setIsColorDropdownOpen(false)
    setProfileColorError('')
    try {
      await updateAccount({ profileColor: colValue })
    } catch (err) {
      setProfileColorError(getNetworkMessage(err))
    }
  }

  const handleSelectTheme = async (themeValue) => {
    setIsThemeDropdownOpen(false)
    setThemeError('')
    try {
      await updateAccount({ theme: themeValue })
    } catch (err) {
      setThemeError(getNetworkMessage(err))
    }
  }

  const handleToggleForceAutoplayMedia = async () => {
    setAutoplayMediaError('')
    try {
      await updateAccount({ forceAutoplayMedia: !forceAutoplayMedia })
    } catch (err) {
      setAutoplayMediaError(getNetworkMessage(err))
    }
  }

  const handleToggleAutoplayAnimatedAvatars = async () => {
    setAutoplayAvatarsError('')
    try {
      await updateAccount({ autoplayAnimatedAvatars: !autoplayAnimatedAvatars })
    } catch (err) {
      setAutoplayAvatarsError(getNetworkMessage(err))
    }
  }

  return (
    <div className="flex flex-col gap-6 select-none w-full">
      {/* Toast Notification */}
      {successToast && (
        <div className="fixed top-6 right-6 z-50 bg-[var(--hb-bg-100)] border border-[var(--hb-purple)]/40 text-[var(--hb-on-bg-primary)] px-4 py-2.5 rounded-lg shadow-xl text-sm flex items-center gap-2 animate-in fade-in slide-in-from-top-2">
          <Check className="w-4 h-4 text-[var(--hb-purple)]" />
          <span>{successToast}</span>
        </div>
      )}

      {/* ======================================================== */}
      {/* CARD 1: ACCOUNT                                          */}
      {/* ======================================================== */}
      <section className="bg-[var(--hb-bg-100)] rounded-[12px] p-5 md:p-6 shadow-md transition-all">
        {/* Section Header */}
        <h2 className="text-[14px] font-semibold text-[var(--hb-on-bg-secondary)] tracking-wider uppercase mb-5">
          ACCOUNT
        </h2>

        {/* User Profile Overview */}
        <div className="flex items-center justify-between pb-6 border-b border-[var(--hb-on-bg-highlight)] min-w-0 gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            {/* Hidden file input for avatar upload */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={handleAvatarFileSelected}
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
              <Avatar
                src={avatarSrc}
                alt={displayName || 'User'}
                className="w-full h-full object-cover"
              />
            </div>

            {/* Display Name and edit pencil icon */}
            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[var(--hb-on-bg-primary)] font-medium text-[16px] leading-tight truncate">
                  {displayName}
                </span>
                <button
                  type="button"
                  onClick={handleOpenNameModal}
                  className="p-1 text-[var(--hb-on-bg-tertiary)] hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] rounded transition-colors cursor-pointer flex-shrink-0"
                  title="Update Name"
                  aria-label="Update Name"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Three dots button with menu */}
          <div className="relative flex-shrink-0" ref={avatarMenuRef}>
            <button
              type="button"
              onClick={() => setIsAvatarMenuOpen(!isAvatarMenuOpen)}
              className="p-1.5 text-[var(--hb-on-bg-tertiary)] hover:text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] rounded-lg transition-colors cursor-pointer"
              aria-label="Account options"
              title="Account options"
            >
              <MoreVertical className="w-5 h-5" />
            </button>

            {isAvatarMenuOpen && (
              <div className="absolute right-0 top-full mt-1 w-44 bg-[var(--hb-bg-100)] border border-[var(--hb-on-bg-highlight)] rounded-md shadow-2xl py-1 z-20 overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    setIsAvatarMenuOpen(false)
                    fileInputRef.current?.click()
                  }}
                  className="w-full px-3.5 py-2 text-left text-sm text-[var(--hb-on-bg-primary)] hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer"
                >
                  Change Avatar
                </button>
                <button
                  type="button"
                  onClick={handleRemoveAvatar}
                  className="w-full px-3.5 py-2 text-left text-sm text-[var(--hb-red)] hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer"
                >
                  Remove Avatar
                </button>
              </div>
            )}
          </div>
        </div>

        {avatarOverviewError && (
          <span className="text-[var(--hb-red)] text-xs mt-2 font-normal block">
            {avatarOverviewError}
          </span>
        )}

        {/* Username Row */}
        <div className="py-4 border-b border-[var(--hb-on-bg-highlight)] flex items-center justify-between gap-3 min-w-0">
          <div className="flex flex-col min-w-0 mr-2">
            <span className="text-[14px] font-semibold text-[var(--hb-on-bg-secondary)] mb-1">Username</span>
            <span className="text-[16px] font-[500] text-[var(--hb-on-bg-primary)] truncate">{username}</span>
          </div>
          <button
            type="button"
            onClick={handleOpenUsernameModal}
            className="w-[90px] h-[34px] rounded bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-lighten)] text-[var(--hb-on-accent)] font-semibold text-base flex items-center justify-center cursor-pointer transition-colors shadow-sm flex-shrink-0"
          >
            Change
          </button>
        </div>

        {/* Email Row (Real Email, No Change Button) */}
        <div className="pt-4 flex items-center justify-between gap-3 min-w-0">
          <div className="flex flex-col min-w-0 mr-2">
            <span className="text-[14px] font-semibold text-[var(--hb-on-bg-secondary)] mb-1">Email</span>
            <span className="text-[16px] font-[500] text-[var(--hb-on-bg-primary)] truncate">{email}</span>
          </div>
        </div>
      </section>

      {/* ======================================================== */}
      {/* CARD 2: APPEARANCE                                       */}
      {/* ======================================================== */}
      <section className="bg-[var(--hb-bg-100)] rounded-[12px] p-5 md:p-6 shadow-md transition-all">
        <h2 className="text-[14px] font-semibold text-[var(--hb-on-bg-secondary)] tracking-wider uppercase mb-5">
          APPEARANCE
        </h2>

        {/* Profile Color Section + Live Chat Preview */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 mb-6 flex-wrap">
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2 mb-2.5">
              <Star className="w-[22px] h-[22px] text-[var(--hb-yellow)] fill-[var(--hb-yellow)] flex-shrink-0" />
              <span className="text-base font-semibold text-[var(--hb-on-bg-primary)]">Profile Color</span>
            </div>

            {/* Dropdown trigger */}
            <div className="relative max-w-full" ref={colorDropdownRef}>
              <button
                type="button"
                onClick={() => setIsColorDropdownOpen(!isColorDropdownOpen)}
                className="w-[180px] max-w-full h-[50px] rounded bg-[var(--hb-bg-screen)] border border-[var(--hb-on-bg-highlight)] hover:border-[var(--hb-on-bg-secondary)] px-3 flex items-center justify-between cursor-pointer transition-colors text-left"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-3.5 h-3.5 rounded-full flex-shrink-0"
                    style={{ backgroundColor: activeColorHex }}
                  />
                  <span className="text-sm text-[var(--hb-on-bg-primary)] font-medium">{profileColor}</span>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-[var(--hb-on-bg-tertiary)] transition-transform ${
                    isColorDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isColorDropdownOpen && (
                <div className="absolute top-full left-0 w-[180px] mt-1 bg-[var(--hb-bg-100)] border border-[var(--hb-on-bg-highlight)] rounded-md shadow-2xl z-20 py-1 overflow-hidden">
                  {profileColors.map((col) => (
                    <button
                      key={col.value}
                      type="button"
                      onClick={() => handleSelectProfileColor(col.value)}
                      className={`w-full px-3 py-2 text-left text-sm flex items-center justify-between hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer ${
                        profileColor === col.value ? 'bg-[var(--hb-bg-screen)]' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-3.5 h-3.5 rounded-full flex-shrink-0"
                          style={{ backgroundColor: col.hex }}
                        />
                        <span className="text-[var(--hb-on-bg-primary)] font-medium">{col.label}</span>
                      </div>
                      {profileColor === col.value && (
                        <Check className="w-4 h-4 text-[var(--hb-purple)]" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {profileColorError && (
              <span className="text-[var(--hb-red)] text-xs mt-1.5 font-normal block">
                {profileColorError}
              </span>
            )}
          </div>

          {/* Live Chat message preview card */}
          <div className="w-full sm:w-[280px] max-w-full p-4 bg-[var(--hb-bg-300)] rounded-xl flex items-start gap-3 shadow-inner min-w-0">
            <div
              className="w-10 h-10 rounded-full overflow-hidden flex-shrink-0 transition-all duration-200"
              style={{
                border: `2px solid ${activeColorHex}`,
                boxShadow: `0 0 8px ${activeColorHex}30`,
              }}
            >
              <img
                src={avatarSrc}
                alt={displayName || 'User'}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex flex-col min-w-0 flex-1">
              <span
                className="text-sm font-semibold transition-colors truncate"
                style={{ color: activeColorHex }}
              >
                {displayName || 'User'}
              </span>
              <span className="text-xs text-[var(--hb-on-bg-secondary)] mt-0.5 break-words">Check out my new color!</span>
            </div>
          </div>
        </div>

        {/* Theme (Beta) */}
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-2.5">
            <Star className="w-[22px] h-[22px] text-[var(--hb-yellow)] fill-[var(--hb-yellow)] flex-shrink-0" />
            <span className="text-base font-semibold text-[var(--hb-on-bg-primary)]">Theme (Beta)</span>
          </div>

          <div className="relative max-w-full" ref={themeDropdownRef}>
            <button
              type="button"
              onClick={() => setIsThemeDropdownOpen(!isThemeDropdownOpen)}
              className="w-[180px] max-w-full h-[50px] rounded bg-[var(--hb-bg-screen)] border border-[var(--hb-on-bg-highlight)] hover:border-[var(--hb-on-bg-secondary)] px-3 flex items-center justify-between cursor-pointer transition-colors text-left"
            >
              <span className="text-sm text-[var(--hb-on-bg-primary)] font-medium">{theme}</span>
              <ChevronDown
                className={`w-4 h-4 text-[var(--hb-on-bg-tertiary)] transition-transform ${
                  isThemeDropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isThemeDropdownOpen && (
              <div className="absolute top-full left-0 w-[180px] mt-1 bg-[var(--hb-bg-100)] border border-[var(--hb-on-bg-highlight)] rounded-md shadow-2xl z-20 py-1 overflow-hidden">
                {themeOptions.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleSelectTheme(opt.value)}
                    className={`w-full px-3 py-2 text-left text-sm flex items-center justify-between hover:bg-[var(--hb-bg-screen)] transition-colors cursor-pointer ${
                      theme === opt.value ? 'bg-[var(--hb-bg-screen)]' : ''
                    }`}
                  >
                    <span className="text-[var(--hb-on-bg-primary)] font-medium">{opt.label}</span>
                    {theme === opt.value && (
                      <Check className="w-4 h-4 text-[var(--hb-purple)]" />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
          {themeError && (
            <span className="text-[var(--hb-red)] text-xs mt-1.5 font-normal block">
              {themeError}
            </span>
          )}
        </div>

        {/* Chat toggles */}
        <div
          className="flex items-start gap-3 py-3 cursor-pointer group min-w-0"
          onClick={handleToggleForceAutoplayMedia}
          role="checkbox"
          aria-checked={forceAutoplayMedia}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault()
              handleToggleForceAutoplayMedia()
            }
          }}
        >
          <div
            className={`w-7 h-7 rounded-[4px] mt-0.5 flex-shrink-0 flex items-center justify-center transition-colors ${
              forceAutoplayMedia
                ? 'bg-[var(--hb-purple)] border-[1.6px] border-[var(--hb-purple)] text-[var(--hb-on-accent)]'
                : 'bg-[var(--hb-bg-screen)] border-[1.6px] border-[var(--hb-on-bg-disabled)] group-hover:border-[var(--hb-on-bg-secondary)]'
            }`}
          >
            {forceAutoplayMedia && <Check className="w-4 h-4 stroke-[3]" />}
          </div>
          <div className="flex flex-col min-w-0 flex-1">
            <span className="text-sm font-medium text-[var(--hb-on-bg-primary)] leading-snug break-words">
              Force Autoplay GIFs and Videos in chat
            </span>
            <span className="text-xs text-[var(--hb-on-bg-secondary)] leading-snug mt-0.5 break-words">
              We may disable autoplay depending on your device performance if this is turned off.
            </span>
          </div>
        </div>
        {autoplayMediaError && (
          <span className="text-[var(--hb-red)] text-xs mt-1 ml-10 font-normal block">
            {autoplayMediaError}
          </span>
        )}

        <div
          className="flex items-start gap-3 py-3 cursor-pointer group min-w-0"
          onClick={handleToggleAutoplayAnimatedAvatars}
          role="checkbox"
          aria-checked={autoplayAnimatedAvatars}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault()
              handleToggleAutoplayAnimatedAvatars()
            }
          }}
        >
          <div
            className={`w-7 h-7 rounded-[4px] mt-0.5 flex-shrink-0 flex items-center justify-center transition-colors ${
              autoplayAnimatedAvatars
                ? 'bg-[var(--hb-purple)] border-[1.6px] border-[var(--hb-purple)] text-[var(--hb-on-accent)]'
                : 'bg-[var(--hb-bg-screen)] border-[1.6px] border-[var(--hb-on-bg-disabled)] group-hover:border-[var(--hb-on-bg-secondary)]'
            }`}
          >
            {autoplayAnimatedAvatars && <Check className="w-4 h-4 stroke-[3]" />}
          </div>
          <div className="flex flex-col min-w-0 flex-1">
            <span className="text-sm font-medium text-[var(--hb-on-bg-primary)] leading-snug break-words">
              Autoplay animated profile pictures
            </span>
            <span className="text-xs text-[var(--hb-on-bg-secondary)] leading-snug mt-0.5 break-words">
              Automatically play animated room and user profile pictures.
            </span>
          </div>
        </div>
        {autoplayAvatarsError && (
          <span className="text-[var(--hb-red)] text-xs mt-1 ml-10 font-normal block">
            {autoplayAvatarsError}
          </span>
        )}
      </section>

      {/* ======================================================== */}
      {/* CARD 3: SECURITY                                         */}
      {/* ======================================================== */}
      <section className="bg-[var(--hb-bg-100)] rounded-[12px] p-5 md:p-6 shadow-md transition-all">
        <h2 className="text-[14px] font-semibold text-[var(--hb-on-bg-secondary)] tracking-wider uppercase mb-5">
          SECURITY
        </h2>

        <div className="flex items-center justify-between gap-3 min-w-0">
          <div className="flex flex-col min-w-0 mr-2">
            <span className="text-[14px] font-semibold text-[var(--hb-on-bg-secondary)] mb-1">Password</span>
            <span className="text-[16px] text-[var(--hb-on-bg-primary)] tracking-widest truncate">
              {hasPassword ? '*************' : ''}
            </span>
          </div>
          <button
            type="button"
            onClick={hasPassword ? handleOpenPasswordModal : handleOpenCreatePasswordModal}
            className="text-[var(--hb-purple)] hover:text-[var(--hb-purple-lighten)] font-semibold text-base cursor-pointer transition-colors flex-shrink-0"
          >
            {hasPassword ? 'Change' : 'Create password'}
          </button>
        </div>
      </section>

      {/* ======================================================== */}
      {/* CARD 4: DANGER ZONE                                      */}
      {/* ======================================================== */}
      <section className="bg-[var(--hb-bg-100)] rounded-[12px] p-5 md:p-6 shadow-md transition-all">
        <h2 className="text-[14px] font-semibold uppercase text-[var(--hb-on-bg-secondary)] tracking-wider mb-5">
          DANGER
        </h2>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
          <span className="text-[16px] text-[var(--hb-on-bg-primary)] min-w-0 break-words flex-1">
            Caution! Deleting your account is irreversible!
          </span>
          <button
            type="button"
            onClick={handleOpenDeleteModal}
            className="h-9 px-3 rounded text-[var(--hb-red)] hover:text-[var(--hb-red-lighten)] font-semibold text-base cursor-pointer transition-colors flex items-center justify-center text-left sm:text-right flex-shrink-0"
          >
            Delete Account
          </button>
        </div>
      </section>

      {/* ======================================================== */}
      {/* MODAL 0: UPDATE DISPLAY NAME                             */}
      {/* ======================================================== */}
      {showNameModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowNameModal(false)
          }}
        >
          <div className="bg-[var(--hb-bg-100)] rounded-lg p-6 max-w-[360px] w-full shadow-2xl relative animate-in fade-in zoom-in-95">
            <button
              type="button"
              onClick={() => setShowNameModal(false)}
              className="absolute top-4 right-4 text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] p-1 rounded transition-colors cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>

            <form onSubmit={handleSaveNameModal}>
              <h3 className="text-lg font-bold text-[var(--hb-on-bg-primary)] mb-4">Update Display Name</h3>

              <div className="flex flex-col">
                <label className="text-[14px] font-semibold text-[var(--hb-on-bg-secondary)] mb-1.5 block">
                  Name
                </label>
                <input
                  type="text"
                  maxLength={32}
                  value={nameModalInput}
                  onChange={(e) => {
                    setNameModalInput(e.target.value)
                    if (e.target.value.trim()) setNameModalError('')
                  }}
                  placeholder="Your display name"
                  className={`w-full h-[46px] px-3 rounded bg-[var(--hb-bg-screen)] border ${
                    nameModalError
                      ? 'border-[var(--hb-red)]'
                      : 'border-[var(--hb-on-bg-highlight)] focus:border-[var(--hb-purple)]'
                  } text-[var(--hb-on-bg-primary)] text-[15px] outline-none transition-colors`}
                  autoFocus
                />
                {nameModalError && (
                  <span className="text-[var(--hb-red)] text-xs mt-1.5 font-normal block">
                    {nameModalError}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => setShowNameModal(false)}
                  className="px-4 py-2 rounded text-sm font-medium text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingName}
                  className="w-[90px] h-[34px] rounded bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-lighten)] text-[var(--hb-on-accent)] font-semibold text-base transition-colors cursor-pointer flex items-center justify-center shadow-sm disabled:opacity-50"
                >
                  {isSavingName ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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
          <div className="bg-[var(--hb-bg-100)] rounded-lg p-6 max-w-[360px] w-full shadow-2xl relative animate-in fade-in zoom-in-95">
            <button
              type="button"
              onClick={() => setShowUsernameModal(false)}
              className="absolute top-4 right-4 text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] p-1 rounded transition-colors cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>

            <form onSubmit={handleSaveUsernameModal}>
              <h3 className="text-lg font-bold text-[var(--hb-on-bg-primary)] mb-4">Update Username</h3>

              <div className="flex flex-col">
                <label className="text-[14px] font-semibold text-[var(--hb-on-bg-secondary)] mb-1.5 block">
                  Username
                </label>
                <div
                  className={`flex items-center w-full h-[46px] rounded bg-[var(--hb-bg-screen)] border ${
                    usernameModalError
                      ? 'border-[var(--hb-red)]'
                      : 'border-[var(--hb-on-bg-highlight)] focus-within:border-[var(--hb-purple)]'
                  } overflow-hidden transition-colors`}
                >
                  <input
                    type="text"
                    value={usernameModalInput}
                    onChange={(e) => {
                      setUsernameModalInput(e.target.value)
                      if (e.target.value.trim().length >= 2) {
                        setUsernameModalError('')
                      }
                    }}
                    placeholder="Username"
                    className="flex-1 h-full px-3 bg-transparent text-[var(--hb-on-bg-primary)] text-[15px] outline-none"
                    autoFocus
                  />
                  <div className="h-full flex items-center bg-[var(--hb-bg-screen)] border-l border-[var(--hb-on-bg-highlight)] px-2.5 text-[var(--hb-on-bg-secondary)] text-[14px] font-mono">
                    <span className="text-[var(--hb-on-bg-tertiary)]">#</span>
                    <input
                      type="text"
                      maxLength={4}
                      value={tagModalInput}
                      onChange={(e) => {
                        const val = e.target.value.replace(/\D/g, '').slice(0, 4)
                        setTagModalInput(val)
                      }}
                      placeholder="0000"
                      className="w-11 bg-transparent text-[var(--hb-on-bg-primary)] text-[14px] font-mono outline-none ml-0.5"
                    />
                  </div>
                </div>

                {usernameModalError && (
                  <span className="text-[var(--hb-red)] text-xs mt-1.5 font-normal block">
                    {usernameModalError}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => setShowUsernameModal(false)}
                  className="px-4 py-2 rounded text-sm font-medium text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingUsername}
                  className="w-[90px] h-[34px] rounded bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-lighten)] text-[var(--hb-on-accent)] font-semibold text-base transition-colors cursor-pointer flex items-center justify-center shadow-sm disabled:opacity-50"
                >
                  {isSavingUsername ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 2: CREATE PASSWORD (GOOGLE-ONLY ACCOUNTS)          */}
      {/* ======================================================== */}
      {showCreatePasswordModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleCloseCreatePasswordModal()
          }}
        >
          <div className="bg-[var(--hb-bg-100)] rounded-lg p-6 max-w-[360px] w-full shadow-2xl relative animate-in fade-in zoom-in-95">
            <button
              type="button"
              onClick={handleCloseCreatePasswordModal}
              className="absolute top-4 right-4 text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] p-1 rounded transition-colors cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-lg font-bold text-[var(--hb-on-bg-primary)] mb-4">Create Password</h3>

            {createPasswordStep === 1 ? (
              <div>
                <p className="text-sm text-[var(--hb-on-bg-secondary)] mb-5 leading-relaxed">
                  Confirm it's you with Google to continue.
                </p>

                {createPasswordGoogleError && (
                  <span className="text-[var(--hb-red)] text-xs mb-4 font-normal block">
                    {createPasswordGoogleError}
                  </span>
                )}

                <button
                  type="button"
                  onClick={handleVerifyGoogleForCreatePassword}
                  disabled={isVerifyingGoogle}
                  className="w-full h-[44px] bg-[var(--hb-bg-screen)] hover:bg-[var(--hb-bg-screen-lighten)] active:translate-y-[1px] border border-[var(--hb-on-bg-highlight)] text-[var(--hb-on-bg-primary)] font-medium text-sm px-4 rounded-[4px] flex items-center justify-center gap-3 transition-colors cursor-pointer select-none disabled:opacity-70"
                >
                  <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                    />
                  </svg>
                  <span>{isVerifyingGoogle ? 'Verifying...' : 'Continue with Google'}</span>
                </button>
              </div>
            ) : (
              <form onSubmit={handleSaveCreatePassword}>
                <div className="flex flex-col gap-4">
                  {/* Password */}
                  <div>
                    <label className="text-[14px] font-semibold text-[var(--hb-on-bg-secondary)] mb-1.5 block">
                      Password
                    </label>
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={createPasswordInput}
                      onChange={(e) => {
                        setCreatePasswordInput(e.target.value)
                        if (e.target.value.length >= 8) setCreatePasswordError('')
                      }}
                      placeholder="At least 8 characters"
                      className={`w-full h-[46px] px-3 rounded bg-[var(--hb-bg-screen)] border ${
                        createPasswordError
                          ? 'border-[var(--hb-red)]'
                          : 'border-[var(--hb-on-bg-highlight)] focus:border-[var(--hb-purple)]'
                      } text-[var(--hb-on-bg-primary)] text-[15px] outline-none transition-colors`}
                      autoFocus
                    />
                    {createPasswordError && (
                      <span className="text-[var(--hb-red)] text-xs mt-1.5 font-normal block">
                        {createPasswordError}
                      </span>
                    )}
                  </div>

                  {/* Confirm Password */}
                  <div>
                    <label className="text-[14px] font-semibold text-[var(--hb-on-bg-secondary)] mb-1.5 block">
                      Confirm Password
                    </label>
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={createConfirmInput}
                      onChange={(e) => {
                        setCreateConfirmInput(e.target.value)
                        if (e.target.value === createPasswordInput) setCreateConfirmError('')
                      }}
                      placeholder="Re-enter password"
                      className={`w-full h-[46px] px-3 rounded bg-[var(--hb-bg-screen)] border ${
                        createConfirmError
                          ? 'border-[var(--hb-red)]'
                          : 'border-[var(--hb-on-bg-highlight)] focus:border-[var(--hb-purple)]'
                      } text-[var(--hb-on-bg-primary)] text-[15px] outline-none transition-colors`}
                    />
                    {createConfirmError && (
                      <span className="text-[var(--hb-red)] text-xs mt-1.5 font-normal block">
                        {createConfirmError}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 mt-6">
                  <button
                    type="button"
                    onClick={handleCloseCreatePasswordModal}
                    className="px-4 py-2 rounded text-sm font-medium text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingCreatePassword}
                    className="w-[90px] h-[34px] rounded bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-lighten)] text-[var(--hb-on-accent)] font-semibold text-base transition-colors cursor-pointer flex items-center justify-center shadow-sm disabled:opacity-50"
                  >
                    {isSavingCreatePassword ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 3: UPDATE PASSWORD (EXISTING PASSWORD)             */}
      {/* ======================================================== */}
      {showPasswordModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleClosePasswordModal()
          }}
        >
          <div className="bg-[var(--hb-bg-100)] rounded-lg p-6 max-w-[360px] w-full shadow-2xl relative animate-in fade-in zoom-in-95">
            <button
              type="button"
              onClick={handleClosePasswordModal}
              className="absolute top-4 right-4 text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] p-1 rounded transition-colors cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>

            <form onSubmit={handleSavePasswordModal}>
              <h3 className="text-lg font-bold text-[var(--hb-on-bg-primary)] mb-4">Update Password</h3>

              <div className="flex flex-col gap-4">
                {/* Current Password */}
                <div>
                  <label className="text-[14px] font-semibold text-[var(--hb-on-bg-secondary)] mb-1.5 block">
                    Current Password
                  </label>
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={passwordCurrentPassword}
                    onChange={(e) => handleCurrentPasswordChange(e.target.value)}
                    onKeyDown={handleCurrentPasswordKeyDown}
                    onBlur={handleCurrentPasswordBlur}
                    placeholder="Enter current password"
                    className={`w-full h-[46px] px-3 rounded bg-[var(--hb-bg-screen)] border ${
                      passwordCurrentError && !isCurrentPasswordNetworkError
                        ? 'border-[var(--hb-red)]'
                        : isCurrentPasswordVerified
                        ? 'border-[var(--hb-green)]'
                        : 'border-[var(--hb-on-bg-highlight)] focus:border-[var(--hb-purple)]'
                    } text-[var(--hb-on-bg-primary)] text-[15px] outline-none transition-colors`}
                    autoFocus
                  />
                  {passwordCurrentError && (
                    <span className="text-[var(--hb-red)] text-xs mt-1.5 font-normal block">
                      {passwordCurrentError}
                    </span>
                  )}
                </div>

                {/* New Password */}
                <div>
                  <label className="text-[14px] font-semibold text-[var(--hb-on-bg-secondary)] mb-1.5 block">
                    New Password
                  </label>
                  <input
                    ref={newPasswordInputRef}
                    type="password"
                    autoComplete="new-password"
                    disabled={!isCurrentPasswordVerified}
                    value={newPasswordInput}
                    onChange={(e) => {
                      setNewPasswordInput(e.target.value)
                      if (e.target.value.length >= 8) setNewPasswordError('')
                    }}
                    placeholder="At least 8 characters"
                    className={`w-full h-[46px] px-3 rounded bg-[var(--hb-bg-screen)] border ${
                      newPasswordError
                        ? 'border-[var(--hb-red)]'
                        : 'border-[var(--hb-on-bg-highlight)] focus:border-[var(--hb-purple)]'
                    } text-[var(--hb-on-bg-primary)] text-[15px] outline-none transition-colors disabled:opacity-40 disabled:cursor-not-allowed`}
                  />
                  {newPasswordError && (
                    <span className="text-[var(--hb-red)] text-xs mt-1.5 font-normal block">
                      {newPasswordError}
                    </span>
                  )}
                </div>

                {/* Confirm New Password */}
                <div>
                  <label className="text-[14px] font-semibold text-[var(--hb-on-bg-secondary)] mb-1.5 block">
                    Confirm New Password
                  </label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    disabled={!isCurrentPasswordVerified}
                    value={confirmPasswordInput}
                    onChange={(e) => {
                      setConfirmPasswordInput(e.target.value)
                      if (e.target.value === newPasswordInput) setConfirmPasswordError('')
                    }}
                    placeholder="Re-enter new password"
                    className={`w-full h-[46px] px-3 rounded bg-[var(--hb-bg-screen)] border ${
                      confirmPasswordError
                        ? 'border-[var(--hb-red)]'
                        : 'border-[var(--hb-on-bg-highlight)] focus:border-[var(--hb-purple)]'
                    } text-[var(--hb-on-bg-primary)] text-[15px] outline-none transition-colors disabled:opacity-40 disabled:cursor-not-allowed`}
                  />
                  {confirmPasswordError && (
                    <span className="text-[var(--hb-red)] text-xs mt-1.5 font-normal block">
                      {confirmPasswordError}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 mt-6">
                <button
                  type="button"
                  onClick={handleClosePasswordModal}
                  className="px-4 py-2 rounded text-sm font-medium text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingPassword || !isCurrentPasswordVerified}
                  className="w-[90px] h-[34px] rounded bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-lighten)] text-[var(--hb-on-accent)] font-semibold text-base transition-colors cursor-pointer flex items-center justify-center shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSavingPassword ? 'Saving...' : 'Save'}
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
          <div className="bg-[var(--hb-bg-100)] rounded-lg p-6 max-w-[360px] w-full shadow-2xl relative animate-in fade-in zoom-in-95">
            <button
              type="button"
              onClick={() => setShowDeleteModal(false)}
              className="absolute top-4 right-4 text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] p-1 rounded transition-colors cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>

            <form onSubmit={handleDeleteAccountConfirm}>
              <h3 className="text-lg font-bold text-[var(--hb-on-bg-primary)] mb-3">Delete Account</h3>

              {/* Red caution callout */}
              <div className="bg-[var(--hb-red)]/10 border border-[var(--hb-red)]/40 rounded-lg p-3 mb-3 flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-[var(--hb-red)] flex-shrink-0 mt-0.5" />
                <span className="text-xs font-semibold text-[var(--hb-red)] leading-snug">
                  Caution! Deleting your account is irreversible!
                </span>
              </div>

              <p className="text-xs text-[var(--hb-on-bg-secondary)] mb-4 leading-relaxed">
                All of your data, saved rooms, and subscriptions will be permanently erased.
                {hasPassword
                  ? ' Please enter your password to confirm.'
                  : ' Confirm it\'s you with Google to permanently delete your account.'}
              </p>

              {hasPassword ? (
                <div>
                  <label className="text-[14px] font-semibold text-[var(--hb-on-bg-secondary)] mb-1.5 block">
                    Current Password
                  </label>
                  <input
                    type="password"
                    value={deleteCurrentPassword}
                    onChange={(e) => {
                      setDeleteCurrentPassword(e.target.value)
                      if (e.target.value) setDeleteModalError('')
                    }}
                    placeholder="Enter your password"
                    className={`w-full h-[46px] px-3 rounded bg-[var(--hb-bg-screen)] border ${
                      deleteModalError
                        ? 'border-[var(--hb-red)]'
                        : 'border-[var(--hb-on-bg-highlight)] focus:border-[var(--hb-red)]'
                    } text-[var(--hb-on-bg-primary)] text-[15px] outline-none transition-colors`}
                    autoFocus
                  />
                  {deleteModalError && (
                    <span className="text-[var(--hb-red)] text-xs mt-1.5 font-normal block">
                      {deleteModalError}
                    </span>
                  )}
                  <div className="flex items-center justify-end gap-3 mt-6">
                    <button
                      type="button"
                      onClick={() => setShowDeleteModal(false)}
                      className="px-4 py-2 rounded text-sm font-medium text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isDeletingAccount}
                      className="h-9 px-4 rounded bg-[var(--hb-red)] hover:bg-[var(--hb-red-lighten)] text-white font-semibold text-sm transition-colors cursor-pointer flex items-center justify-center shadow-sm disabled:opacity-50"
                    >
                      {isDeletingAccount ? 'Deleting...' : 'Delete Account'}
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  {deleteModalError && (
                    <span className="text-[var(--hb-red)] text-xs mb-3 font-normal block">
                      {deleteModalError}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleDeleteAccountConfirm}
                    disabled={isDeletingAccount}
                    className="w-full h-[44px] bg-[var(--hb-bg-screen)] hover:bg-[var(--hb-bg-screen-lighten)] active:translate-y-[1px] border border-[var(--hb-on-bg-highlight)] text-[var(--hb-on-bg-primary)] font-medium text-sm px-4 rounded-[4px] flex items-center justify-center gap-3 transition-colors cursor-pointer select-none disabled:opacity-70 mt-2"
                  >
                    <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                      />
                    </svg>
                    <span>{isDeletingAccount ? 'Deleting...' : 'Continue with Google'}</span>
                  </button>
                  <div className="flex items-center justify-end mt-4">
                    <button
                      type="button"
                      onClick={() => setShowDeleteModal(false)}
                      className="px-4 py-2 rounded text-sm font-medium text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 5: AVATAR CROPPER (react-easy-crop)               */}
      {/* ======================================================== */}
      {showCropperModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleCloseCropperModal()
          }}
        >
          <div className="bg-[var(--hb-bg-100)] rounded-xl p-6 max-h-[calc(100dvh_-_2rem)] overflow-y-auto max-w-[440px] w-full shadow-2xl relative animate-in fade-in zoom-in-95">
            <button
              type="button"
              onClick={handleCloseCropperModal}
              className="absolute top-4 right-4 text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] p-1 rounded transition-colors cursor-pointer z-10"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-lg font-bold text-[var(--hb-on-bg-primary)] mb-4">Edit Profile Picture</h3>

            {/* Cropper Container */}
            <div className="relative w-full h-[280px] bg-black/70 rounded-lg overflow-hidden select-none">
              <Cropper
                image={cropperImage}
                crop={crop}
                zoom={zoom}
                rotation={rotation}
                aspect={1}
                cropShape="round"
                showGrid={false}
                onCropChange={setCrop}
                onZoomChange={setZoom}
                onRotationChange={setRotation}
                onCropComplete={(_, croppedPixels) => setCroppedAreaPixels(croppedPixels)}
              />
            </div>

            {/* Zoom and rotation controls */}
            <div className="mt-4 flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <span className="text-xs font-semibold text-[var(--hb-on-bg-secondary)] w-10">Zoom</span>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.05}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="flex-1 accent-[var(--hb-purple)] cursor-pointer h-1.5 bg-white/20 rounded-lg"
                />
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs font-semibold text-[var(--hb-on-bg-secondary)]">Rotate</span>
                <button
                  type="button"
                  onClick={() => setRotation((prev) => (prev + 90) % 360)}
                  className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-[var(--hb-purple)] hover:text-[var(--hb-purple-lighten)] hover:bg-[var(--hb-bg-screen)] rounded transition-colors cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Rotate 90° ({rotation}°)</span>
                </button>
              </div>
            </div>

            {cropperModalError && (
              <span className="text-[var(--hb-red)] text-xs mt-2 font-normal block">
                {cropperModalError}
              </span>
            )}

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-3 mt-6">
              <button
                type="button"
                onClick={handleCloseCropperModal}
                className="px-4 py-2 rounded text-sm font-medium text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveCroppedAvatar}
                disabled={isCropping}
                className="w-[90px] h-[34px] rounded bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-lighten)] text-[var(--hb-on-accent)] font-semibold text-base transition-colors cursor-pointer flex items-center justify-center shadow-sm disabled:opacity-50"
              >
                {isCropping ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
