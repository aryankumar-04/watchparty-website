import React from 'react'
import { Link } from 'react-router-dom'

export default function HeroSection() {
  return (
    <div className="hero h-[600px] p-6 items-start text-left sm:items-center sm:text-center sm:p-12 md:p-16 lg:px-24 xl:px-32">
      <h1 className="heading-1 text-4xl md:text-[2.75rem] lg:text-[3.75rem] mb-8 max-w-[42rem]">
        Browse the web and <span className="text-hb-purple">watch together online</span>
      </h1>
      <p className="body-1-copy max-w-[65ch]">
        Enjoy movie night online with your long-distance partner, start a watch party with good buddies, or hang out and binge anime with your best friend.
      </p>
      <Link to="/login" className="mt-6">
        <div className="button cta text-lg sm:text-xl lg:text-[1.375rem]" role="button">
          Get started
        </div>
      </Link>
    </div>
  )
}
