import React from 'react'

export default function InfoStats() {
  return (
    <section aria-label="Additional information" className="info-container">
      <div className="info">
        <div className="info-card">
          <p className="info-title">Backed by</p>
          <img
            src="/assets/images/ycombinator.svg"
            alt="ycombinator"
            className="info-detail"
          />
        </div>
        <div className="info-card">
          <p className="info-title">Hours streamed last month</p>
          <p className="info-detail">Over 1 Million</p>
        </div>
        <div className="info-card">
          <p className="info-title">Trustpilot score</p>
          <img
            src="/assets/images/trustpilot.svg"
            alt="trustpilot"
            className="info-detail"
          />
        </div>
      </div>
    </section>
  )
}
