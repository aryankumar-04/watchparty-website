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
        'hb-bg': 'var(--hb-bg-300)',
        'hb-bg-100': 'var(--hb-bg-100)',
        'hb-bg-100-lighten': 'var(--hb-bg-100-lighten)',
        'hb-bg-100-darken': 'var(--hb-bg-100-darken)',
        'hb-bg-200': 'var(--hb-bg-200)',
        'hb-bg-200-lighten': 'var(--hb-bg-200-lighten)',
        'hb-bg-200-darken': 'var(--hb-bg-200-darken)',
        'hb-bg-300': 'var(--hb-bg-300)',
        'hb-bg-300-lighten': 'var(--hb-bg-300-lighten)',
        'hb-bg-300-darken': 'var(--hb-bg-300-darken)',
        'hb-notification': '#0c0d0f',
        'hb-card': 'var(--hb-bg-100)',
        'hb-purple': 'var(--hb-purple)',
        'hb-purple-lighten': 'var(--hb-purple-lighten)',
        'hb-purple-darken': 'var(--hb-purple-darken)',
        'hb-blue': 'var(--hb-blue)',
        'hb-red': 'var(--hb-red)',
        'hb-yellow': 'var(--hb-yellow)',
        'hb-green': 'var(--hb-green)',
        'hb-primary': 'var(--hb-on-bg-primary)',
        'hb-secondary': 'var(--hb-on-bg-secondary)',
        'hb-tertiary': 'var(--hb-on-bg-tertiary)',
        'hb-screen': 'var(--hb-bg-screen)',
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
