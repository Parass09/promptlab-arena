import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        void: '#07070B',
        obsidian: '#0C0D15',
        panel: '#101220',
        lime: {
          neon: '#C6FF3D',
        },
        magenta: {
          neon: '#FF2E88',
        },
        cyan: {
          neon: '#19F0FF',
        },
        amber: {
          neon: '#FFB020',
        },
      },
      fontFamily: {
        display: ['"Space Grotesk"', '"Bahnschrift"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Cascadia Mono"', 'Consolas', 'monospace'],
      },
      boxShadow: {
        'glow-lime': '0 0 24px rgba(198, 255, 61, 0.25)',
        'glow-cyan': '0 0 24px rgba(25, 240, 255, 0.25)',
        'glow-magenta': '0 0 24px rgba(255, 46, 136, 0.28)',
        'glow-amber': '0 0 24px rgba(255, 176, 32, 0.25)',
      },
    },
  },
  plugins: [],
} satisfies Config;
