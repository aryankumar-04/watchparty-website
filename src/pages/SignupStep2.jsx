import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AuthHeader from '../components/common/AuthHeader'
import FloatInput from '../components/common/FloatInput'
import { Check } from 'lucide-react'

export default function SignupStep2() {
  const navigate = useNavigate()

  // Form State - initially neutral, NO errors on page load
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [subscribed, setSubscribed] = useState(false)
  const [emailError, setEmailError] = useState('')
  const [passwordError, setPasswordError] = useState('')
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
  const handleSubmit = (e) => {
    e.preventDefault()
    setTouched({ email: true, password: true })

    const eErr = validateEmail(email)
    const pErr = validatePassword(password)

    setEmailError(eErr)
    setPasswordError(pErr)

    if (!eErr && !pErr) {
      navigate('/rooms')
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
                className="w-full h-[52px] bg-[#a888ff] hover:bg-[#956fff] active:translate-y-[1px] text-black font-semibold text-base rounded-[4px] transition-all select-none shadow-sm cursor-pointer mb-6 flex items-center justify-center"
              >
                Continue
              </button>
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
