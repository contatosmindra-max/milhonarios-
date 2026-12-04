/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Charcoal / graphite scale — base do terminal
        base: '#0A0D11',
        panel: {
          DEFAULT: '#0F1319',
          deep: '#0B0F14',
          raised: '#141A21',
          input: '#12171E',
        },
        line: {
          DEFAULT: '#1C232D',
          strong: '#28313D',
          faint: '#151B23',
        },
        ink: {
          hi: '#E7EAEE',
          mid: '#9AA4B2',
          low: '#616D7C',
          faint: '#3D4653',
        },
        pos: {
          DEFAULT: '#2FA36C',
          bright: '#3EC587',
          dim: '#1E6B47',
          tint: 'rgba(62,197,135,0.10)',
        },
        neg: {
          DEFAULT: '#C74E4E',
          bright: '#E06060',
          dim: '#8A3535',
          tint: 'rgba(224,96,96,0.10)',
        },
        warn: {
          DEFAULT: '#D9A62E',
          dim: '#8A6A1E',
          tint: 'rgba(217,166,46,0.10)',
        },
        steel: {
          DEFAULT: '#5E7189',
          bright: '#8CA3C0',
        },
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      fontSize: {
        '2xs': ['10px', { lineHeight: '14px' }],
        xs: ['11px', { lineHeight: '15px' }],
        sm: ['12px', { lineHeight: '17px' }],
        base: ['13px', { lineHeight: '19px' }],
        md: ['14px', { lineHeight: '20px' }],
        lg: ['16px', { lineHeight: '22px' }],
        xl: ['18px', { lineHeight: '24px' }],
        '2xl': ['22px', { lineHeight: '28px' }],
      },
      borderRadius: {
        DEFAULT: '3px',
        none: '0',
        sm: '2px',
        md: '3px',
        lg: '4px',
      },
      boxShadow: {
        panel: '0 1px 0 rgba(255,255,255,0.02) inset, 0 8px 24px rgba(0,0,0,0.35)',
        pop: '0 12px 40px rgba(0,0,0,0.55), 0 0 0 1px #28313D',
        drop: '0 6px 20px rgba(0,0,0,0.45), 0 0 0 1px #1C232D',
      },
      keyframes: {
        fadein: {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        rise: {
          from: { opacity: '0', transform: 'translateY(4px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        blink: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.35' },
        },
      },
      animation: {
        fadein: 'fadein 140ms ease-out',
        rise: 'rise 160ms ease-out',
        blink: 'blink 1.6s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};