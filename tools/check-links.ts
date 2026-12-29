import { readdirSync, readFileSync } from 'node:fs'
import { LINKS } from '../src/lib/links.ts'

// Opens every outside link once a week. A page that is gone or has moved makes the job fail, so it gets noticed.

export type Verdict = 'ok' | 'moved' | 'broken' | 'check by hand'
type Answer = { status: number; url: string }

const PAUSE = 2_000

/** The links in the code and those in the tax files. */
export function allLinks(): string[] {
  const inData = readdirSync('data/tax').flatMap((name) => [...readFileSync(`data/tax/${name}`, 'utf8').matchAll(/"url": "([^"]+)"/g)].map((match) => match[1]!))
  return [...new Set([...Object.values(LINKS), ...inData])]
}

export function verdict(url: string, answer: Answer | null): Verdict {
  if (!answer) return 'broken'
  // Some sites refuse every program. That says nothing about the page.
  if ([401, 403, 429].includes(answer.status)) return 'check by hand'
  if (answer.status !== 200) return 'broken'
  return new URL(answer.url).pathname === new URL(url).pathname ? 'ok' : 'moved'
}

type Options = { get: (url: string) => Promise<Answer>; wait: (ms: number) => Promise<void> }

/** One page at a time with a pause, because Skatteverket drops the connection when several are asked for at once. */
export async function checkLinks(urls: string[], { get, wait }: Options): Promise<{ url: string; verdict: Verdict }[]> {
  const results = []
  for (const url of urls) {
    let answer: Answer | null = null
    for (let attempt = 1; attempt <= 3; attempt++) {
      answer = await get(url).catch(() => null)
      await wait(PAUSE * attempt)
      if (answer && answer.status < 500) break
    }
    results.push({ url, verdict: verdict(url, answer) })
  }
  return results
}

if (import.meta.main) {
  const results = await checkLinks(allLinks(), {
    get: async (url) => {
      const response = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; weekly link check)' } })
      await response.body?.cancel()
      return { status: response.status, url: response.url }
    },
    wait: (ms) => new Promise((done) => setTimeout(done, ms)),
  })
  for (const { url, verdict } of results) console.log(`${verdict.padEnd(14)} ${url}`)
  if (results.some(({ verdict }) => verdict === 'moved' || verdict === 'broken')) process.exitCode = 1
}
