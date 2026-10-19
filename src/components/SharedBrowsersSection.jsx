import React from 'react'

export default function SharedBrowsersSection() {
  return (
    <section aria-label="Shared browsing explanation" className="btf-section">
      <div className="shared-browsers p-6 sm:p-12 md:p-16 lg:px-24 xl:px-32">
        <div className="about items-start text-left md:items-center md:text-center">
          <h2 className="heading-2">Explore the web in perfect sync</h2>
          <p className="body-1-copy">
            Hyperbeam Watch Party lets you share a multiplayer web browser with everyone in your (virtual) room. The result is a completely hassle-free watch party experience where you can visit almost any website and pass control of the browser to anyone.
          </p>
        </div>
        <div className="image-container previews gap-8 sm:gap-12">
          <img
            src="/assets/images/perfect_sync_left_desktoponly.png"
            id="ps-left"
            className="h-full lg:h-2/3"
            alt="Perfect sync left mockup"
          />
          <video
            controlsList="nodownload nofullscreen noremoteplayback"
            disablePictureInPicture
            autoPlay
            loop
            muted
            playsInline
          >
            <source src="/assets/videos/sharedbrowsing.webm" type="video/webm" />
            <source src="/assets/videos/sharedbrowsing.mp4" type="video/mp4" />
          </video>
          <img
            src="/assets/images/perfect_sync_right.png"
            id="ps-right"
            className="h-full lg:h-2/3"
            alt="Perfect sync right mockup"
          />
        </div>
      </div>
    </section>
  )
}
