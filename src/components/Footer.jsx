import React from 'react'
import { Link } from 'react-router-dom'

export default function Footer() {
  return (
    <footer className="footer">
      <div className="top-half">
        <div className="footer-content">
          <Link to="/" aria-label="Hyperbeam">
            <img src="/assets/images/wordmark.svg" alt="wordmark" />
          </Link>
          <div className="footer-links">
            <ul className="link-group">
              <li className="group-name">
                <h2>App</h2>
              </li>
              <li className="footer-link">
                <Link to="/login">Open in Browser</Link>
              </li>
              <li className="footer-link">
                <a href="/download/" id="dl-link">Download</a>
              </li>
              <li className="footer-link">
                <a href="https://hyperbeam.support" target="_blank" rel="noopener noreferrer">
                  Help Center
                </a>
              </li>
            </ul>
            <ul className="link-group">
              <li className="group-name">
                <h2>Company</h2>
              </li>
              <li className="footer-link">
                <a href="https://hyperbeam.support/about" target="_blank" rel="noopener noreferrer">
                  About
                </a>
              </li>
              <li className="footer-link">
                <a href="/blog/">Blog</a>
              </li>
              <li className="footer-link">
                <a href="https://hyperbeam.support/contact" target="_blank" rel="noopener noreferrer">
                  Contact
                </a>
              </li>
            </ul>
            <ul className="link-group">
              <li className="group-name">
                <h2>Policies</h2>
              </li>
              <li className="footer-link">
                <a href="/terms/">Terms of Service</a>
              </li>
              <li className="footer-link">
                <a href="/privacy/">Privacy</a>
              </li>
              <li className="footer-link">
                <a href="/dmca/">Copyright</a>
              </li>
            </ul>
          </div>
        </div>
        <div className="api-card">
          <p className="api-callout">Are you a developer?</p>
          <a href="https://hyperbeam.dev" target="_blank" rel="noopener noreferrer">
            <div className="button primary" role="button">
              Explore the Hyperbeam API
            </div>
          </a>
        </div>
      </div>
      <div className="bottom-half">
        <span className="copyright">© 2022 Hyperbeam, Inc.</span>
        <div className="social-icons">
          <a
            href="https://discord.gg/hyperbeam"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Discord"
          >
            <div className="icon">
              <img src="/assets/icons/social-discord.svg" alt="Discord" />
            </div>
          </a>
          <a
            href="https://twitter.com/hyperbeamapp"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Twitter"
          >
            <div className="icon">
              <img src="/assets/icons/social-twitter.svg" alt="Twitter" />
            </div>
          </a>
          <a
            href="https://www.reddit.com/r/Hyperbeam/"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Reddit"
          >
            <div className="icon">
              <img src="/assets/icons/social-reddit.svg" alt="Reddit" />
            </div>
          </a>
          <a
            href="https://www.facebook.com/hyperbeamapp/"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Facebook"
          >
            <div className="icon">
              <img src="/assets/icons/social-facebook.svg" alt="Facebook" />
            </div>
          </a>
          <a
            href="https://www.instagram.com/hyperbeamapp/"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Instagram"
          >
            <div className="icon">
              <img src="/assets/icons/social-instagram.svg" alt="Instagram" />
            </div>
          </a>
        </div>
      </div>
    </footer>
  )
}
