/**
 * Per-theme hero artwork, adapted from the READORA demo's inline SVGs.
 * Editorial: books + coffee + plant still life.
 * Minimal: reader sitting on a stack of books.
 * No emoji is used as artwork anywhere.
 */

export function EditorialArt() {
  return (
    <svg viewBox="0 0 400 300" role="img" aria-label="Books and coffee still life">
      <rect width="400" height="300" fill="#f7ecd2" />
      <rect x="228" y="0" width="172" height="212" fill="#fbf3dd" />
      <path d="M228 0v212M314 0v212" stroke="#e7d9b4" strokeWidth="3" />
      <circle cx="316" cy="66" r="30" fill="#f3d98b" opacity=".65" />
      <rect y="212" width="400" height="88" fill="#e9dcbc" />
      <path d="M0 212h400" stroke="#d9c491" strokeWidth="3" />
      {/* plant */}
      <path d="M52 212c-4-26 4-44 22-56-2 20-8 36-22 56Zm34-2c10-22 26-32 46-34-8 18-22 30-46 34Zm-17 2c-1-24 6-42 20-56 3 20-3 40-20 56Z" fill="#2e7d4f" />
      <path d="M40 212h52l-6 26H46Z" fill="#a86a35" />
      {/* book stack */}
      <g>
        <rect x="128" y="188" width="150" height="24" rx="5" fill="#14532d" />
        <rect x="136" y="192" width="134" height="16" rx="3" fill="#fbf3dd" />
      </g>
      <g transform="rotate(-3 203 172)">
        <rect x="134" y="160" width="138" height="23" rx="5" fill="#a87b1f" />
        <rect x="142" y="164" width="122" height="15" rx="3" fill="#fdf8ec" />
      </g>
      <g transform="rotate(2 200 146)">
        <rect x="140" y="134" width="124" height="22" rx="5" fill="#7a4a2b" />
        <rect x="148" y="138" width="108" height="14" rx="3" fill="#fbf3dd" />
      </g>
      {/* open book on top */}
      <path d="M158 132c14-9 30-9 44 0 14-9 30-9 44 0v-26c-14-9-30-9-44 0-14-9-30-9-44 0Z" fill="#fffaf0" stroke="#d9c491" strokeWidth="2" />
      <path d="M202 106v26" stroke="#d9c491" strokeWidth="2" />
      {/* coffee cup */}
      <ellipse cx="322" cy="238" rx="42" ry="8" fill="#d9c491" />
      <path d="M292 200h56l-6 34a10 10 0 0 1-10 8h-24a10 10 0 0 1-10-8Z" fill="#fffdf6" stroke="#d9c491" strokeWidth="2" />
      <path d="M348 206c14-2 20 6 18 14-2 9-12 13-24 11" fill="none" stroke="#d9c491" strokeWidth="5" />
      <ellipse cx="320" cy="200" rx="28" ry="5" fill="#6b4423" />
      <path d="M308 184c-4-8 4-10 0-18M326 184c-4-8 4-10 0-18" stroke="#b9a06a" strokeWidth="4" fill="none" strokeLinecap="round" />
    </svg>
  )
}

export function MinimalArt() {
  return (
    <svg viewBox="0 0 400 300" role="img" aria-label="Reader sitting on a stack of books">
      <circle cx="212" cy="142" r="118" fill="#e7f6ec" />
      <circle cx="212" cy="142" r="118" fill="none" stroke="#cdeeda" strokeWidth="2" strokeDasharray="3 9" />
      {/* leaves */}
      <path d="M52 96c14-4 26 2 34 14-14 4-26-2-34-14Zm300 26c-14-4-26 2-34 14 14 4 26-2 34-14ZM66 190c12 2 20 10 24 22-12-2-20-10-24-22Zm262-6c-12 2-20 10-24 22 12-2 20-10 24-22Z" fill="#8fd0a4" />
      <path d="M84 58c10 8 12 20 10 32-10-8-12-20-10-32Zm232 8c-8 10-8 22-4 34 8-10 8-22 4-34Z" fill="#bfe6cd" />
      {/* book stack the reader sits on */}
      <g>
        <rect x="118" y="238" width="176" height="22" rx="6" fill="#14532d" />
        <rect x="126" y="242" width="160" height="14" rx="3" fill="#f2fbf4" />
      </g>
      <g>
        <rect x="130" y="216" width="152" height="21" rx="6" fill="#22a35a" />
        <rect x="138" y="220" width="136" height="13" rx="3" fill="#ffffff" />
      </g>
      <g>
        <rect x="142" y="195" width="128" height="20" rx="6" fill="#7cc79b" />
        <rect x="150" y="199" width="112" height="12" rx="3" fill="#f2fbf4" />
      </g>
      {/* reader */}
      <path d="M196 108c-16 4-24 16-25 34l-2 30h24l4-34Zm22 0c16 4 24 16 25 34l2 30h-24l-4-34Z" fill="#16a34a" />
      <circle cx="207" cy="84" r="21" fill="#f2c49b" />
      <path d="M186 82c0-14 10-22 21-22s21 8 21 22c0 3-1 5-2 7-3-9-10-13-19-13s-16 4-19 13c-1-2-2-4-2-7Z" fill="#20312a" />
      <path d="M178 138l-16 22c-3 4 0 9 5 9h18l10-20Zm58 0 16 22c3 4 0 9-5 9h-18l-10-20Z" fill="#15803d" />
      {/* book in hands */}
      <path d="M182 128c8-5 17-5 25 0 8-5 17-5 25 0v24c-8-5-17-5-25 0-8-5-17-5-25 0Z" fill="#ffffff" stroke="#16a34a" strokeWidth="2.5" />
      <path d="M207 128v24" stroke="#bfe6cd" strokeWidth="2.5" />
      {/* legs over the stack */}
      <path d="M186 172l-8 24c-1 5 3 8 7 7l14-4 4-27Zm42 0 8 24c1 5-3 8-7 7l-14-4-4-27Z" fill="#2b3a32" />
      <ellipse cx="176" cy="204" rx="10" ry="5" fill="#14532d" />
      <ellipse cx="238" cy="204" rx="10" ry="5" fill="#14532d" />
    </svg>
  )
}

/** Flame line icon (streak card) — SVG, not an emoji. */
export function FlameIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
    </svg>
  )
}

/** Small line icons used by the Minimal theme's icon stat cards (from the demo). */
export function BookIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a2 2 0 0 0-2-2H6.5A2.5 2.5 0 0 0 4 4.5v15Z" />
      <path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />
    </svg>
  )
}

export function UsersIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  )
}

export function StarIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21 7 14.2 2 9.3l6.9-1Z" />
    </svg>
  )
}

/** Crown icon for the Premium hero (demo uses an SVG crown, not a text glyph). */
export function CrownIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" width="40" height="40" aria-hidden="true">
      <path d="M3 18h18l-1.5-9L14 13l-2-6-2 6-5.5-4L3 18Zm0 2h18v2H3z" />
    </svg>
  )
}
