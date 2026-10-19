import React, { useState } from 'react'

const testimonials = [
  {
    name: "Kye",
    title: "Really chilled and relaxing platform",
    summary: "I use Hyperbeam quite frequently where I host many events or movie nights with friends / community members, and the platform has never let me down. The staff are always helpful, polite and respond as soon as they can.\nWould recommend to others 100%!",
    avatar: "/assets/icons/kye.png"
  },
  {
    name: "Jay Greene",
    title: "Excellent Program",
    summary: "Hyperbeam is a really great program! It is an excellent way to connect with some friends over shared experiences. It has been pretty stable in the year or so I have been using it, and the staff is incredibly receptive to any issues that may arise and cares about listening to its userbase. It is incredibly friendly as a whole and I highly recommend it if you have any interest in watching films/television or anything of the like with friends!",
    avatar: "/assets/icons/jay_greene.png"
  },
  {
    name: "Shane Fernandes",
    title: "#1 Platform",
    summary: "Hyperbeam is honestly the best platform I came across after looking at so many others. It was Tutturu when I discovered it. Its simple to use, it has a familiar and comfortable feel to it because of the layout and color, and it offers a lot to its community.",
    avatar: null
  },
  {
    name: "Reese Pepper",
    title: "Fills a niche i needed filled.",
    summary: "I've been following the development of Hyperbeam since sometime close to its initial release. I've been in long distance relationships for the majority of the past 8 years, and a way i'd often spend time with my loved ones was through shared desktops. When my previous preferred service was shut down a few years back, nothing else quite matched the experience. Hyperbeam's team has been consistently receptive to feedback and quick to respond when me or my friends and partners have had technical issues. It's difficult to ask more from a company than an attentive team passionate about what they do. I use the website weekly, if not sometimes daily, as it allows me to stay close with my friends halfway across the world.",
    avatar: null
  },
  {
    name: "UniSoul",
    title: "Hyperbeam the love of my life",
    summary: "I have friends in the UK and I'm in america so it's really hard to watch tvs/ movies with them considering we all have really bad pcs, Hyperbeam solved our problems with long distance friendships with the ability to access one tab with everybody able to control it. I had a hard time finding a website that suited my needs and Hyperbeam fit it perfectly! I can now watch animes/movies with my homies thanks to this trusty website!",
    avatar: null
  }
]

export default function ReviewsSection() {
  const [currentIndex, setCurrentIndex] = useState(() =>
    Math.floor(Math.random() * testimonials.length)
  )

  const handlePrev = (e) => {
    if (e) e.preventDefault()
    setCurrentIndex((prev) => (prev - 1 < 0 ? testimonials.length - 1 : prev - 1))
  }

  const handleNext = (e) => {
    if (e) e.preventDefault()
    setCurrentIndex((prev) => (prev + 1 > testimonials.length - 1 ? 0 : prev + 1))
  }

  const current = testimonials[currentIndex]

  return (
    <section aria-label="Trustpilot reviews" className="btf-section">
      <div className="reviews bg-[#303030] p-6 justify-center gap-4 sm:bg-transparent sm:justify-between sm:p-12 md:p-16 sm:gap-8 md:gap-16">
        <div
          className="review-btn order-2 w-24 h-12 rounded-full mx-4 sm:order-1 sm:w-16 sm:h-16 sm:mx-0"
          role="button"
          id="prev-review"
          aria-label="Previous review"
          tabIndex={0}
          onClick={handlePrev}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') handlePrev(e)
          }}
        >
          <img src="/assets/icons/chevron-left.svg" alt="Left arrow" />
        </div>

        <div className="review-content order-1 w-full max-h-[384px] bg-[#303030] p-4 sm:order-2 sm:w-auto sm:max-w-[20rem] md:max-w-[24rem] lg:max-w-[28rem] xl:max-w-[32rem] 2xl:max-w-[36rem] sm:min-h-[400px] sm:max-h-fit sm:py-12">
          <div className="review-rating">
            <img src="/assets/images/rating.svg" alt="5-star Trustpilot rating" className="h-10 sm:h-12 w-auto mb-6" />
          </div>
          <h2 className="review-title">"{current.title}"</h2>
          <div className="review-author-info">
            <div className="review-avatar-container">
              {current.avatar ? (
                <img
                  src={current.avatar}
                  alt="Reviewer avatar"
                  id="review-avatar"
                />
              ) : (
                <p id="review-avatar-initials">{current.name.slice(0, 2)}</p>
              )}
            </div>
            <span className="review-author">{current.name}</span>
          </div>
          <p className="review-description">"{current.summary}"</p>
        </div>

        <div
          className="review-btn order-3 w-24 h-12 rounded-full mx-4 sm:order-3 sm:w-16 sm:h-16 sm:mx-0"
          role="button"
          id="next-review"
          aria-label="Next review"
          tabIndex={0}
          onClick={handleNext}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') handleNext(e)
          }}
        >
          <img src="/assets/icons/chevron-right.svg" alt="Right arrow" />
        </div>
      </div>
    </section>
  )
}
