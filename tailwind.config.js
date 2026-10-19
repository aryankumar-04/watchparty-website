/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    screens: {
      sm: '640px',
      md: '768px',
      lg: '1024px',
      xl: '1280px',
      '2xl': '1536px',
    },
    extend: {
      fontFamily: {
        plein: ['Plein', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        lato: ['Lato', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      colors: {
        'hb-bg': '#1a1a1a',
        'hb-notification': '#0c0d0f',
        'hb-card': '#303030',
        'hb-purple': '#a785fe',
        'hb-blue': '#56aff3',
        'hb-glass-dark': 'rgba(0, 0, 0, 0.5)',
        'hb-glass-white': 'rgba(255, 255, 255, 0.3)',
      },
      boxShadow: {
        'hb-btn': '0px 4px 4px rgba(0, 0, 0, 0.25)',
      },
      backgroundImage: {
        'hero-bg': "url('/assets/images/hero_bg_alt.png')",
        'main-overlay': 'linear-gradient(to bottom, #000c 0%, #000a 50%, #0008 100%)',
        'cta-gradient': 'linear-gradient(to top, rgba(139, 106, 246, 0.753), rgba(139, 106, 246, 0.44) 33%, rgba(139, 106, 246, 0.125) 66%, rgba(139, 106, 246, 0))',
      }
    },
  },
  plugins: [],
}
