import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import './index.css'

// PWA: register the service worker in production builds only, and tell
// the user when a new version is ready (audit A6 + B19). The banner is
// plain DOM (no React, no new dependency) so it works even before the
// app mounts: when a new worker is waiting, it offers "এখন রিলোড
// করুন" (posts SKIP_WAITING, then the page reloads once the new worker
// takes control) or "পরে" (dismiss for this version).
function showSwUpdateBanner(registration: ServiceWorkerRegistration) {
  if (document.getElementById('readora-sw-update')) return
  const banner = document.createElement('div')
  banner.id = 'readora-sw-update'
  banner.setAttribute('role', 'status')
  banner.style.cssText =
    'position:fixed;left:50%;bottom:76px;transform:translateX(-50%);' +
    'z-index:200;max-width:calc(100vw - 2rem);display:flex;align-items:center;gap:10px;' +
    'background:#177a4c;color:#fff;border-radius:999px;padding:10px 12px 10px 18px;' +
    'font-size:14px;font-weight:600;box-shadow:0 8px 24px rgba(0,0,0,.25);white-space:nowrap;'
  const label = document.createElement('span')
  label.textContent = 'READORA-র নতুন ভার্সন এসেছে'
  const reloadBtn = document.createElement('button')
  reloadBtn.type = 'button'
  reloadBtn.textContent = 'এখন রিলোড করুন'
  reloadBtn.style.cssText =
    'background:#fff;color:#177a4c;border:0;border-radius:999px;' +
    'padding:7px 14px;font-size:13px;font-weight:700;cursor:pointer;flex:none;'
  reloadBtn.addEventListener('click', () => {
    registration.waiting?.postMessage({ type: 'SKIP_WAITING' })
  })
  const laterBtn = document.createElement('button')
  laterBtn.type = 'button'
  laterBtn.textContent = 'পরে'
  laterBtn.setAttribute('aria-label', 'পরে রিলোড করব')
  laterBtn.style.cssText =
    'background:transparent;color:#fff;border:0;padding:7px 8px;' +
    'font-size:13px;font-weight:600;cursor:pointer;flex:none;'
  laterBtn.addEventListener('click', () => banner.remove())
  banner.append(label, reloadBtn, laterBtn)
  document.body.appendChild(banner)
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => {
        // A new worker is already waiting (updated while the tab was open).
        if (registration.waiting) showSwUpdateBanner(registration)
        registration.addEventListener('updatefound', () => {
          const next = registration.installing
          if (!next) return
          next.addEventListener('statechange', () => {
            if (next.state === 'installed' && navigator.serviceWorker.controller) {
              showSwUpdateBanner(registration)
            }
          })
        })
        // Re-check for a new version whenever the tab becomes visible
        // again (e.g. the phone sat in the background for days).
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) registration.update().catch(() => undefined)
        })
      })
      .catch(() => undefined)
    // The new worker took control — reload once so the new shell runs.
    let refreshing = false
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return
      refreshing = true
      window.location.reload()
    })
  })
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
)
