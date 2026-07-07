import type { Config } from 'tailwindcss'

const config: Config = {
  darkMode: 'class',
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        'game-bg': '#0a0a0f',
        'game-surface': '#12121a',
        'game-border': '#1e1e2e',
        'game-amber': '#f5a623',
        'game-teal': '#00c9a7',
        'game-red': '#ff4757',
        'game-muted': '#6b7280',
      },
      fontFamily: {
        mono: ['Space Mono', 'monospace'],
        sans: ['Inter', 'sans-serif'],
      },
    },
  },
  plugins: [],
}

export default config
