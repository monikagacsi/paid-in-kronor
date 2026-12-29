import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { deadlinesAt } from '../../src/lib/tax.ts'
import { allLinks, checkLinks, verdict } from '../../tools/check-links.ts'

describe('the link check', () => {
  test('knows every outside link on the site', () => {
    const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((name) => /\.(ts|svelte|css)$/.test(name))
    const found = files.flatMap((name) => readFileSync(`src/${name}`, 'utf8').match(/https?:\/\/[^\s'"`<)]+/g) ?? [])
    expect(found.length).toBeGreaterThan(10)
    for (const link of found) expect(allLinks()).toContain(link)
    for (const { source } of [deadlinesAt('2026-12-29')!]) expect(allLinks()).toContain(source.url)
    expect(new Set(allLinks()).size).toBe(allLinks().length)
  })

  test('tells gone and moved pages from those that only refuse a program', () => {
    const url = 'https://www.skatteverket.se/a/b.4.1.html'
    expect(verdict(url, { status: 200, url })).toBe('ok')
    expect(verdict(url, { status: 200, url: `${url}?x=1` })).toBe('ok')
    expect(verdict(url, { status: 200, url: 'https://www.skatteverket.se/' })).toBe('moved')
    expect(verdict(url, { status: 404, url })).toBe('broken')
    expect(verdict(url, { status: 410, url })).toBe('broken')
    expect(verdict(url, { status: 403, url })).toBe('check by hand')
    expect(verdict(url, { status: 429, url })).toBe('check by hand')
    expect(verdict(url, null)).toBe('broken')
  })

  test('asks one site slowly, and tries again before calling a page broken', async () => {
    const asked: string[] = []
    let fails = 1
    const waits: number[] = []
    const results = await checkLinks(['https://a.se/1', 'https://a.se/2'], {
      get: async (url) => {
        asked.push(url)
        if (url.endsWith('2') && fails-- > 0) throw new Error('dropped')
        return { status: 200, url }
      },
      wait: async (ms) => void waits.push(ms),
    })
    expect(asked).toEqual(['https://a.se/1', 'https://a.se/2', 'https://a.se/2'])
    expect(results).toEqual([{ url: 'https://a.se/1', verdict: 'ok' }, { url: 'https://a.se/2', verdict: 'ok' }])
    expect(Math.min(...waits)).toBeGreaterThanOrEqual(1000)
  })
})

test('the deadline shown is the next one known, else the last one that passed', () => {
  expect(deadlinesAt('2026-12-29')).toMatchObject({ year: 2026, incomeTax: '2027-05-03', momsYearly: '2027-05-12', momsYearlyWithEuTrade: '2027-02-26' })
  expect(deadlinesAt('2027-05-03')).toMatchObject({ year: 2026 })
  expect(deadlinesAt('2028-01-01')).toMatchObject({ year: 2026 })
})
