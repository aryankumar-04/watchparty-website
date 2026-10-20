import React, { useEffect } from 'react'
import Navbar from '../components/Navbar'
import HeroSection from '../components/HeroSection'
import HeroVideoPreview from '../components/HeroVideoPreview'
import InfoStats from '../components/InfoStats'
import SharedBrowsersSection from '../components/SharedBrowsersSection'
import ScreenshareComparisonSection from '../components/ScreenshareComparisonSection'
import ReviewsSection from '../components/ReviewsSection'
import FeaturesSection from '../components/FeaturesSection'
import VaporizeDistanceCTA from '../components/VaporizeDistanceCTA'
import Footer from '../components/Footer'

export default function LandingPage() {
  useEffect(() => {
    let deferredPrompt
    const handleBeforeInstall = (e) => {
      e.preventDefault()
      deferredPrompt = e
    }
    window.addEventListener('beforeinstallprompt', handleBeforeInstall)

    const dlLinks = document.querySelectorAll('#dl-link')
    if (navigator.userAgent.includes('Android')) {
      dlLinks.forEach((el) => {
        el.setAttribute('href', '#')
        el.onclick = (e) => {
          e.preventDefault()
          if (deferredPrompt && deferredPrompt.prompt) {
            deferredPrompt.prompt()
          }
        }
      })
    } else if (navigator.userAgent.includes('Mac') && 'ontouchend' in document) {
      dlLinks.forEach((el) => {
        el.setAttribute('href', '/login')
      })
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
    }
  }, [])

  return (
    <div className="relative isolate min-h-screen text-white flex flex-col w-full">
      <div
        aria-hidden="true"
        className="fixed inset-0 -z-10 bg-[url('/assets/design/bg.png')] bg-cover bg-center bg-no-repeat"
      />
      <main className="main">
        <Navbar />
        <HeroSection />
        <HeroVideoPreview />
        <InfoStats />
        <SharedBrowsersSection />
        <ScreenshareComparisonSection />
        <ReviewsSection />
        <FeaturesSection />
        <VaporizeDistanceCTA />
      </main>
      <Footer />
    </div>
  )
}
