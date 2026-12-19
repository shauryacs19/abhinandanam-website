import type { Config } from 'tailwindcss';

// Colours come from CSS variables in app/globals.css ("light, airy & navy" theme).
// Names are historical: cream = page background, ink = text, gold = navy CTA/hairlines, brass = navy accent.
const c = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './data/**/*.ts', './lib/**/*.ts'],
  theme: {
    // "Desktop" (lg) starts at tablet width, so narrower windows keep the desktop arrangement and just
    // scale down (fluid root font in globals.css) instead of re-flowing (client, 2026-10-30).
    // Phones (< 768px) still get the stacked layout.
    screens: { sm: '640px', md: '768px', lg: '768px', xl: '1280px', '2xl': '1536px' },
    extend: {
      colors: {
        cream: c('cream'),
        sand: c('sand'),
        brass: { DEFAULT: c('brass'), deep: c('brass-deep') },
        teal: { DEFAULT: c('teal'), dark: c('teal-dark') },
        deep: c('deep'),
        ink: c('ink'),
        muted: c('muted'),
        gold: c('gold-line'),
        earth: c('earth'),
        paper: c('paper'),
        charcoal: '#0C182E',
        ivory: '#F4F6FA',
      },
      fontFamily: {
        serif: ['var(--font-serif)', 'system-ui', 'sans-serif'],
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
      },
      maxWidth: { content: '1360px' },
      borderRadius: { arch: '999px 999px 0 0' },
      boxShadow: {
        card: '0 1px 2px rgb(14 22 38 / 0.05), 0 10px 30px -14px rgb(14 22 38 / 0.18)',
        lift: '0 2px 4px rgb(14 22 38 / 0.06), 0 22px 48px -20px rgb(14 22 38 / 0.3)',
      },
    },
  },
  plugins: [],
};

export default config;
