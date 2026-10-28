import React, { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AuthHeader from '../components/common/AuthHeader'
import FloatInput from '../components/common/FloatInput'
import { Check, LoaderCircle } from 'lucide-react'
import { signUpWithEmail, signUpWithGoogle, getAuthErrorMessage } from '../services/authService'

export default function SignupStep2() {
  const navigate = useNavigate()
  const dob = sessionStorage.getItem('signup_dob')

  useEffect(() => {
    if (!dob) {
      navigate('/signup', { replace: true })
    }
  }, [dob, navigate])

  // Form State - initially neutral, NO errors on page load
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [subscribed, setSubscribed] = useState(false)
  const [emailError, setEmailError] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [confirmPasswordError, setConfirmPasswordError] = useState('')
  const [googleError, setGoogleError] = useState('')
  const [loadingAction, setLoadingAction] = useState(null)
  const isSubmitting = loadingAction !== null
  const [touched, setTouched] = useState({ email: false, password: false, confirmPassword: false })

  if (!dob) {
    return null
  }

  // Validation Logic
  const validateEmail = (val) => {
    if (!val || !val.trim()) {
      return 'Invalid email format'
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(val.trim())) {
      return 'Invalid email format'
    }
    return ''
  }

  const validatePassword = (val) => {
    if (!val || val.length === 0) {
      return 'This field is required'
    }
    if (val.length < 6) {
      return 'Password must be at least 6 characters'
    }
    return ''
  }

  // Handlers for Input Changes - immediate clearing when valid
  const handleEmailChange = (e) => {
    const val = e.target.value
    setEmail(val)
    if (emailError) {
      const err = validateEmail(val)
      if (!err) {
        setEmailError('')
      }
    }
    if (googleError) setGoogleError('')
  }

  const handlePasswordChange = (e) => {
    const val = e.target.value
    setPassword(val)
    if (passwordError) {
      const err = validatePassword(val)
      if (!err) {
        setPasswordError('')
      }
    }
    // Clear confirm error as soon as user edits either password field
    if (confirmPasswordError) {
      setConfirmPasswordError('')
    }
    if (googleError) setGoogleError('')
  }

  const handleConfirmPasswordChange = (e) => {
    const val = e.target.value
    setConfirmPassword(val)
    // Clear confirm error as soon as user edits either password field
    if (confirmPasswordError) {
      setConfirmPasswordError('')
    }
    if (googleError) setGoogleError('')
  }

  // Handlers for Blur - validate after user touches the field
  const handleEmailBlur = () => {
    setTouched((prev) => ({ ...prev, email: true }))
    const err = validateEmail(email)
    setEmailError(err)
  }

  const handlePasswordBlur = () => {
    setTouched((prev) => ({ ...prev, password: true }))
    const err = validatePassword(password)
    setPasswordError(err)
  }

  const handleConfirmPasswordBlur = () => {
    setTouched((prev) => ({ ...prev, confirmPassword: true }))
    if (!confirmPassword) {
      setConfirmPasswordError('This field is required')
    } else if (password && confirmPassword !== password) {
      setConfirmPasswordError('Passwords do not match.')
    } else {
      setConfirmPasswordError('')
    }
  }

  // Form Submission Handler
  const handleSubmit = async (e) => {
    e.preventDefault()
    if (loadingAction) return

    setTouched({ email: true, password: true, confirmPassword: true })

    const eErr = validateEmail(email)
    const pErr = validatePassword(password)
    let cpErr = ''

    if (!confirmPassword) {
      cpErr = 'This field is required'
    } else if (password !== confirmPassword) {
      cpErr = 'Passwords do not match.'
    }

    setEmailError(eErr)
    setPasswordError(pErr)
    setConfirmPasswordError(cpErr)

    if (!eErr && !pErr && !cpErr) {
      setLoadingAction('email')
      setGoogleError('')
      try {
        await signUpWithEmail(email, password, dob)
        sessionStorage.removeItem('signup_dob')
        navigate('/room')
      } catch (err) {
        const message = getAuthErrorMessage(err)
        if (err.code === 'auth/email-already-in-use') {
          setEmailError('An account with this email already exists. Try logging in.')
        } else if (err.code === 'auth/weak-password') {
          setPasswordError('Password must be at least 6 characters.')
        } else if (message) {
          setPasswordError(message)
        }
      } finally {
        setLoadingAction(null)
      }
    }
  }

  const handleGoogleSignup = async () => {
    if (loadingAction) return
    setLoadingAction('google')
    setGoogleError('')

    try {
      await signUpWithGoogle(dob)
      sessionStorage.removeItem('signup_dob')
      navigate('/room')
    } catch (err) {
      const message = getAuthErrorMessage(err)
      if (message) {
        setGoogleError(message)
      }
    } finally {
      setLoadingAction(null)
    }
  }

  return (
    <div className="min-h-screen bg-[#17181c] text-white flex flex-col font-lato">
      <AuthHeader />

      <main className="flex-1 flex flex-col items-center justify-start min-[769px]:justify-center pt-8 min-[769px]:pt-0 px-4 pb-12">
        <div className="w-full max-w-[430px] md:w-[400px] md:max-w-[400px] flex-1 min-[769px]:flex-initial flex flex-col justify-between min-[769px]:justify-start mx-auto p-[20px_20px_0px] md:p-0">
          <div>
            {/* Header */}
            <div className="mb-6 text-left">
              <h1 className="font-plein font-bold text-[22px] md:text-[28px] text-white leading-tight">
                Create an account
              </h1>
            </div>

            {/* Form */}
            <form onSubmit={handleSubmit} noValidate className="w-full flex flex-col">
              <FloatInput
                id="signup-email"
                type="email"
                label="Email"
                value={email}
                onChange={handleEmailChange}
                onBlur={handleEmailBlur}
                error={emailError}
                autoComplete="email"
                autoFocus
              />

              <FloatInput
                id="signup-password"
                type="password"
                label="Password"
                value={password}
                onChange={handlePasswordChange}
                onBlur={handlePasswordBlur}
                error={passwordError}
                autoComplete="new-password"
              />

              <FloatInput
                id="signup-confirm-password"
                type="password"
                label="Confirm password"
                value={confirmPassword}
                onChange={handleConfirmPasswordChange}
                onBlur={handleConfirmPasswordBlur}
                error={confirmPasswordError}
                autoComplete="new-password"
              />

              {/* Newsletter Checkbox Section */}
              <div
                className="checkboxSection flex items-start gap-2.5 my-3.5 p-1 -ml-1 cursor-pointer select-none rounded min-h-[32px]"
                onClick={() => setSubscribed(!subscribed)}
                role="checkbox"
                aria-checked={subscribed}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault()
                    setSubscribed(!subscribed)
                  }
                }}
              >
                <div
                  className={`w-[22px] h-[22px] min-w-[22px] min-h-[22px] rounded-[4px] border-[1.6px] flex-shrink-0 flex items-center justify-center transition-colors mt-0.5 ${
                    subscribed
                      ? 'bg-[#a888ff] border-[#a888ff] text-black'
                      : 'bg-white/[0.08] border-[#ced4da]/70 hover:border-[#ced4da]'
                  }`}
                >
                  {subscribed && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </div>
                <label
                  htmlFor="newsletter"
                  className="text-[14px] md:text-[16px] text-white/66 leading-relaxed cursor-pointer break-words select-none"
                >
                  Subscribe to our newsletter for exclusive giveaways and updates
                  on cool features that we add!
                </label>
              </div>

              {/* Continue Button */}
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-[52px] bg-[#a888ff] hover:bg-[#956fff] active:translate-y-[1px] text-black font-semibold text-base rounded-[4px] transition-all select-none shadow-sm cursor-pointer mb-6 flex items-center justify-center disabled:cursor-not-allowed disabled:opacity-70"
              >
                {loadingAction === 'email' ? (
                  <LoaderCircle className="w-5 h-5 animate-spin text-black" />
                ) : (
                  'Continue'
                )}
              </button>

              {/* Google Login Option matching /login page */}
              <div className="relative flex items-center justify-center mb-4 select-none">
                <div className="border-t border-white/10 w-full" />
                <span className="bg-[#17181c] px-3 text-xs text-white/40 uppercase tracking-wider font-semibold">
                  or
                </span>
                <div className="border-t border-white/10 w-full" />
              </div>

              <button
                type="button"
                onClick={handleGoogleSignup}
                disabled={isSubmitting}
                className="w-full h-[44px] bg-white/[0.08] hover:bg-white/[0.12] active:translate-y-[1px] border border-white/[0.16] text-white font-medium text-sm px-4 rounded-[4px] flex items-center justify-center gap-3 transition-colors cursor-pointer select-none mb-6 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {loadingAction === 'google' ? (
                  <LoaderCircle className="w-5 h-5 animate-spin text-white" />
                ) : (
                  <>
                    <svg className="w-4 h-4" viewBox="0 0 24 24">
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
                    <span>Log in with Google</span>
                  </>
                )}
              </button>

              {googleError && (
                <small className="text-[#e66868] text-xs -mt-4 mb-4 text-left select-none block font-normal">
                  {googleError}
                </small>
              )}
            </form>
          </div>

          {/* Footer Link */}
          <div className="belowCardContent w-full pt-4 border-t border-white/10 text-center text-sm text-white/66 select-none pb-2 min-[769px]:pb-0">
            <span>Already have an account? </span>
            <Link
              to="/login"
              className="text-[#a888ff] hover:underline font-semibold"
            >
              Log in here.
            </Link>
          </div>
        </div>
      </main>
    </div>
  )
}
