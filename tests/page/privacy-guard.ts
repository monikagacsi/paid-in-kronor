import { test as base, expect, type BrowserContext, type Page, type Request } from '@playwright/test'

export type Problem = {
  kind: 'other address' | 'sends something' | 'payout data' | 'live connection' | 'blocked by the browser'
  detail: string
}

/** Ways a value could be written inside a request. Encrypted data can't be recognised, so "sends something" covers it. */
function spellings(value: string): string[] {
  const forms = [value, value.replace('.', ','), encodeURIComponent(value), Buffer.from(value).toString('base64').replace(/=+$/, '')]
  if (/^\d+[.,]\d+$/.test(value)) forms.push(value.replace(/[.,]/, ''))
  return forms.map((form) => form.toLowerCase())
}

const decoded = (text: string) => {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

/**
 * Watches everything a browser asks for. The site may only read its own files: any other address,
 * anything sent along, and any payout detail is a problem. So is an attempt the browser blocked.
 */
export async function watchPrivacy(context: BrowserContext, siteAddress: string) {
  const site = new URL(siteAddress).origin
  const problems: Problem[] = []
  const secrets = new Set<string>()
  const requests: Request[] = []

  const isLocal = (url: string) => /^(data|blob|about):/.test(url)
  const isOwn = (url: string) => new URL(url).origin === site

  context.on('request', (request) => {
    const url = request.url()
    if (isLocal(url)) return
    requests.push(request)
    if (!isOwn(url)) problems.push({ kind: 'other address', detail: url })
    const extra = new URL(url).search
    if (!['GET', 'HEAD'].includes(request.method()) || request.postDataBuffer() || extra) {
      problems.push({ kind: 'sends something', detail: `${request.method()} ${url}` })
    }
  })

  // Nothing really leaves this computer, even when a test leaks on purpose.
  await context.route((url) => !isLocal(url.href) && url.origin !== site, (route) => route.abort())

  const watchPage = (page: Page) =>
    page.on('websocket', (socket) => problems.push({ kind: 'live connection', detail: socket.url() }))
  context.pages().forEach(watchPage)
  context.on('page', watchPage)

  await context.exposeBinding('__blockedByBrowser', (_source, detail: string) => {
    problems.push({ kind: 'blocked by the browser', detail })
  })
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      const report = (window as unknown as { __blockedByBrowser(detail: string): void }).__blockedByBrowser
      report(`${event.effectiveDirective} ${event.blockedURI}`)
    })
  })

  return {
    /** Payout details used in the test. None may appear in any request, however it is written. */
    keepSecret(...values: string[]) {
      for (const value of values) secrets.add(value)
    },
    addresses: () => requests.map((request) => new URL(request.url()).pathname),
    async problems(): Promise<Problem[]> {
      const found = [...problems]
      for (const request of requests) {
        const sent = [request.url(), decoded(request.url()), JSON.stringify(await request.allHeaders().catch(() => request.headers())), request.postData() ?? '']
          .join('\n')
          .toLowerCase()
        for (const secret of secrets) {
          if (spellings(secret).some((form) => sent.includes(form))) found.push({ kind: 'payout data', detail: `“${secret}” in ${request.method()} ${request.url()}` })
        }
      }
      return found
    },
  }
}

export type PrivacyGuard = Awaited<ReturnType<typeof watchPrivacy>>

/** Every page test uses this `test`, so every page test is also a privacy test. */
export const test = base.extend<{ privacy: PrivacyGuard }>({
  privacy: [
    async ({ context, baseURL }, use) => {
      const guard = await watchPrivacy(context, baseURL!)
      await use(guard)
      // Late requests count too, so wait until the page has gone quiet.
      for (const page of context.pages()) await page.waitForLoadState('networkidle')
      expect(await guard.problems(), 'The page must keep payout data on this device').toEqual([])
    },
    { auto: true },
  ],
})

export { expect }
