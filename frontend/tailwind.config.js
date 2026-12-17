const tone = name => 'rgb(var(--coffee-' + name + ') / <alpha-value>)';
const neutral = {
  50: tone('bg'), 100: tone('muted'), 200: tone('border'), 300: tone('line'),
  400: tone('subtle'), 500: tone('muted-fg'), 600: tone('body'),
  700: tone('body'), 800: tone('fg'), 900: tone('fg'), 950: tone('fg'),
};
const roast = {
  50: tone('tint'), 100: tone('soft'), 200: tone('line'), 300: '#daa878',
  400: '#c88450', 500: '#a55c30', 600: '#884523', 700: '#743b1d',
  800: '#603116', 900: '#472411', 950: '#321c10',
};

export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      backgroundColor: { white: tone('card') },
      textColor: {
        ...Object.fromEntries(['violet', 'purple', 'pink'].map(name => [name,
          { 500: tone('link'), 600: tone('link'), 700: tone('link'), 800: tone('link'), 900: tone('link') }
        ])),
      },
      colors: {
        slate: neutral, gray: neutral, violet: roast, purple: roast, pink: roast,
        brand: {
          bg: tone('bg'), fg: tone('fg'), muted: tone('muted'), 'muted-fg': tone('muted-fg'),
          accent: tone('accent'), secondary: '#b76b43', tertiary: '#e2ad65', quaternary: '#69947d',
          border: tone('border'), card: tone('card'), ring: tone('link'),
        },
      },
      /* ── Fonts ── */
      fontFamily: {
        sans:     ['Be Vietnam Pro', 'system-ui', 'sans-serif'],
        outfit:   ['Be Vietnam Pro', 'system-ui', 'sans-serif'],
        jakarta:  ['Be Vietnam Pro', 'system-ui', 'sans-serif'],
      },
      /* ── Hard "pop" shadows (no blur) ── */
      boxShadow: {
        'pop':       '4px 4px 0px 0px var(--brand-shadow)',
        'pop-lg':    '6px 6px 0px 0px var(--brand-shadow)',
        'pop-sm':    '2px 2px 0px 0px var(--brand-shadow)',
        'pop-pink':  '6px 6px 0px 0px #b76b43',
        'pop-amber': '6px 6px 0px 0px #FBBF24',
        'pop-violet':'6px 6px 0px 0px #804623',
        'pop-mint':  '6px 6px 0px 0px #34D399',
      },
      /* ── Border radius ── */
      borderRadius: {
        'brand-sm': '8px',
        'brand-md': '16px',
        'brand-lg': '24px',
      },
      /* ── Bounce easing ── */
      transitionTimingFunction: {
        bounce: 'cubic-bezier(0.34,1.56,0.64,1)',
      },
      /* ── Keyframes ── */
      keyframes: {
        wiggle: {
          '0%,100%': { transform: 'rotate(0deg)' },
          '25%':     { transform: 'rotate(3deg)' },
          '75%':     { transform: 'rotate(-3deg)' },
        },
        popIn: {
          '0%':   { transform: 'scale(0.85)', opacity: '0' },
          '100%': { transform: 'scale(1)',    opacity: '1' },
        },
        float: {
          '0%,100%': { transform: 'translateY(0px)' },
          '50%':     { transform: 'translateY(-8px)' },
        },
      },
      animation: {
        wiggle: 'wiggle 0.5s ease-in-out',
        popIn:  'popIn 0.35s cubic-bezier(0.34,1.56,0.64,1) both',
        float:  'float 3s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
