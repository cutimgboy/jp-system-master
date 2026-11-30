import type { Config } from 'tailwindcss';

const config: Config = {
  theme: {
    extend: {
      colors: {
        'primary-dark': '#1A2B4A',
        'primary-blue': '#1A6AD9', // 原 #2D7FF9：白字对比度 3.8:1 不达标，调深至 4.7:1（WCAG AA）
        green: '#166534', // 原 #00C853：小字号对比度 2.2:1 不达标，调深（WCAG AA）
        red: '#B91C1C', // 原 #FF1744：对比度 3.8:1 不达标，调深（WCAG AA）
        gold: '#FFB300',
        'text-primary': '#1A1A2E',
        'text-secondary': '#6B7280',
      },
      fontFamily: {
        sans: [
          'var(--font-inter)',
          'system-ui',
          '-apple-system',
          '"PingFang SC"',
          '"Hiragino Sans GB"',
          '"Microsoft YaHei"',
          '"Apple SD Gothic Neo"',
          '"Noto Sans CJK SC"',
          'sans-serif',
        ],
      },
      borderRadius: {
        btn: '8px',
        card: '12px',
        modal: '16px',
      },
      boxShadow: {
        card: '0 2px 8px rgba(0,0,0,0.08)',
        hover: '0 4px 16px rgba(0,0,0,0.12)',
      },
    },
  },
};

export default config;
