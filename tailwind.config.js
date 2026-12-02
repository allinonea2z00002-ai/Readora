/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg)',
        bg2: 'var(--bg2)',
        ink: 'var(--ink)',
        ink2: 'var(--ink2)',
        mut: 'var(--mut)',
        acc: 'var(--acc)',
        acc2: 'var(--acc2)',
        gold: 'var(--gold)',
        gold2: 'var(--gold2)',
        line: 'var(--line)',
        line2: 'var(--line2)',
        glass: 'var(--glass)',
        glass2: 'var(--glass2)',
        chip: 'var(--chip)',
        input: 'var(--input)',
        readerbg: 'var(--reader-bg)',
        readerink: 'var(--reader-ink)',
      },
      fontFamily: {
        sans: ['"Hind Siliguri"', 'system-ui', 'sans-serif'],
        serif: ['"Noto Serif Bengali"', '"Hind Siliguri"', 'serif'],
      },
      boxShadow: {
        card: 'var(--card-shadow)',
      },
    },
  },
  plugins: [],
}
