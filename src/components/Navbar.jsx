import React from 'react'
import { Link } from 'react-router-dom'

export default function Navbar() {
  return (
    <nav className="navigation p-6 md:h-24 lg:px-16">
      <Link to="/" aria-label="Hyperbeam">
        <img src="/assets/images/wordmark.svg" alt="Hyperbeam logo" className="h-10 sm:h-12 w-auto" />
      </Link>
      <ul>
        <li className="hidden sm:block">
          <a href="/download/" aria-label="Download Hyperbeam" id="dl-link">
            <div className="button secondary hidden sm:block" role="button">
              Download
            </div>
          </a>
        </li>
        <li className="hidden sm:block">
          <Link to="/login" aria-label="Get started">
            <div className="button primary hidden sm:block" role="button">
              Get started
            </div>
          </Link>
        </li>
      </ul>
    </nav>
  )
}
