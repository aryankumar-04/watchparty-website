import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AuthHeader from '../components/common/AuthHeader'
import CustomDropdown from '../components/common/CustomDropdown'

export default function SignupStep1() {
  const navigate = useNavigate()

  // Form State - initially neutral, NO errors on page load
  const [month, setMonth] = useState('')
  const [day, setDay] = useState('')
  const [year, setYear] = useState('')
  const [monthError, setMonthError] = useState(false)
  const [dayError, setDayError] = useState(false)
  const [yearError, setYearError] = useState(false)
  const [formError, setFormError] = useState('')

  const months = [
    { value: '1', label: 'January' },
    { value: '2', label: 'February' },
    { value: '3', label: 'March' },
    { value: '4', label: 'April' },
    { value: '5', label: 'May' },
    { value: '6', label: 'June' },
    { value: '7', label: 'July' },
    { value: '8', label: 'August' },
    { value: '9', label: 'September' },
    { value: '10', label: 'October' },
    { value: '11', label: 'November' },
    { value: '12', label: 'December' },
  ]

  const days = Array.from({ length: 31 }, (_, i) => ({
    value: String(i + 1),
    label: String(i + 1),
  }))

  const currentYear = new Date().getFullYear()
  const years = Array.from({ length: 100 }, (_, i) => ({
    value: String(currentYear - i),
    label: String(currentYear - i),
  }))

  // Handlers with instant error clearing
  const handleMonthChange = (val) => {
    setMonth(val)
    if (monthError) setMonthError(false)
    if (formError && day && year) setFormError('')
  }

  const handleDayChange = (val) => {
    setDay(val)
    if (dayError) setDayError(false)
    if (formError && month && year) setFormError('')
  }

  const handleYearChange = (val) => {
    setYear(val)
    if (yearError) setYearError(false)
    if (formError && month && day) setFormError('')
  }

  // Validation function
  const validateDOB = () => {
    const isMonthMissing = !month
    const isDayMissing = !day
    const isYearMissing = !year

    setMonthError(isMonthMissing)
    setDayError(isDayMissing)
    setYearError(isYearMissing)

    if (isMonthMissing || isDayMissing || isYearMissing) {
      setFormError('Please select your date of birth')
      return false
    }

    setFormError('')
    return true
  }

  const handleContinue = (e) => {
    e.preventDefault()
    if (validateDOB()) {
      const formattedMonth = String(month).padStart(2, '0')
      const formattedDay = String(day).padStart(2, '0')
      const dob = `${year}-${formattedMonth}-${formattedDay}`
      sessionStorage.setItem('signup_dob', dob)
      navigate('/signup/step-2')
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
                Create an account
              </h1>
              <h2 className="text-[16px] md:text-[20px] font-semibold text-white/66">
                What is your date of birth?
              </h2>
            </div>

            {/* Form */}
            <form onSubmit={handleContinue} noValidate className="w-full flex flex-col">
              {/* Dropdowns layout: 1 row on Desktop/Tablet (>576px), Month on row 1 and Day/Year on row 2 on Mobile (<=576px) */}
              <div className="grid grid-cols-2 min-[577px]:flex gap-3 mb-4 w-full">
                <CustomDropdown
                  id="dob-month"
                  label="Month"
                  options={months}
                  value={month}
                  onChange={handleMonthChange}
                  error={monthError}
                  className="col-span-2 min-[577px]:flex-[1.8] min-w-0"
                />
                <CustomDropdown
                  id="dob-day"
                  label="Day"
                  options={days}
                  value={day}
                  onChange={handleDayChange}
                  error={dayError}
                  className="col-span-1 min-[577px]:flex-1 min-w-0"
                />
                <CustomDropdown
                  id="dob-year"
                  label="Year"
                  options={years}
                  value={year}
                  onChange={handleYearChange}
                  error={yearError}
                  className="col-span-1 min-[577px]:flex-[1.1] min-w-0"
                />
              </div>

              {formError && (
                <small className="text-[#e66868] text-xs -mt-2 mb-4 text-left select-none block font-normal">
                  {formError}
                </small>
              )}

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
