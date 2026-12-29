// Lets the page open without a connection after the first visit. It keeps a copy of the site's own files and nothing else:
// payouts are in IndexedDB, which this file never opens. The build fills in FILES and the version (see tools/offline.ts).
const FILES = []
const CACHE = 'files-version'
const RATES = 'rates'

/** Fetches a file from the site, never from the browser's older copies. */
const fresh = (path) => new Request(path, { cache: 'no-cache' })

addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      await (await caches.open(CACHE)).addAll(FILES.map(fresh))
      // Kept apart, because the rates change every bank day and the site doesn't. Without them the page still works.
      await (await caches.open(RATES)).add(fresh('/rates.json')).catch(() => {})
      await skipWaiting()
    })(),
  )
})

addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name !== CACHE && name !== RATES) await caches.delete(name)
      await clients.claim()
    })(),
  )
})

/** The newest from the site, or the saved copy when the site can't be reached or has a fault. */
async function newest(request, path, cacheName) {
  const cache = await caches.open(cacheName)
  const saved = () => cache.match(path, { ignoreVary: true })
  try {
    const response = await fetch(request)
    if (!response.ok) return (await saved()) ?? response
    if (cacheName === RATES) await cache.put(path, response.clone()).catch(() => {})
    return response
  } catch (error) {
    const copy = await saved()
    if (copy) return copy
    throw error
  }
}

addEventListener('fetch', (event) => {
  const { request } = event
  const { origin, pathname } = new URL(request.url)
  if (request.method !== 'GET' || origin !== location.origin) return
  if (pathname === '/') event.respondWith(newest(request, '/', CACHE))
  else if (pathname === '/rates.json') event.respondWith(newest(request, '/rates.json', RATES))
  // The names of these files change with their content, so a saved one is always right.
  else if (FILES.includes(pathname)) event.respondWith(caches.match(pathname, { ignoreVary: true }).then((saved) => saved ?? fetch(request)))
})
