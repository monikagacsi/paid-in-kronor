import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { addMarch, dialog, openForm, openLog, openRow } from './log.ts'
import { expect, test } from './privacy-guard.ts'

// Goes through every page and dialog once. The other tests check what each of them does.
const RULES = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']

async function check(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze()
  expect.soft(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`), where).toEqual([])
  // 320 pixels is a 1280 pixel window at 400% zoom.
  const size = page.viewportSize()!
  await page.setViewportSize({ width: 320, height: size.height })
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${where} at 320 pixels`).toBe(0)
  await page.setViewportSize(size)
}

const main = (page: Page) => page.getByRole('main')
async function dialogs(page: Page, names: (string | RegExp)[]) {
  for (const name of names) {
    await main(page).getByRole('button', { name }).first().click()
    await expect(dialog(page)).toBeVisible()
    await check(page, `dialog “${name}”`)
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toBeHidden()
  }
}

test('every page and dialog passes the accessibility check, fits, and has its own title', async ({ page }) => {
  test.slow()
  await openLog(page)
  await expect(page).toHaveTitle('Paid in Kronor')
  await check(page, 'first visit')
  await openForm(page)
  await check(page, 'add a payout')
  await page.keyboard.press('Escape')
  await addMarch(page)
  await openRow(page, 'Design marketplace')
  await expect(page).toHaveTitle('March 2027 – Paid in Kronor')
  await check(page, 'month')
  await dialogs(page, ['Enter bank amount', 'Edit', 'Export March as CSV', 'Export March as PDF'])

  for (const [hash, title] of [['2027', '2027'], ['2027-01', 'January 2027'], ['import', 'Import'], ['tax', 'Tax'], ['pay', 'Pay and declare'], ['about', 'About and legal'], ['backup', 'Backup and lock']] as const) {
    await page.goto(`/#${hash}`)
    await expect(page).toHaveTitle(`${title} – Paid in Kronor`)
    await check(page, title)
  }
  await dialogs(page, ['Save a backup', 'Restore a backup', 'Set a passphrase', 'Delete everything'])

  await main(page).getByRole('button', { name: 'Set a passphrase' }).click()
  await dialog(page).getByLabel('Passphrase', { exact: true }).fill('nine quiet copper boats')
  await dialog(page).getByLabel('Type it again').fill('nine quiet copper boats')
  await dialog(page).getByRole('button', { name: 'Lock the log' }).click()
  await expect(page.getByText('The lock is on', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Open the log' })).toBeVisible()
  await expect(page).toHaveTitle('Locked – Paid in Kronor')
  await check(page, 'locked')
})

test('the keyboard can skip the menu, and stays on the same page', async ({ page, browserName }) => {
  await openLog(page)
  await addMarch(page)
  await page.goto('/#tax')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  const skip = page.getByRole('link', { name: 'Skip to content' })
  await expect(skip).not.toBeInViewport()
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab')
  await expect(skip).toBeFocused()
  await expect(skip).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(main(page)).toBeFocused()
  await expect(page).toHaveURL(/#tax$/)
  await expect(skip).not.toBeInViewport()
})

test('each table says what it holds', async ({ page }) => {
  await openLog(page)
  await addMarch(page)
  await expect(page.getByRole('table', { name: 'Payouts in March 2027' })).toBeVisible()
  await page.goto('/#2027')
  await expect(page.getByRole('table', { name: 'Payouts in 2027, by month' })).toBeVisible()
  await page.goto('/#tax')
  await page.getByRole('radio', { name: 'No company' }).click()
  await expect(page.getByRole('table', { name: 'Income per payer' })).toBeVisible()
  await page.getByRole('button', { name: 'I have a company, change this' }).click()
  await page.getByRole('radio', { name: 'Own firm, F-skatt', exact: true }).check()
  await page.getByRole('group', { name: 'Registered for moms?' }).getByRole('radio', { name: 'Yes', exact: true }).check()
  await page.getByLabel('Birth year').fill('1985')
  await page.getByLabel('Birth year').press('Enter')
  await expect(page.getByRole('table', { name: 'The estimate' })).toBeVisible()
  await expect(page.getByRole('table', { name: 'Sales by buyer, for your moms return' })).toBeVisible()
})

test('the site’s name leads home from every page, also before the first payout', async ({ page }) => {
  await openLog(page)
  const home = page.getByRole('banner').getByRole('link', { name: 'Paid in Kronor' })
  const heading = page.getByRole('heading', { level: 1 })
  const start = 'Keep track of what every platform pays you, in SEK'
  for (const link of [home, page.getByRole('link', { name: 'Back to the log' })]) {
    await page.getByRole('link', { name: 'About and legal' }).click()
    await expect(heading).toHaveText('About Paid in Kronor')
    await link.click()
    await expect(heading).toHaveText(start)
    await expect(heading).toBeFocused()
  }
  await addMarch(page)
  for (const hash of ['about', 'tax', 'import', 'pay', 'backup', '2026-11']) {
    await page.goto(`/#${hash}`)
    await expect(heading).not.toHaveText('March 2027')
    await home.click()
    await expect(heading).toHaveText('March 2027')
  }
})
