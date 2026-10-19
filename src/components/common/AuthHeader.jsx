import React from 'react'
import { Link } from 'react-router-dom'

export default function AuthHeader() {
  return (
    <header className="w-full border-b border-white/10 h-[68px] md:h-[76px] px-5 md:px-6 flex items-center bg-[#17181c] select-none flex-shrink-0">
      <Link to="/" className="flex items-center gap-2 hover:opacity-85 transition-opacity">
        <img
          src="/assets/icons/favicon.svg"
          alt="Hyperbeam Logo"
          className="w-7 h-7"
        />
        <span className="font-plein font-bold text-lg tracking-wider text-white uppercase">
          HYPERBEAM
        </span>
      </Link>
    </header>
  )
}
