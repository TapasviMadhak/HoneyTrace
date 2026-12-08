/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // "Cobalt": neutral blacks, an electric-blue brand, green for everything
        // live/healthy, orange-red for attackers and danger.
        ink: {
          950: '#090909',
          900: '#101010',
          850: '#161616',
          800: '#1d1d1d',
          700: '#292929',
          600: '#3b3b3b',
          500: '#545454',
        },
        slate: {
          50: '#f6f8fc',
          100: '#edf0f8',
          200: '#dae0ec',
          300: '#c9c9c9',
          400: '#a4a4a4',
          500: '#808080',
          600: '#616161',
          700: '#474747',
          800: '#303030',
          900: '#202020',
        },
        brand: {
          50: '#f3f7ff',
          100: '#e9f0fe',
          200: '#d6e3fe',
          300: '#b5ccfd',
          400: '#8baefa',
          500: '#5c8df6',
          600: '#3a73ed',
          700: '#2860d9',
          800: '#2150b6',
          900: '#1d4395',
          950: '#102b65',
        },
        signal: {
          50: '#e2fdec',
          100: '#bdfad3',
          200: '#8ef6b4',
          300: '#62f297',
          400: '#39e879',
          500: '#1ec25a',
          600: '#159845',
          700: '#147237',
          800: '#155b2f',
          900: '#174c2a',
        },
        // "Needs attention" is coral, not gold.
        amber: {
          50: '#fff7ee',
          100: '#ffedd9',
          200: '#ffdeb9',
          300: '#ffcd94',
          400: '#ffb866',
          500: '#ffa743',
          600: '#e58e2a',
          700: '#bf721b',
        },
        fuchsia: { 50:'#f4f7ff',100:'#e8efff',200:'#d0dffe',300:'#b8b1f6',400:'#8d83ef',500:'#6153e2',600:'#4233c6',700:'#3427a4',800:'#2c2286',900:'#29216e',950:'#292929' },
        hot: {
          300: '#ffaf9f',
          400: '#ff836a',
          500: '#ff5d3d',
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
          '0%': { backgroundColor: 'rgba(139, 174, 250,0.28)' },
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
