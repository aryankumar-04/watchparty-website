import React from 'react'
import { Link } from 'react-router-dom'

export default function VaporizeDistanceCTA() {
  return (
    <section aria-label="Conclusion" className="btf-section cta-section mt-24 py-24 items-start text-left sm:items-center sm:text-center sm:mt-48 sm:py-32 md:mt-72 md:py-48">
      <div className="images">
        <img
          src="/assets/images/bottom_cta_layer4.png"
          id="cta-layer-4"
          alt=""
        />
        <img
          src="/assets/images/bottom_cta_layer3.png"
          id="cta-layer-3"
          alt=""
        />
        <img
          src="/assets/images/bottom_cta_layer2.png"
          id="cta-layer-2"
          alt=""
        />
        <img
          src="/assets/images/bottom_cta_layer1.png"
          id="cta-layer-1"
          alt=""
        />
      </div>
      <h2 className="relative z-50">Vaporize the distance</h2>
      <p className="relative z-50">
        Hyperbeam Watch Party helps you stay close, even when you’re apart. Try it for free!
      </p>
      <div className="button cta relative z-10" role="button">
        <Link to="/login" aria-label="Open in browser">
          Get started
        </Link>
      </div>
    </section>
  )
}
