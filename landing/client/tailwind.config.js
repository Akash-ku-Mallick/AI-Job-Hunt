/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        bronze: {
          50: 'var(--color-light-bronze-50, #faf1eb)',
          100: 'var(--color-light-bronze-100, #f4e2d7)',
          200: 'var(--color-light-bronze-200, #eac5ae)',
          300: 'var(--color-light-bronze-300, #dfa886)',
          400: 'var(--color-light-bronze-400, #d48b5e)',
          500: 'var(--color-light-bronze-500, #c96e36)',
          600: 'var(--color-light-bronze-600, #a1582b)',
          700: 'var(--color-light-bronze-700, #794220)',
          800: 'var(--color-light-bronze-800, #512c15)',
          900: 'var(--color-light-bronze-900, #28160b)',
          950: 'var(--color-light-bronze-950, #1c0f07)',
        },
        nature: {
          forest: 'var(--color-light-bronze-900, #28160b)',
          canopy: 'var(--color-light-bronze-500, #c96e36)',
          sage: 'var(--color-light-bronze-300, #dfa886)',
          flora: 'var(--color-light-bronze-400, #d48b5e)',
          darkest: 'var(--color-light-bronze-50, #faf1eb)',
          surface: 'rgba(244, 226, 215, 0.75)',
          border: 'rgba(212, 139, 94, 0.25)',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      boxShadow: {
        'bronze-sm': '0 2px 8px -2px rgba(81, 44, 21, 0.08)',
        'bronze-md': '0 10px 25px -5px rgba(81, 44, 21, 0.12), 0 8px 10px -6px rgba(81, 44, 21, 0.08)',
        'bronze-lg': '0 20px 30px -10px rgba(81, 44, 21, 0.16)',
        'glow-bronze': '0 0 25px -5px rgba(201, 110, 54, 0.35)',
      },
    },
  },
  plugins: [],
}
