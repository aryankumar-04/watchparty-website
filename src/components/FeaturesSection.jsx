import React, { useState } from 'react'

const features = [
  {
    title: "Create website and video playlists",
    image: "/assets/images/features/playlist.png"
  },
  {
    title: "Pass around control with a click",
    image: "/assets/images/features/control-passing.png"
  },
  {
    title: "Save your favorite sites",
    image: "/assets/images/features/save-states.png"
  },
  {
    title: "Continue where you left off",
    image: "/assets/images/features/continue-session.png"
  },
  {
    title: "Chat with emojis and GIFs",
    image: "/assets/images/features/text-chat.png"
  },
  {
    title: "Audio and video calling",
    image: "/assets/images/features/audio-video-chat.png"
  },
  {
    title: "Private rooms",
    image: "/assets/images/features/room-cards.png"
  },
  {
    title: "Custom invite links",
    image: "/assets/images/features/vanity-urls.png"
  }
]

export default function FeaturesSection() {
  const [activeFeature, setActiveFeature] = useState(0)

  return (
    <section aria-label="Feature showcase" className="btf-section">
      <div className="section-content img-left features p-6 sm:p-12 md:p-16 lg:px-24 xl:px-32 flex flex-col items-center lg:flex-row">
        <div className="image-container">
          <img
            src={features[activeFeature].image}
            alt="Feature image"
            id="feature-img"
          />
        </div>
        <div className="section-details text-left">
          <h2>Has everything you need</h2>
          <ul className="feature-list w-full sm:w-auto" id="feature-list">
            {features.map((feature, idx) => (
              <li
                key={idx}
                className={`feature-item ${activeFeature === idx ? 'active' : ''}`}
                id={`feature-item-${idx}`}
                role="tab"
                aria-selected={activeFeature === idx}
                tabIndex={0}
                onClick={() => setActiveFeature(idx)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setActiveFeature(idx)
                  }
                }}
              >
                {feature.title}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
