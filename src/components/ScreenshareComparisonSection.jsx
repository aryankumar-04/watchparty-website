import React from 'react'

export default function ScreenshareComparisonSection() {
  return (
    <section aria-label="Screenshare comparison" className="btf-section">
      {/* Row 1 */}
      <div className="section-content img-left flex-col md:flex-row p-6 sm:p-12 md:p-16 lg:px-24 xl:px-32 md:gap-8 lg:gap-24">
        <div className="image-container">
          <img
            src="/assets/images/screenshare_goodbye.png"
            id="screenshare-left"
            alt="Say goodbye to screenshare"
          />
          <video
            controlsList="nodownload nofullscreen noremoteplayback"
            disablePictureInPicture
            autoPlay
            loop
            muted
            playsInline
          >
            <source src="/assets/videos/screenshare.webm" type="video/webm" />
            <source src="/assets/videos/screenshare.mp4" type="video/mp4" />
          </video>
        </div>
        <div className="section-details text-center md:text-left md:my-0">
          <h2>Say goodbye to screenshare</h2>
          <p>
            Hyperbeam Watch Party's multiplayer web browsers take watch parties to the next level. Because they run on our own servers, you don't need an amazing internet connection to enjoy high quality streams in sync.
          </p>
        </div>
      </div>

      {/* Row 2 */}
      <div className="section-content img-right flex-col-reverse md:flex-row p-6 sm:p-12 md:p-16 lg:px-24 xl:px-32 md:gap-8 lg:gap-24">
        <div className="section-details text-center md:text-left md:my-0">
          <h2>Everyone can participate</h2>
          <p>
            Pass around control and collaborate effortlessly. Hyperbeam Watch Party's multiplayer browsers are designed to be as simple to use as your standard web browser.
          </p>
        </div>
        <div className="image-container">
          <video
            controlsList="nodownload nofullscreen noremoteplayback"
            disablePictureInPicture
            autoPlay
            loop
            muted
            playsInline
          >
            <source src="/assets/videos/hub.webm" type="video/webm" />
            <source src="/assets/videos/hub.mp4" type="video/mp4" />
          </video>
          <img
            src="/assets/images/everyone_participate.png"
            id="everyone-participate"
            alt="Everyone can participate"
          />
        </div>
      </div>
    </section>
  )
}
