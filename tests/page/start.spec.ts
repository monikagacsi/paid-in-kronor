import AxeBuilder from '@axe-core/playwright'
import { headersFor, parseHeaders } from '../../tools/headers.ts'
import { readFileSync } from 'node:fs'
import { expect, test } from './privacy-guard.ts'

test('the page opens and asks only for its own files', async ({ page, privacy }) => {
  await page.goto('/')
  await expect(page.getByRole('banner')).toContainText('Paid in Kronor')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Keep track of what every platform pays you, in SEK')
  await page.waitForLoadState('networkidle')
  expect(privacy.addresses()).toContain('/')
})

test('the site’s own fonts are used', async ({ page, privacy }) => {
  await page.goto('/')
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready
    return [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family.replaceAll('"', ''))
  })
  expect(loaded).toContain('IBM Plex Sans')
  expect(loaded).toContain('Familjen Grotesk')
  expect(privacy.addresses().filter((address) => address.endsWith('.woff2')).length).toBeGreaterThanOrEqual(2)
})

test('the published headers are sent with the page', async ({ page }) => {
  const response = await page.goto('/')
  const wanted = headersFor(parseHeaders(readFileSync('public/_headers', 'utf8')), '/')
  expect(Object.keys(wanted)).toContain('Content-Security-Policy')
  for (const [name, value] of Object.entries(wanted)) expect(response!.headers()[name.toLowerCase()], name).toBe(value)
})

test('the page passes the automatic accessibility check', async ({ page }) => {
  await page.goto('/')
  const result = await new AxeBuilder({ page }).analyze()
  expect(result.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([])
})

test('nothing needs sideways scrolling', async ({ page }) => {
  await page.goto('/')
  const spare = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(spare).toBe(0)
})
