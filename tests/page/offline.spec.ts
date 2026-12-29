import { readFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname } from 'node:path'
import { addPayout } from './log.ts'
import { expect, test as base } from './privacy-guard.ts'

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain' }

/** GitHub Pages puts the site in a folder, next to the owner's other projects. */
const FOLDER = '/paid-in-kronor'

/** The built site on a server that can really go away, which is the only "offline" every browser agrees on. */
class Site {
  #server: Server | undefined
  #port = 0
  /** Changes files on their way out, as a new version of the site would. */
  change = (_path: string, body: Buffer): Buffer | number => body
  readonly asked: string[] = []

  async start() {
    this.#server = createServer((request, response) => {
      const address = new URL(request.url!, 'http://localhost').pathname
      if (!address.startsWith(`${FOLDER}/`)) return void response.writeHead(404).end()
      const path = address.slice(FOLDER.length)
      const file = path === '/' ? '/index.html' : path
      this.asked.push(path)
      try {
        const body = this.change(path, readFileSync(`dist${file}`))
        if (typeof body === 'number') return void response.writeHead(body).end()
        response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'public, max-age=0, must-revalidate' }).end(body)
      } catch {
        response.writeHead(404).end()
      }
    })
    await new Promise<void>((ready) => this.#server!.listen(this.#port, 'localhost', ready))
    this.#port = (this.#server.address() as AddressInfo).port
    return `http://localhost:${this.#port}${FOLDER}/`
  }

  async stop() {
    this.#server?.closeAllConnections()
    await new Promise((done) => (this.#server ? this.#server.close(done) : done(null)))
    this.#server = undefined
  }
}

const test = base.extend<{ site: Site }>({
  site: async ({}, use) => {
    const site = new Site()
    await use(site)
    await site.stop()
  },
  baseURL: async ({ site }, use) => use(await site.start()),
  serviceWorkers: 'allow',
})

const ready = (page: import('@playwright/test').Page) => page.evaluate(async () => void (await navigator.serviceWorker.ready))
const heading = (page: import('@playwright/test').Page) => page.getByRole('heading', { level: 1 })

test('after one visit the page opens, saves and converts without a connection', async ({ page, site, privacy }) => {
  privacy.keepSecret('Zebra Studio', '7391.42')
  await page.goto('./')
  await expect(heading(page)).toBeVisible()
  await ready(page)
  await site.stop()

  await page.reload()
  // 22 December 2026 is a bank day in the published file.
  await addPayout(page, { platform: 'Zebra Studio', date: '2026-12-22', currency: 'USD', earned: '7391.42', fee: '' })
  await expect(page.getByText('Riksbanken mid-rate, 22 December 2026')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('row', { name: /Zebra Studio/ })).toBeVisible()
  // The site's own font still comes with it.
  expect(await page.evaluate(async () => (await document.fonts.load('400 16px "IBM Plex Sans"')).length)).toBeGreaterThan(0)
  await page.goto('./#about')
  await expect(heading(page)).toHaveText('About Paid in Kronor')
})

test('online, the newest rates and the newest version are used at once', async ({ page, site }) => {
  await page.goto('./')
  await ready(page)
  site.change = (path, body) => {
    if (path === '/') return Buffer.from(body.toString().replace('<title>Paid in Kronor</title>', '<title>Paid in Kronor</title><meta name="new-version">'))
    if (path === '/sw.js') return Buffer.from(body.toString().replace(/files-[0-9a-f]+/, 'files-new'))
    return body
  }
  const before = site.asked.filter((path) => path === '/rates.json').length
  await page.reload()
  await expect(page.locator('meta[name="new-version"]')).toBeAttached()
  await expect.poll(() => site.asked.filter((path) => path === '/rates.json').length).toBeGreaterThan(before)
  // The copy of the old version is thrown away, and the new one works offline.
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).filter((name) => name.includes('files-')))).toEqual(['paid-in-kronor-files-new'])
  await site.stop()
  await page.reload()
  await expect(page.locator('meta[name="new-version"]')).toBeAttached()
  await expect(heading(page)).toBeVisible()
})

test('a server fault shows the saved copy, and the saved rates stay', async ({ page, site }) => {
  await page.goto('./')
  await ready(page)
  site.change = () => 503
  await page.reload()
  await addPayout(page, { platform: 'Agency', date: '2026-12-22', currency: 'USD', earned: '10', fee: '' })
  await expect(page.getByText('Riksbanken mid-rate, 22 December 2026')).toBeVisible()
})

test('the saved copy holds only the site’s own files, never a payout', async ({ page }) => {
  await page.goto('./')
  await ready(page)
  await addPayout(page, { platform: 'Zebra Studio', date: '2026-12-22', currency: 'USD', earned: '7391.42', fee: '' })
  const saved = await page.evaluate(async () => {
    const found: { path: string; text: string }[] = []
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      for (const request of await cache.keys()) found.push({ path: new URL(request.url).pathname, text: await (await cache.match(request))!.text() })
    }
    return found
  })
  expect(saved.map(({ path }) => path)).toEqual(expect.arrayContaining(['/', '/rates.json', '/icon.svg'].map((path) => FOLDER + path)))
  for (const { path, text } of saved) {
    expect(path).toMatch(/^\/paid-in-kronor\/($|assets\/|rates\.json$|icon\.svg$)/)
    expect(text).not.toContain('Zebra Studio')
  }
})

test('files saved by other projects at the same address are left alone', async ({ page }) => {
  await page.goto('./')
  await page.evaluate(async () => void (await (await caches.open('other-project')).put('/other/', new Response('theirs'))))
  await ready(page)
  await page.evaluate(async () => {
    const installed = await navigator.serviceWorker.getRegistration()
    await installed!.unregister()
    await caches.open('paid-in-kronor-files-old')
  })
  await page.reload()
  // The old copy of this site goes, which shows that the clean-up has run.
  await expect.poll(() => page.evaluate(() => caches.has('paid-in-kronor-files-old'))).toBe(false)
  expect(await page.evaluate(() => caches.has('other-project'))).toBe(true)
})
