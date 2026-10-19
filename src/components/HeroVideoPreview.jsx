import React from 'react'

export default function HeroVideoPreview() {
  return (
    <section aria-label="Preview section" className="preview-container">
      <div className="preview w-full px-6 sm:px-12 md:px-16 sm:max-w-[640px] md:max-w-[768px] lg:max-w-[1024px] xl:max-w-[1280px] 2xl:max-w-[1536px]">
        <video
          controlsList="nodownload noremoteplayback"
          disablePictureInPicture
          controls
        >
          <source src="/assets/videos/hero_video.webm" type="video/webm" />
          <source src="/assets/videos/hero_video.mp4" type="video/mp4" />
        </video>
        <p className="body-2-copy vid-caption w-full text-center text-lg">
          Starting a session on Hyperbeam Watch Party
        </p>
      </div>
    </section>
  )
}
