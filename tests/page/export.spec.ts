import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { owner } from '../../src/owner.ts'
import { addMarch, addPayout, dialog, openLog } from './log.ts'
import { expect, test } from './privacy-guard.ts'

const noAxeProblems = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([])
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
const button = (page: Page, name: string | RegExp) => page.getByRole('main').getByRole('button', { name })
const title = (page: Page) => page.getByRole('heading', { level: 1 })

async function save(page: Page) {
  const [download] = await Promise.all([page.waitForEvent('download'), dialog(page).getByRole('button', { name: 'Save the CSV' }).click()])
  await expect(dialog(page)).toBeHidden()
  return { name: download.suggestedFilename(), text: readFileSync(await download.path(), 'utf8') }
}

/** Stands in for the browser's print window, and keeps what the page showed at that moment. */
async function watchPrint(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { prints: string[] }
    w.prints = []
    window.print = () => void w.prints.push(document.title)
  })
  return () => page.evaluate(() => (window as unknown as { prints: string[] }).prints)
}

test('a month as CSV holds the payouts on the screen, and says what it isn’t', async ({ page, privacy }) => {
  privacy.keepSecret('Tutoring site', '4478.20', 'order 118')
  await openLog(page)
  await addMarch(page)
  await button(page, 'Export March as CSV').click()
  await expect(dialog(page)).toContainText('5 payouts, 10,193.20 SEK after fees.')
  await expect(dialog(page)).toContainText('This report helps you keep track. It doesn’t replace your bookkeeping or your original documents, which you may need to keep for seven years.')
  await noAxeProblems(page)
  await fits(page)
  const { name, text } = await save(page)
  expect(name).toBe('paid-in-kronor-2027-03.csv')
  expect(text.split('\r\n')).toHaveLength(6)
  expect(text).toContain('Logo design, order 118')
  expect(text).toContain(';4478,20;')
  await expect(page.getByRole('status')).toContainText('paid-in-kronor-2027-03.csv')
  await expect(button(page, 'Export March as CSV')).toBeFocused()

  // The choice of decimals is kept for the next export, and the platform filter counts.
  await page.getByLabel('Show').selectOption('Tutoring site')
  await button(page, 'Export March as CSV').click()
  await expect(dialog(page)).toContainText('2 payouts from Tutoring site, 1,755.00 SEK after fees.')
  await dialog(page).getByRole('radio', { name: /^1234\.50/ }).check()
  const tutoring = await save(page)
  expect(tutoring.name).toBe('paid-in-kronor-2027-03-tutoring-site.csv')
  expect(tutoring.text.split('\r\n')).toHaveLength(3)
  expect(tutoring.text).toContain(',1053.00,')
  await button(page, 'Whole year').click()
  await button(page, 'Export 2027 as CSV').click()
  await expect(dialog(page).getByRole('radio', { name: /^1234\.50/ })).toBeChecked()
})

test('payouts without a rate are named before the export', async ({ page }) => {
  await openLog(page)
  await addMarch(page)
  await addPayout(page, { platform: 'Agency', currency: 'USD', date: '2027-03-01', earned: '100', fee: '' })
  await button(page, 'Export March as CSV').click()
  await expect(dialog(page)).toContainText('1 has no rate yet, so its SEK is empty.')
})

test('a PDF is made by the browser’s own print window, and holds only the report', async ({ page }) => {
  const prints = await watchPrint(page)
  await openLog(page)
  await addMarch(page)
  await button(page, 'Export March as PDF').click()
  await expect(dialog(page)).toContainText('Choose “Save as PDF” there')
  await dialog(page).getByRole('button', { name: 'Open the print window' }).click()
  await expect(dialog(page)).toBeHidden()
  await expect.poll(prints).toEqual(['paid-in-kronor-2027-03'])
  await expect(page.locator('.report')).toBeHidden()
  await page.emulateMedia({ media: 'print' })
  const report = page.locator('.report')
  await expect(report).toBeVisible()
  await expect(page.getByRole('banner')).toBeHidden()
  await expect(page.getByRole('main')).toBeHidden()
  await expect(report).toContainText('Payouts in March 2027')
  for (const text of ['Logo design, order 118', 'Documents/Payouts/2027', 'Riksbanken, 19 March 2027', 'Your bank', 'Total', '10,193.20', 'Rates: Sveriges Riksbank', 'It doesn’t replace your bookkeeping', 'Entered 22 March 2027']) await expect(report).toContainText(text)
  await page.emulateMedia({ media: 'screen' })
  // Printing another page later doesn't bring an old report back.
  await page.getByRole('link', { name: 'Tax', exact: true }).click()
  await expect(page.locator('.report')).toHaveCount(0)
})

