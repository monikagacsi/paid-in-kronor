// Lets the page open without a connection after the first visit. It keeps a copy of the site's own files and nothing else:
// payouts are in IndexedDB, which this file never opens. The build fills in FILES and the version (see tools/offline.ts).
const FILES = []
// Other projects can share this address, so every name starts with this site's own.
const OWN = 'paid-in-kronor-'
const CACHE = `${OWN}files-version`
const RATES = `${OWN}rates`

/** The site can be in a folder, so its files are found from where this one is. */
const own = (path) => new URL(path, location.href).pathname
const HOME = own('./')
const RATE_FILE = own('./rates.json')
const PATHS = FILES.map(own)

/** Fetches a file from the site, never from the browser's older copies. */
const fresh = (path) => new Request(path, { cache: 'no-cache' })

addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      await (await caches.open(CACHE)).addAll(PATHS.map(fresh))
      // Kept apart, because the rates change every bank day and the site doesn't. Without them the page still works.
      await (await caches.open(RATES)).add(fresh(RATE_FILE)).catch(() => {})
      await skipWaiting()
    })(),
  )
})

addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith(OWN) && name !== CACHE && name !== RATES) await caches.delete(name)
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
  if (pathname === HOME) event.respondWith(newest(request, HOME, CACHE))
  else if (pathname === RATE_FILE) event.respondWith(newest(request, RATE_FILE, RATES))
  // The names of these files change with their content, so a saved one is always right.
  else if (PATHS.includes(pathname)) event.respondWith(caches.match(pathname, { cacheName: CACHE, ignoreVary: true }).then((saved) => saved ?? fetch(request)))
})
