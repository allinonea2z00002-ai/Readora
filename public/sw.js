/* READORA service worker — vanilla, no dependencies.
 *
 * Caching strategy (three lanes):
 *  1. App shell (same-origin navigation + JS/CSS/fonts/images) — the shell
 *     is precached on install; navigations are network-first (B19) so a
 *     new deploy is picked up, falling back to the cached shell offline,
 *     and finally to a small inline offline page — never a blank page
 *     (B20). Only responses with response.ok are ever cached (B21).
 *  2. Book files (Supabase Storage object responses, /storage/v1/object/...) —
 *     cache-first in a separate BOOKS cache, so a downloaded book keeps
 *     reading offline. Range requests (206 partial content, used by the PDF
 *     reader) are never cached — only full 200 responses are stored.
 *     The BOOKS cache is pruned: max 30 days old, max 20 files, max
 *     ~500 MB (C14 + C28) — old files are evicted, oldest first.
 *  3. API / data (Supabase REST, Edge Functions, Auth, everything else) —
 *     network-only: never cached, always fresh.
 *
 * Versioning (A6): VERSION is a build-time placeholder,
 * `__READORA_SW_VERSION__`, replaced by vite.config.ts on every build
 * with `v<package version>-<YYYYMMDDHHmm>`, so every deploy gets a new
 * SHELL_CACHE name and old shell caches are deleted on activate. When
 * the placeholder was not replaced (dev), the version is 'dev'.
 * The BOOKS cache name is deliberately NOT versioned: wiping it on
 * every deploy would delete the user's downloaded books for offline
 * reading — expiry/size pruning (above) bounds it instead.
 * A waiting worker means a new version is ready: src/main.tsx shows a
 * "নতুন ভার্সন এসেছে — রিলোড করুন" banner, which posts SKIP_WAITING.
 */

const VERSION = '__READORA_SW_VERSION__'
const CACHE_VERSION = VERSION.startsWith('__') ? 'dev' : VERSION
const SHELL_CACHE = `readora-shell-${CACHE_VERSION}`
const BOOKS_CACHE = 'readora-books-v1'

/** Book cache bounds (C14 + C28). */
const BOOKS_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000 // 30 days
const BOOKS_MAX_FILES = 20
const BOOKS_MAX_BYTES = 500 * 1024 * 1024 // ~500 MB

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

/** Inline offline page — the last resort for a navigation when the network
 *  fails and nothing is cached. A real HTML page, never a blank screen. */
function offlinePageResponse() {
  const html =
    '<!doctype html><html lang="bn"><head><meta charset="UTF-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1.0">' +
    '<title>READORA — অফলাইন</title>' +
    '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6efe1;color:#1d3c28;font-family:system-ui,sans-serif;padding:24px;box-sizing:border-box}main{max-width:420px;text-align:center}h1{font-size:22px;margin:0 0 10px}p{line-height:1.7;margin:0 0 18px}a{display:inline-block;background:#177a4c;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:600}</style>' +
    '</head><body><main><h1>ইন্টারনেট সংযোগ নেই</h1>' +
    '<p>READORA অফলাইনে খোলা যায়নি — এই পাতাটি এখনো ফোনে সেভ হয়নি। ইন্টারনেট ফিরলে আবার চেষ্টা করুন।</p>' +
    '<a href="/">আবার চেষ্টা করুন</a></main></body></html>'
  return new Response(html, {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  })
}

/** Evict old/overflowing book files, oldest first (C14 + C28).
 *  Age comes from the stored response's HTTP `Date` header (Supabase
 *  Storage sends one); entries without a usable date are treated as
 *  fresh, and eviction falls back to cache insertion order. Size comes
 *  from `Content-Length` when present. Never throws. */
