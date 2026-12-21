import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // LOCKED palette from PRD Section 5 + derived accessible shades
        burgundy: {
          DEFAULT: '#812F35',
          hover: '#6E262B',
          pressed: '#581D21',
          soft: '#F6ECEC',
          border: '#DEC4C6',
          text: '#6E262B',
        },
        cream: {
          DEFAULT: '#F8F6F0',
          deep: '#EFECE3',
          border: '#E3DDD0',
        },
        amber: {
          DEFAULT: '#D99A55',
          hover: '#C58540',
          pressed: '#A96F31',
          soft: '#FBF2E6',
          border: '#E8CBA5',
          text: '#7A4E16',
        },
        sage: {
          DEFAULT: '#52745A',
          hover: '#43604A',
          pressed: '#354E3B',
          soft: '#EDF3EE',
          border: '#C2D4C6',
          text: '#344E3A',
        },
        charcoal: {
          DEFAULT: '#292724',
          muted: '#5F5A52',
          subtle: '#6F695F',
          border: '#DCD6CA',
        },
        // Harmonized semantic shades
        danger: {
          DEFAULT: '#A62C2B',
          hover: '#8E2423',
          pressed: '#751C1B',
          soft: '#FBECEB',
          border: '#E8BFBE',
          text: '#831F1E',
        },
        warning: {
          DEFAULT: '#9A5D12',
          soft: '#FDF3E3',
          border: '#EAD0A8',
          text: '#72430A',
        },
        info: {
          DEFAULT: '#46616E',
          soft: '#EEF3F5',
          border: '#C6D5DC',
          text: '#324751',
        },
      },
      fontFamily: {
        serif: ['Fraunces', 'Georgia', 'Times New Roman', 'serif'],
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
      borderRadius: {
        card: '1rem',
        sheet: '1.25rem',
      },
      boxShadow: {
        card: '0 2px 10px -2px rgba(41, 39, 36, 0.06), 0 1px 3px -1px rgba(41, 39, 36, 0.04)',
        elevated: '0 8px 24px -6px rgba(41, 39, 36, 0.12), 0 2px 6px -2px rgba(41, 39, 36, 0.06)',
        nav: '0 -2px 12px -2px rgba(41, 39, 36, 0.06)',
      },
      transitionTimingFunction: {
        editorial: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
  plugins: [],
};

export default config;
