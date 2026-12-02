/* READORA service worker — vanilla, no dependencies.
 *
 * Caching strategy (three lanes):
 *  1. App shell (same-origin navigation + JS/CSS/fonts/images) — cache-first:
 *     the shell is precached on install; later visits serve it from cache and
 *     refresh it in the background, so the app opens instantly and works offline.
 *  2. Book files (Supabase Storage object responses, /storage/v1/object/...) —
 *     cache-first in a separate BOOKS cache, so a downloaded book keeps
 *     reading offline. Range requests (206 partial content, used by the PDF
 *     reader) are never cached — only full 200 responses are stored.
 *  3. API / data (Supabase REST, Edge Functions, Auth, everything else) —
 *     network-only: never cached, always fresh.
 *
 * Cache names are versioned: bump VERSION to invalidate old caches.
 */

const VERSION = 'v1'
const SHELL_CACHE = `readora-shell-${VERSION}`
const BOOKS_CACHE = `readora-books-${VERSION}`

/** URLs precached on install — the minimum needed to open the app offline. */
const SHELL_URLS = ['/', '/index.html']

function isStorageObjectUrl(url) {
  return url.pathname.includes('/storage/v1/object/')
}

function isSameOriginAsset(request, url) {
  return (
    url.origin === self.location.origin &&
    (request.destination === 'script' ||
      request.destination === 'style' ||
      request.destination === 'font' ||
      request.destination === 'image' ||
      url.pathname.startsWith('/assets/'))
  )
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_URLS))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== SHELL_CACHE && key !== BOOKS_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)

  // 1. Navigations — network-first so content stays fresh; fall back to the
  // cached shell when offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone()
          caches.open(SHELL_CACHE).then((cache) => cache.put('/', copy)).catch(() => undefined)
          return response
        })
        .catch(() =>
          caches.match('/', { cacheName: SHELL_CACHE }).then((cached) => {
            if (cached) return cached
            return caches.match('/index.html', { cacheName: SHELL_CACHE })
          }),
        ),
    )
    return
  }

  // 2. Book files from Supabase Storage — cache-first for offline reading.
  // Never cache Range (partial) responses: the PDF reader fetches byte
  // ranges, and a cached 206 would corrupt later reads.
  if (isStorageObjectUrl(url)) {
    if (request.headers.has('range')) return
    event.respondWith(
      caches.open(BOOKS_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached
          return fetch(request).then((response) => {
            if (response.ok) cache.put(request, response.clone()).catch(() => undefined)
            return response
          })
        }),
      ),
    )
    return
  }

  // 3. Same-origin static assets — cache-first, refresh the cache in the
  // background on every network hit.
  if (isSameOriginAsset(request, url)) {
    event.respondWith(
      caches.open(SHELL_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          const network = fetch(request).then((response) => {
            if (response.ok) cache.put(request, response.clone()).catch(() => undefined)
            return response
          })
          return cached || network
        }),
      ),
    )
    return
  }

  // 4. Everything else (Supabase REST / Edge Functions / Auth / third-party)
  // is network-only — the browser fetches it normally, nothing is cached.
})
