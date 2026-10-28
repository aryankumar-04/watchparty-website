import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { LoaderCircle } from 'lucide-react'
import AuthHeader from '../components/common/AuthHeader'
import FloatInput from '../components/common/FloatInput'
import { loginWithEmail, loginWithGoogle, getAuthErrorMessage } from '../services/authService'

export default function Login() {
  const navigate = useNavigate()

  // Form State - initially neutral, NO errors on page load
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [emailError, setEmailError] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [googleError, setGoogleError] = useState('')
  const [loadingAction, setLoadingAction] = useState(null)
  const isSubmitting = loadingAction !== null
  const [touched, setTouched] = useState({ email: false, password: false })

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

  // Form Submission Handler
  const handleSubmit = async (e) => {
    e.preventDefault()
    if (loadingAction) return

    setTouched({ email: true, password: true })
    setGoogleError('')

    const eErr = validateEmail(email)
    const pErr = validatePassword(password)

    setEmailError(eErr)
    setPasswordError(pErr)

    if (!eErr && !pErr) {
      setLoadingAction('email')
      try {
        await loginWithEmail(email, password)
        navigate('/room')
      } catch (err) {
        const message = getAuthErrorMessage(err)
        if (message) {
          setPasswordError(message)
        }
      } finally {
        setLoadingAction(null)
      }
    }
  }

  const handleGoogleLogin = async () => {
    if (loadingAction) return
    setLoadingAction('google')
    setGoogleError('')
    setEmailError('')
    setPasswordError('')

    try {
      await loginWithGoogle()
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
              <h1 className="font-plein font-bold text-[22px] md:text-[28px] text-white leading-tight mb-2">
                Log in
              </h1>
              <h2 className="text-[16px] md:text-[20px] font-semibold text-white/66">
                Welcome back!
              </h2>
            </div>

            {/* Form */}
            <form onSubmit={handleSubmit} noValidate className="w-full flex flex-col">
              <FloatInput
                id="login-email"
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
                id="login-password"
                type="password"
                label="Password"
                value={password}
                onChange={handlePasswordChange}
                onBlur={handlePasswordBlur}
                error={passwordError}
                autoComplete="current-password"
              />

              {/* Actions Row */}
              <div className="flex items-center justify-between w-full h-[56px] mt-2 mb-4">
                <a
                  href="#forgot-password"
                  onClick={(e) => {
                    e.preventDefault()
                    setGoogleError('')
                  }}
                  className="h-[44px] flex items-center text-[#a888ff] hover:underline text-sm md:text-base font-semibold select-none cursor-pointer"
                >
                  Forgot password?
                </a>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-[74.16px] min-w-[74.16px] h-[44px] bg-[#a888ff] hover:bg-[#956fff] active:translate-y-[1px] text-black font-semibold text-base px-[16px] py-0 rounded-[4px] flex items-center justify-center transition-all select-none shadow-sm cursor-pointer disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {loadingAction === 'email' ? (
                    <LoaderCircle className="w-5 h-5 animate-spin text-black" />
                  ) : (
                    'Log in'
                  )}
                </button>
              </div>

              {/* Google Login Option */}
              <div className="relative flex items-center justify-center mb-4">
                <div className="border-t border-white/10 w-full" />
                <span className="bg-[#17181c] px-3 text-xs text-white/40 uppercase tracking-wider font-semibold">
                  or
                </span>
                <div className="border-t border-white/10 w-full" />
              </div>

              <button
                type="button"
                onClick={handleGoogleLogin}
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
            <span>New to Hyperbeam? </span>
            <Link
              to="/signup"
              onClick={() => setGoogleError('')}
              className="text-[#a888ff] hover:underline font-semibold"
            >
              Create an account.
            </Link>
          </div>
        </div>
      </main>
    </div>
  )
}
