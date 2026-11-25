/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        dark: {
          950: '#050506',
          900: '#09090b',
          800: '#18181b',
          700: '#1f1f23',
          600: '#27272a',
          500: '#3f3f46',
          400: '#52525b',
          300: '#71717a',
          200: '#a1a1aa',
          100: '#d4d4d8',
          50: '#fafafa',
        },
        accent: {
          DEFAULT: '#f97316',
          hover: '#ea580c',
          light: '#fb923c',
          subtle: 'rgba(249, 115, 22, 0.08)',
          glow: 'rgba(249, 115, 22, 0.25)',
        },
        cyan: {
          DEFAULT: '#00c1ce',
          glow: 'rgba(0, 193, 206, 0.2)',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      boxShadow: {
        'glow-sm': '0 0 15px -3px rgba(249, 115, 22, 0.2)',
        'glow-md': '0 0 30px -5px rgba(249, 115, 22, 0.25)',
        'glow-lg': '0 0 50px -10px rgba(249, 115, 22, 0.3)',
        'glow-cyan': '0 0 25px -5px rgba(0, 193, 206, 0.25)',
        'dark-sm': '0 2px 8px -2px rgba(0, 0, 0, 0.4)',
        'dark-md': '0 10px 25px -5px rgba(0, 0, 0, 0.5), 0 8px 10px -6px rgba(0, 0, 0, 0.3)',
        'dark-lg': '0 20px 40px -10px rgba(0, 0, 0, 0.6)',
      },
      animation: {
        'float': 'float 6s ease-in-out infinite',
        'float-slow': 'float 8s ease-in-out infinite',
        'pulse-glow': 'pulseGlow 3s ease-in-out infinite',
      },
    },
  },
  plugins: [],
}
