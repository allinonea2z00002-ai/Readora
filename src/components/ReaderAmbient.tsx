// ReaderAmbient — persistent ambient-sound panel for the reader
// (batch 5, feature 1).
//
// Mounted ONCE at the App level (see src/App.tsx: ReaderAmbientMount),
// only on /read/* routes — so it is NOT inside any reader's settings
// sheet and NOT inside any single reader component. That is the whole
// point: closing a settings sheet, switching between Text/PDF/EPUB
// readers, or opening another book never unmounts this component, so
// playback keeps going. Leaving the reader unmounts it (and stops the
// sound, via AmbientSounds' unmount cleanup).
//
// The panel itself stays mounted while closed — it is only hidden with
// CSS — because unmounting AmbientSounds would stop playback. The
// toggle button sits left of the FocusTimer button (bottom-48), so the
// two floating buttons never overlap; the two PANELS share one sheet
// slot (src/lib/readerPanels.ts), so opening the timer closes this
// panel and vice versa — they can never overlap.

import { useEffect, useState } from 'react'
import { useApp } from '../contexts/AppContext'
import AmbientSounds from './AmbientSounds'
import { getReaderPanel, setReaderPanel, subscribeReaderPanel, toggleReaderPanel } from '../lib/readerPanels'

export default function ReaderAmbient() {
  const { t } = useApp()
  // Shared with FocusTimer (src/lib/readerPanels.ts): only one reader
  // panel is open at a time — opening the timer closes this panel.
  const [open, setOpen] = useState(() => getReaderPanel() === 'ambient')
  useEffect(() => subscribeReaderPanel((p) => setOpen(p === 'ambient')), [])

  return (
    <>
      {/* Floating entry button — always visible while reading. It sits
          above the PDF reader's single bottom control bar (bottom-48:
          the bar is ~115 px tall plus safe-area, so 192 px clears it
          with room to spare), so it never covers the zoom / page
          controls. */}
      <button
        type="button"
        onClick={() => toggleReaderPanel('ambient')}
        aria-label={t('ambientTitle')}
        aria-expanded={open}
        className="fixed bottom-48 right-[4.75rem] z-40 grid h-12 w-12 place-items-center rounded-full border border-line bg-glass text-ink shadow-card backdrop-blur"
      >
        <svg
          viewBox="0 0 24 24"
          width="22"
          height="22"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M9 18V5l12-2v13" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="18" cy="16" r="3" />
        </svg>
      </button>

      {/* Panel — always mounted (hidden, not unmounted) so closing it
          never stops playback. */}
      <div
        className={`card fixed bottom-64 right-4 z-40 w-80 max-w-[calc(100vw-2rem)] p-4 ${open ? '' : 'hidden'}`}
        role="dialog"
        aria-label={t('ambientTitle')}
      >
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <h3 className="font-bold text-ink">{t('ambientTitle')}</h3>
            <p className="text-xs text-mut">{t('ambientSub')}</p>
          </div>
          <button
            type="button"
            onClick={() => setReaderPanel(null)}
            aria-label={t('close')}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-ink hover:bg-chip"
          >
            <svg
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <AmbientSounds compact />
      </div>
    </>
  )
}
