import { useCallback, useEffect, useState } from 'react'

/** The browser's install-prompt event — not in the DOM lib, so typed here. */
interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[]
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

const DISMISS_KEY = 'readora_pwa_dismissed'
/** A dismissed banner stays hidden for 7 days, then may be offered again. */
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000

function wasRecentlyDismissed(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_KEY)
    if (!raw) return false
    return Date.now() - Number(raw) < DISMISS_COOLDOWN_MS
  } catch {
    return false
  }
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false
  if (window.matchMedia('(display-mode: standalone)').matches) return true
  // iOS Safari reports standalone installs on navigator instead.
  return (window.navigator as Navigator & { standalone?: boolean }).standalone === true
}

export interface PWAInstall {
  /** True when the browser has an install prompt ready and the app is not installed yet. */
  canInstall: boolean
  /** True when the app is already installed (standalone mode) or was just installed. */
  installed: boolean
  /** True when the user dismissed the banner within the last 7 days. */
  dismissed: boolean
  /** Show the browser install prompt. Resolves true only if the user accepts. */
  promptInstall: () => Promise<boolean>
  /** Hide the install banner (remembered for 7 days). */
  dismiss: () => void
}

export function usePWAInstall(): PWAInstall {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null)
  const [installed, setInstalled] = useState<boolean>(() => isStandalone())
  const [dismissed, setDismissed] = useState<boolean>(() => wasRecentlyDismissed())

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      // Hold the event so we can trigger the prompt from our own UI.
      e.preventDefault()
      setDeferred(e as BeforeInstallPromptEvent)
    }
    const onInstalled = () => {
      setInstalled(true)
      setDeferred(null)
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const promptInstall = useCallback(async (): Promise<boolean> => {
    if (!deferred) return false
    await deferred.prompt()
    const choice = await deferred.userChoice
    setDeferred(null)
    if (choice.outcome === 'accepted') {
      setInstalled(true)
      return true
    }
    return false
  }, [deferred])

  const dismiss = useCallback(() => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()))
    } catch {
      // storage unavailable — the banner just hides for this session
    }
    setDismissed(true)
  }, [])

  return {
    canInstall: deferred !== null && !installed,
    installed,
    dismissed,
    promptInstall,
    dismiss,
  }
}
