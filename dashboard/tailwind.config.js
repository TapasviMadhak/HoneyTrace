/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Redesign tokens: calm dark surfaces, one accent, semantic red/amber/green.
        ink: {
          950: '#07090d',
          900: '#0b0e14',
          850: '#0f131b',
          800: '#141923',
          700: '#1c2330',
          600: '#273042',
          500: '#3a4559',
        },
        // Brand accent: honey amber (it's a honeypot). Data stays cyan/violet/rose.
        honey: {
          200: '#fde7b0',
          300: '#fcd27b',
          400: '#f6b440',
          500: '#ec9a17',
          600: '#c97a0a',
        },
        cyber: {
          bg: '#06080d',
          card: '#0d1117',
          border: '#1e2638',
          crimson: '#ff3366',
          cyan: '#00f0ff',
          mint: '#00ff9d',
          panel: 'rgba(13, 17, 23, 0.82)',
          muted: '#8b949e',
        }
      },
      fontFamily: {
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
      },
      animation: {
        'radar-ping': 'radar-ping 2s cubic-bezier(0, 0, 0.2, 1) infinite',
        'pulse-glow': 'pulse-glow 2s ease-in-out infinite alternate',
        'beacon-pulse': 'beacon-pulse 1.5s ease-in-out infinite',
        'rise-in': 'rise-in 0.45s cubic-bezier(0.2, 0.8, 0.2, 1) both',
        'flash-in': 'flash-in 1.6s ease-out both',
      },
      keyframes: {
        'rise-in': {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'flash-in': {
          '0%': { backgroundColor: 'rgba(246,180,64,0.16)' },
          '100%': { backgroundColor: 'transparent' },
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
