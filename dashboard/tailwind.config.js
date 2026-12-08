/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // "Ultraviolet": violet-tinted blacks, a violet→magenta brand, acid-lime for
        // everything live/healthy, coral for danger. Neutrals are tinted to match.
        ink: {
          950: '#06050d',
          900: '#0b0a16',
          850: '#100e1d',
          800: '#161327',
          700: '#201c36',
          600: '#2f2a4b',
          500: '#453e6b',
        },
        slate: {
          50: '#f7f6fc',
          100: '#eeedf8',
          200: '#dcdaec',
          300: '#bebcd6',
          400: '#9694b4',
          500: '#716f90',
          600: '#55536f',
          700: '#3c3a54',
          800: '#272639',
          900: '#191828',
        },
        brand: {
          50: '#f5f3ff',
          100: '#ede9fe',
          200: '#ddd6fe',
          300: '#c4b5fd',
          400: '#a78bfa',
          500: '#8b5cf6',
          600: '#7c3aed',
          700: '#6d28d9',
          800: '#5b21b6',
          900: '#4c1d95',
          950: '#2e1065',
        },
        signal: {
          50: '#f6ffe0',
          100: '#eaffb8',
          200: '#d9ff85',
          300: '#c8ff55',
          400: '#b4f72a',
          500: '#93d10f',
          600: '#6fa30a',
          700: '#527a0c',
          800: '#42610f',
          900: '#375112',
        },
        // "Needs attention" is coral, not gold.
        amber: {
          50: '#fff3ee',
          100: '#ffe4d9',
          200: '#ffcdb9',
          300: '#ffb094',
          400: '#ff8f66',
          500: '#ff7043',
          600: '#e5532a',
          700: '#bf3f1b',
        },
        hot: {
          300: '#ff9fc4',
          400: '#ff6aa6',
          500: '#ff3d8b',
        },
      },
      fontFamily: {
        display: ['"Space Grotesk Variable"', '"Inter Variable"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono Variable"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
        sans: ['"Inter Variable"', 'Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
      },
      animation: {
        'radar-ping': 'radar-ping 2s cubic-bezier(0, 0, 0.2, 1) infinite',
        'pulse-glow': 'pulse-glow 2s ease-in-out infinite alternate',
        'beacon-pulse': 'beacon-pulse 1.5s ease-in-out infinite',
        'rise-in': 'rise-in 0.45s cubic-bezier(0.2, 0.8, 0.2, 1) both',
        'flash-in': 'flash-in 1.8s ease-out both',
        'slide-in': 'slide-in 0.5s cubic-bezier(0.2, 0.8, 0.2, 1) both',
        'sweep': 'sweep 7s linear infinite',
        'shimmer': 'shimmer 3.2s linear infinite',
        'ticker-in': 'ticker-in 0.5s cubic-bezier(0.2, 0.8, 0.2, 1) both',
      },
      keyframes: {
        'rise-in': {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'slide-in': {
          '0%': { opacity: '0', transform: 'translateX(14px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        'ticker-in': {
          '0%': { opacity: '0', transform: 'translateY(8px)', filter: 'blur(4px)' },
          '100%': { opacity: '1', transform: 'translateY(0)', filter: 'blur(0)' },
        },
        'flash-in': {
          '0%': { backgroundColor: 'rgba(167,139,250,0.28)' },
          '100%': { backgroundColor: 'transparent' },
        },
        sweep: {
          '0%': { top: '-2%', opacity: '0' },
          '8%': { opacity: '1' },
          '92%': { opacity: '1' },
          '100%': { top: '102%', opacity: '0' },
        },
        shimmer: {
          '0%': { backgroundPosition: '0% 50%' },
          '100%': { backgroundPosition: '300% 50%' },
        },
        'radar-ping': {
          '75%, 100%': {
            transform: 'scale(2.4)',
            opacity: '0',
          },
        },
        'pulse-glow': {
          '0%': { opacity: '0.6', transform: 'scale(0.98)' },
          '100%': { opacity: '1', transform: 'scale(1.02)' },
        },
        'beacon-pulse': {
          '0%, 100%': { transform: 'scale(1)', opacity: '1' },
          '50%': { transform: 'scale(1.4)', opacity: '0.4' },
        },
      }
    },
  },
  plugins: [],
}
