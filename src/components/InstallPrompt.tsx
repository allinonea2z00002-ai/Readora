import { useApp } from '../contexts/AppContext'

interface InstallPromptProps {
  /** Show the banner only when the browser offers an install prompt. */
  visible: boolean
  onInstall: () => void
  onDismiss: () => void
}

/**
 * Tasteful install banner for the READORA PWA. Rendered from the Header, so
 * it appears on every page — fixed above the bottom nav, theme-aware via the
 * existing design tokens. Hidden entirely unless `visible` is true.
 */
export default function InstallPrompt({ visible, onInstall, onDismiss }: InstallPromptProps) {
  const { t } = useApp()

  if (!visible) return null

  return (
    <div
      role="dialog"
      aria-label={t('installApp')}
      className="fixed bottom-24 left-1/2 z-[70] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-2xl border border-line bg-glass p-4 shadow-card"
      style={{ backdropFilter: 'blur(18px)', WebkitBackdropFilter: 'blur(18px)' }}
    >
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 flex-none place-items-center rounded-xl bg-acc text-white">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
        </span>
        <div className="min-w-0">
          <p className="font-serif text-base font-semibold text-ink">{t('installTitle')}</p>
          <p className="mt-0.5 text-sm leading-snug text-ink2">{t('installSub')}</p>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <button type="button" onClick={onInstall} className="btn-primary flex-1 !py-2 text-sm">
          {t('installNow')}
        </button>
        <button type="button" onClick={onDismiss} className="btn-ghost !py-2 px-4 text-sm">
          {t('installLater')}
        </button>
      </div>
    </div>
  )
}
