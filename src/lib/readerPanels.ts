// Reader floating panels — shared open-state (reconciliation fix).
//
// The reader has two floating panels that used to be independent:
//   - Ambient sounds (ReaderAmbient) — fixed bottom-40 right-4
//   - Focus timer (FocusTimer)      — fixed bottom-40 right-4
// Both opened at the same spot, so with both open they overlapped and
// the top one hid the other's controls. They now share ONE sheet slot:
// opening one closes the other. The state lives in this tiny module
// (not React context) because the two panels are mounted in different
// places — ReaderAmbient is mounted once at the App level, FocusTimer
// from TextReader — and neither may unmount the other.
//
// The store holds only *which panel is open*; each panel component
// keeps its own working state (a running timer, a playing sound) and
// stays mounted while its panel is closed, so closing a panel never
// stops playback or a running timer.

export type ReaderPanelId = 'ambient' | 'focus'

type Listener = (open: ReaderPanelId | null) => void

let openPanel: ReaderPanelId | null = null
const listeners = new Set<Listener>()

/** Which reader panel is open right now, if any. */
export function getReaderPanel(): ReaderPanelId | null {
  return openPanel
}

/** Open one panel (closing the other), or close all with null. */
export function setReaderPanel(id: ReaderPanelId | null): void {
  if (openPanel === id) return
  openPanel = id
  listeners.forEach((l) => l(openPanel))
}

/** Toggle one panel; opening it closes the other. */
export function toggleReaderPanel(id: ReaderPanelId): void {
  setReaderPanel(openPanel === id ? null : id)
}

/** Subscribe to open-panel changes. Returns an unsubscribe function. */
export function subscribeReaderPanel(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
