import type { Locator, Page } from '@playwright/test'
import { expect } from './privacy-guard.ts'

/** Made-up rates that match the example, so its figures can be checked. 20 and 21 March 2027 are a weekend. */
export const madeUpRates = {
  source: 'Sveriges Riksbank',
  unit: 'SEK for 1 unit',
  calendarThrough: '2027-12-28',
  closedDays: [],
  dates: ['2027-03-03', '2027-03-11', '2027-03-16', '2027-03-19', '2027-03-22'],
  rates: {
    EUR: ['11.00', '11.00', '11.00', '11.00', '11.00'],
    GBP: ['13.00', '13.00', '13.00', '13.00', '13.00'],
    USD: ['10.00', '10.00', '10.00', '10.00', '10.00'],
  } as Record<string, string[]>,
}

/** Opens the log on Monday 22 March 2027, with the made-up rates. */
export async function openLog(page: Page, address = '/') {
  await page.clock.setFixedTime('2027-03-22T18:00:00+01:00')
  await page.route('**/rates.json', (route) => route.fulfill({ json: madeUpRates }))
  await page.goto(address)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
}

export type Typed = {
  platform?: string; date?: string; earned?: string; fee?: string; currency?: string; code?: string; rate?: string; bank?: string; note?: string; original?: string
}

export const dialog = (page: Page): Locator => page.getByRole('dialog')

export async function fillForm(page: Page, typed: Typed) {
  const form = dialog(page)
  if (typed.platform !== undefined) await form.getByLabel('Platform').fill(typed.platform)
  if (typed.date !== undefined) await form.getByLabel('Date paid').fill(typed.date)
  if (typed.currency !== undefined) await form.getByLabel('Currency', { exact: true }).selectOption(typed.currency)
  if (typed.code !== undefined) await form.getByLabel('Currency code').fill(typed.code)
  if (typed.earned !== undefined) await form.getByLabel('Earned', { exact: true }).fill(typed.earned)
  if (typed.fee !== undefined) await form.getByLabel('Fee', { exact: true }).fill(typed.fee)
  if (typed.note !== undefined || typed.original !== undefined) {
    const more = form.getByRole('button', { name: 'Note and where the original is saved' })
    if ((await more.getAttribute('aria-expanded')) === 'false') await more.click()
    if (typed.note !== undefined) await form.getByLabel('What it was for').fill(typed.note)
    if (typed.original !== undefined) await form.getByLabel('Where the original is saved').fill(typed.original)
  }
  if (typed.rate !== undefined) {
    await form.getByRole('button', { name: 'Type a rate' }).click()
    await form.getByLabel(/^SEK for 1/).fill(typed.rate)
  }
  if (typed.bank !== undefined) {
    await form.getByRole('button', { name: 'Enter bank amount' }).click()
    await form.getByLabel('SEK received').fill(typed.bank)
  }
}

export async function openForm(page: Page) {
  await page.getByRole('button', { name: /^Add (payout|your first payout)$/ }).click()
  await expect(dialog(page)).toBeVisible()
}

export async function addPayout(page: Page, typed: Typed) {
  await openForm(page)
  await fillForm(page, typed)
  await dialog(page).getByRole('button', { name: /^(Add payout|Save without a rate)$/ }).click()
  await expect(dialog(page)).toBeHidden()
}

/** The five payouts of the example's March page. */
export async function addMarch(page: Page) {
  await addPayout(page, { platform: 'Design marketplace', date: '2027-03-22', currency: 'USD', earned: '320.00', fee: '64.00', note: 'Logo design, order 118', original: 'Documents/Payouts/2027' })
  await addPayout(page, { platform: 'Tutoring site', date: '2027-03-20', currency: 'GBP', earned: '90.00', fee: '9.00' })
  await addPayout(page, { platform: 'Translation agency', date: '2027-03-16', currency: 'EUR', earned: '410.00', fee: '', bank: '4478.20' })
  await addPayout(page, { platform: 'Testing platform', date: '2027-03-11', currency: 'USD', earned: '140.00', fee: '' })
  await addPayout(page, { platform: 'Tutoring site', date: '2027-03-03', currency: 'GBP', earned: '60.00', fee: '6.00' })
}

/** A payout's own row, by the text it contains. */
export const row = (page: Page, text: string | RegExp): Locator => page.getByRole('row').filter({ has: page.getByRole('rowheader') }).filter({ hasText: text })

export async function openRow(page: Page, text: string | RegExp) {
  const button = row(page, text).getByRole('button')
  if ((await button.getAttribute('aria-expanded')) === 'false') await button.click()
}