test('a year’s report adds up each month', async ({ page }) => {
  await watchPrint(page)
  await openLog(page)
  await addMarch(page)
  await addPayout(page, { platform: 'Agency', currency: 'SEK', date: '2027-01-05', earned: '1000', fee: '100' })
  await page.goto('/#2027')
  await button(page, 'Export 2027 as PDF').click()
  await dialog(page).getByRole('button', { name: 'Open the print window' }).click()
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.report').getByRole('row', { name: /^January/ })).toContainText('900.00')
  await expect(page.locator('.report').getByRole('row', { name: /^March/ })).toContainText('10,193.20')
  await expect(page.locator('.report')).toContainText('11,093.20')
})

test('the pay and declare page leads to Skatteverket and never sends anything', async ({ page }) => {
  await openLog(page)
  await addMarch(page)
  await page.getByRole('link', { name: 'Pay and declare' }).click()
  await expect(title(page)).toHaveText('Pay and declare at Skatteverket')
  await expect(title(page)).toBeFocused()
  await expect(page.getByText('For 2026 the last day is 3 May 2027.')).toBeVisible()
  await expect(page.getByText('You can’t upload the CSV or PDF from this log.')).toBeVisible()
  for (const name of ['Open your tax account', 'How to pay', 'Get your OCR number', 'Declare your business', 'Files Skatteverket accepts']) {
    await expect(page.getByRole('link', { name })).toHaveAttribute('href', /^https:\/\/www\.skatteverket\.se\//)
  }
  await expect(page.getByRole('heading', { name: 'Moms' })).toHaveCount(0)
  await noAxeProblems(page)
  await fits(page)
  await button(page, 'Export for a bookkeeper').click()
  await expect(dialog(page)).toContainText('Send it together with the platforms’ own files, in the format you got them.')
  const { name, text } = await save(page)
  expect(name).toBe('paid-in-kronor-2027.csv')
  expect(text).toContain('Documents/Payouts/2027')
  await expect(button(page, 'Export for a bookkeeper')).toBeFocused()
})

test('moms, costs and other years change what the pay page says', async ({ page }) => {
  await openLog(page)
  await addPayout(page, { platform: 'Agency', currency: 'SEK', earned: '1000', fee: '' })
  await addPayout(page, { platform: 'Agency', currency: 'SEK', date: '2026-06-01', earned: '500', fee: '' })
  await page.goto('/#tax')
  const choose = async (group: string, name: string) => page.getByRole('group', { name: group }).getByRole('radio', { name, exact: true }).check()
  await choose('How you work', 'Own firm, F-skatt')
  await choose('Registered for moms?', 'Yes')
  await page.getByLabel('Birth year').fill('1985')
  await page.getByLabel('Birth year').press('Enter')
  await button(page, 'Add or edit costs').click()
  await dialog(page).getByLabel('What').fill('Laptop')
  await dialog(page).getByLabel('SEK').fill('100')
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(dialog(page)).toBeHidden()
  await page.getByRole('link', { name: 'Pay and declare' }).click()
  await expect(page.getByRole('heading', { name: 'Moms' })).toBeVisible()
  await expect(page.getByText('If you report moms once a year, the last day for 2026 is 12 May 2027, or 26 February 2027 if you trade with other EU countries.')).toBeVisible()
  await noAxeProblems(page)
  await fits(page)
  // The year is chosen in the window. The one being declared comes first.
  await button(page, 'Export as PDF').click()
  await expect(dialog(page).getByLabel('Year')).toHaveValue('2026')
  await dialog(page).getByLabel('Year').selectOption('2027')
  await expect(dialog(page)).toContainText('1 payout, 1,000.00 SEK after fees.')
  await page.keyboard.press('Escape')
  await button(page, 'Export for a bookkeeper').click()
  await expect(dialog(page)).toContainText('1 payout, 500.00 SEK after fees.')
  await expect(dialog(page).getByLabel('Year')).toHaveValue('2026')
  await dialog(page).getByLabel('Year').selectOption('2027')
  await expect(dialog(page)).toContainText('1 payout, 1,000.00 SEK after fees.')
  await expect(dialog(page)).toContainText('Your other costs, 100.00 SEK, aren’t in the file.')
  const { name, text } = await save(page)
  expect(name).toBe('paid-in-kronor-2027.csv')
  expect(text).toContain('Buyer for moms')
})

test('without a company the page points to the rules for that', async ({ page }) => {
  await openLog(page)
  await addPayout(page, { platform: 'Agency', currency: 'SEK', earned: '1000', fee: '' })
  await page.goto('/#tax')
  await page.getByRole('radio', { name: 'No company' }).click()
  await expect(title(page)).toHaveText('No estimate without a company')
  await page.getByRole('link', { name: 'Pay and declare' }).click()
  await expect(page.getByRole('link', { name: 'Rules for selling services without a company' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Declare your business' })).toHaveCount(0)
})

test('about and legal can be read by anyone, also when the log is locked', async ({ page }) => {
  await openLog(page)
  await page.getByRole('link', { name: 'About and legal' }).click()
  await expect(title(page)).toHaveText('About Paid in Kronor')
  await expect(title(page)).toBeFocused()
  for (const name of ['What this is', 'It isn’t bookkeeping', 'It isn’t tax or legal advice', 'Exchange rates', 'Your data', 'Liability', 'Law and contact']) await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
  await expect(page.getByText('This doesn’t limit liability for intent or gross negligence')).toBeVisible()
  if (owner.name) await expect(page.getByRole('main')).toContainText(owner.name)
  else await expect(page.getByText('Contact details are missing')).toBeVisible()
  await noAxeProblems(page)
  await fits(page)
  // A phone has no list of sections, but a link to one still works.
  const section = page.getByRole('link', { name: 'Liability' })
  if (await section.isVisible()) await section.click()
  else await page.goto('/#about-liability')
  await expect(title(page)).toHaveText('About Paid in Kronor')
  await expect(page.getByRole('heading', { name: 'Liability' })).toBeInViewport()

  await page.getByRole('link', { name: 'Backup and lock' }).click()
  await button(page, 'Set a passphrase').click()
  await dialog(page).getByLabel('Passphrase', { exact: true }).fill('nine quiet copper boats')
  await dialog(page).getByLabel('Type it again').fill('nine quiet copper boats')
  await dialog(page).getByRole('button', { name: 'Lock the log' }).click()
  await expect(page.getByText('The lock is on', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Open the log' })).toBeVisible()
  await page.getByRole('link', { name: 'About and legal' }).click()
  await expect(title(page)).toHaveText('About Paid in Kronor')
  await page.getByRole('link', { name: 'Back to the log' }).click()
  await expect(page.getByRole('button', { name: 'Open the log' })).toBeVisible()
})

test('exporting works with the keyboard alone', async ({ page, browserName }) => {
  const next = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
  await openLog(page)
  await addPayout(page, { platform: 'Agency', currency: 'SEK', earned: '1000', fee: '' })
  for (let i = 0; i < 40 && !(await button(page, 'Export March as CSV').evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press(next)
  await page.keyboard.press('Enter')
  await expect(dialog(page).getByRole('radio', { name: /^1234,50/ })).toBeFocused()
  await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')])
  await expect(button(page, 'Export March as CSV')).toBeFocused()
})
