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
          850: '#111114',
          800: '#18181b',
          700: '#202024',
          600: '#27272a',
          500: '#3f3f46',
          400: '#52525b',
          300: '#85858b',
          200: '#a1a1aa',
          100: '#d4d4d8',
          50: '#fafafa',
        },
        accent: {
          DEFAULT: '#f97316',
          hover: '#ea580c',
          light: '#fb923c',
          subtle: 'rgba(249, 115, 22, 0.08)',
        },
        cyan: {
          DEFAULT: '#00c1ce',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        'dark-sm': '0 1px 2px rgba(0, 0, 0, 0.45)',
        'dark-md': '0 10px 24px -6px rgba(0, 0, 0, 0.55)',
        'dark-lg': '0 20px 40px -12px rgba(0, 0, 0, 0.65)',
      },
    },
  },
  plugins: [],
}