async function pruneBooksCache(cache) {
  try {
    const keys = await cache.keys()
    if (keys.length === 0) return
    const now = Date.now()
    const entries = []
    let totalBytes = 0
    for (const request of keys) {
      const response = await cache.match(request).catch(() => undefined)
      if (!response) continue
      const dateHeader = response.headers.get('date')
      const cachedAt = dateHeader ? Date.parse(dateHeader) : now
      const size = Number(response.headers.get('content-length')) || 0
      totalBytes += size
      entries.push({ request, cachedAt: Number.isFinite(cachedAt) ? cachedAt : now, size })
    }
    // Oldest first.
    entries.sort((a, b) => a.cachedAt - b.cachedAt)
    const toDelete = new Set()
    for (const entry of entries) {
      if (now - entry.cachedAt > BOOKS_MAX_AGE_MS) toDelete.add(entry.request)
    }
    let remaining = entries.filter((e) => !toDelete.has(e.request))
    let remainingBytes = remaining.reduce((sum, e) => sum + e.size, 0)
    // Size / count limits: evict oldest until inside both bounds.
    // Entries with unknown size (0) still count toward the file limit.
    while (
      (remaining.length > BOOKS_MAX_FILES || remainingBytes > BOOKS_MAX_BYTES) &&
      remaining.length > 0
    ) {
      const oldest = remaining.shift()
      toDelete.add(oldest.request)
      remainingBytes -= oldest.size
    }
    await Promise.all([...toDelete].map((req) => cache.delete(req).catch(() => undefined)))
  } catch {
    // Pruning is best-effort — a failure must never break serving a book.
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_URLS))
      // If the precache fails (e.g. first install while offline), still
      // install — the offline page fallback still works, and the shell
      // is cached on the next successful navigation.
      .catch(() => undefined)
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
      .then(() => caches.open(BOOKS_CACHE).then(pruneBooksCache).catch(() => undefined))
      .then(() => self.clients.claim())
      .then(() =>
        self.clients.matchAll({ type: 'window' }).then((clients) => {
          for (const client of clients) {
            client.postMessage({ type: 'READORA_SW_ACTIVATED', version: CACHE_VERSION })
          }
        }),
      ),
  )
})

// main.tsx posts this when the user accepts the update banner.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)

  // 1. Navigations — network-first so a new deploy is picked up (B19);
  // fall back to the cached shell when offline, and to the inline
  // offline page when nothing is cached (B20). Only ok responses are
  // cached (B21) — an error page must never become "the app".
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone()
            caches.open(SHELL_CACHE).then((cache) => cache.put('/', copy)).catch(() => undefined)
          }
          return response
        })
        .catch(() =>
          caches.match('/', { cacheName: SHELL_CACHE }).then(
            (cached) =>
              cached ??
              caches
                .match('/index.html', { cacheName: SHELL_CACHE })
                .then((indexCached) => indexCached ?? offlinePageResponse()),
          ),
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
          return fetch(request)
            .then((response) => {
              if (response.ok) {
                cache
                  .put(request, response.clone())
                  .then(() => pruneBooksCache(cache))
                  .catch(() => undefined)
              }
              return response
            })
            .catch(
              () =>
                new Response(
                  JSON.stringify({ error: 'অফলাইন — বইটি ডাউনলোড করা নেই। ইন্টারনেট ফিরলে আবার চেষ্টা করুন।' }),
                  { status: 503, headers: { 'Content-Type': 'application/json' } },
                ),
            )
        }),
      ),
    )
    return
  }

  // 3. Same-origin static assets — stale-while-revalidate: serve the
  // cached copy instantly, refresh it in the background on every
  // network hit, and fall back to the network (then to an empty 503)
  // when nothing is cached. Only ok responses are cached (B21).
  if (isSameOriginAsset(request, url)) {
    event.respondWith(
      caches.open(SHELL_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          const network = fetch(request)
            .then((response) => {
              if (response.ok) cache.put(request, response.clone()).catch(() => undefined)
              return response
            })
            .catch(() => cached ?? new Response('', { status: 503 }))
          return cached || network
        }),
      ),
    )
    return
  }

  // 4. Everything else (Supabase REST / Edge Functions / Auth / third-party)
  // is network-only — the browser fetches it normally, nothing is cached.
})
