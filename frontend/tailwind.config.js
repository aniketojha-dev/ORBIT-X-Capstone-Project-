/** @type {import('tailwindcss').Config} */
const c = (name) => `rgb(var(--rgb-${name}) / <alpha-value>)`

export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        root: c('bg-root'),
        base: c('bg-base'),
        panel: c('bg-panel'),
        elevated: c('bg-elevated'),
        hover: c('bg-hover'),
        active: c('bg-active'),
        inset: c('bg-inset'),
        border: {
          // Glass edges: translucent by default, usable with opacity modifiers.
          DEFAULT: 'rgb(var(--rgb-border) / 0.12)',
          strong: 'rgb(var(--rgb-border-strong) / 0.22)',
          focus: c('border-focus'),
        },
        ink: {
          DEFAULT: c('text-primary'),
          secondary: c('text-secondary'),
          muted: c('text-muted'),
          inverse: c('text-inverse'),
        },
        muted: c('text-muted'),
        primary: {
          DEFAULT: c('primary'),
          hover: c('primary-hover'),
          soft: c('primary-soft'),
          contrast: c('primary-contrast'),
        },
        secondary: {
          DEFAULT: c('secondary'),
          hover: c('secondary-hover'),
          soft: c('secondary-soft'),
        },
        violet: c('violet'),
        success: { DEFAULT: c('success'), soft: c('success-soft') },
        warning: { DEFAULT: c('warning'), soft: c('warning-soft') },
        danger: { DEFAULT: c('danger'), soft: c('danger-soft') },
        info: { DEFAULT: c('info'), soft: c('info-soft') },
      },
      fontFamily: {
        sans: 'var(--font-sans)',
        mono: 'var(--font-mono)',
      },
      borderRadius: {
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        xl: 'var(--radius-xl)',
      },
      boxShadow: {
        sm: 'var(--shadow-sm)',
        md: 'var(--shadow-md)',
        lg: 'var(--shadow-lg)',
        focus: 'var(--shadow-focus)',
        glow: 'var(--shadow-glow)',
        'neu': 'var(--neu-raised)',
        'neu-sm': 'var(--neu-raised-sm)',
        'neu-in': 'var(--neu-pressed)',
        'neu-in-sm': 'var(--neu-pressed-sm)',
        glass: 'var(--glass-shadow)',
      },
      maxWidth: {
        '8xl': '90rem',
      },
    },
  },
  plugins: [],
}
