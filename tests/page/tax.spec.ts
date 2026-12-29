import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { addPayout, dialog, openLog, openRow, row } from './log.ts'
import { expect, test } from './privacy-guard.ts'

const PASS = 'violet kettle orbit maple'
const LOCK = 'nine quiet copper boats'

const noAxeProblems = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([])
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
const button = (page: Page, name: string | RegExp) => page.getByRole('main').getByRole('button', { name })
const title = (page: Page) => page.getByRole('heading', { level: 1 })

/** The example's four platforms: 112,000 SEK before 8,500 SEK in fees. */
async function addExample(page: Page) {
  await addPayout(page, { platform: 'Design marketplace', date: '2027-03-11', currency: 'USD', earned: '5600', fee: '850' })
  await addPayout(page, { platform: 'Translation agency', date: '2027-03-11', currency: 'SEK', earned: '38000', fee: '' })
  await addPayout(page, { platform: 'Tutoring site', date: '2027-03-16', currency: 'SEK', earned: '12000', fee: '' })
  await addPayout(page, { platform: 'Testing platform', date: '2027-03-22', currency: 'SEK', earned: '6000', fee: '' })
}

const goToTax = async (page: Page) => {
  await page.getByRole('link', { name: 'Tax', exact: true }).click()
  await expect(title(page)).toBeFocused()
}

/** On a phone the settings are folded away once there is an estimate. */
async function openSettings(page: Page) {
  const change = button(page, 'Change settings')
  if (await change.isVisible()) await change.click()
}

async function type(page: Page, label: string, text: string) {
  await openSettings(page)
  await page.getByLabel(label, { exact: true }).fill(text)
  await page.getByLabel(label, { exact: true }).press('Enter')
}

/** Clicks, because `check` looks at the button again afterwards, and “No company” takes the questions away. */
async function choose(page: Page, name: string, group = 'How you work') {
  await openSettings(page)
  await page.getByRole('group', { name: group }).getByRole('radio', { name, exact: true }).click()
}

async function addCost(page: Page, what: string, amount: string) {
  await button(page, 'Add or edit costs').click()
  await dialog(page).getByRole('button', { name: 'Add a cost' }).click()
  await dialog(page).getByLabel('What').last().fill(what)
  await dialog(page).getByLabel('SEK').last().fill(amount)
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(dialog(page)).toBeHidden()
}

test('no figure is shown until you say how you work and when you were born', async ({ page }) => {
  await openLog(page)
  await addExample(page)
  await goToTax(page)
  await expect(title(page)).toHaveText('Tax estimate')
  await expect(page.getByText('Left to set aside')).toHaveCount(0)
  await noAxeProblems(page)
  await choose(page, 'Own firm, F-skatt')
  await expect(page.getByText('Enter your birth year to see the estimate.')).toBeVisible()
  await type(page, 'Birth year', '85')
  await expect(page.getByText('Enter the year with four digits, such as 1985.')).toBeVisible()
  await type(page, 'Birth year', '1985')
  await expect(title(page)).toHaveText('Set aside about 48,000 SEK')
})

test('the example’s estimate: 34,000 SEK more on a profit of 100,000 SEK', async ({ page }) => {
  await openLog(page)
  await addExample(page)
  await goToTax(page)
  await choose(page, 'Own firm, F-skatt')
  await type(page, 'Birth year', '1985')
  await addCost(page, 'Laptop', '3 500')
  await expect(button(page, 'Add or edit costs')).toBeFocused()
  await expect(title(page)).toHaveText('Set aside about 46,000 SEK')
  await type(page, 'Preliminary tax paid so far', '12,000')
  await expect(title(page)).toHaveText('Set aside about 34,000 SEK more')
  await expect(page.getByLabel('Preliminary tax paid so far')).toHaveValue('12,000')
  for (const [name, amount] of [['Earned, before fees', '112,000'], ['Platform fees', '− 8,500'], ['Other costs', '− 3,500'], ['Profit', '100,000'], ['Egenavgifter', '21,728'], ['Municipal income tax', '24,300'], ['State income tax', '0'], ['Preliminary tax paid so far', '− 12,000'], ['Left to set aside', '34,028']] as const) {
    await expect(row(page, new RegExp(`^${name}`)).getByRole('cell').last(), name).toHaveText(amount)
  }
  await expect(row(page, 'Egenavgifter')).toContainText('28.97% of 75,000, the profit after the 25% standard deduction')
  // The notice stands right under the figure.
  await expect(page.locator('h1 + p')).toContainText('A rough estimate, not tax advice. It uses Skatteverket’s 2027 rates and leaves out some deductions, so your real tax will differ. Check with Skatteverket or an accountant before you declare or pay.')
  await expect(page.getByRole('link', { name: 'Amounts and percentages for 2027' })).toHaveAttribute('href', /^https:\/\/www\.skatteverket\.se\/.*2027/)
  await noAxeProblems(page)
  await fits(page)
  await page.reload()
  await expect(title(page)).toHaveText('Set aside about 34,000 SEK more')
})

test('a salary beside the firm can bring state income tax', async ({ page }) => {
  await openLog(page)
  await addPayout(page, { platform: 'Agency', currency: 'SEK', earned: '100000', fee: '' })
  await goToTax(page)
  await type(page, 'Birth year', '1985')
  await expect(page.getByLabel('Yearly salary before tax')).toHaveCount(0)
  await choose(page, 'Own firm and a job, FA-skatt')
  await type(page, 'Yearly salary before tax', '380 000')
  await expect(row(page, 'State income tax')).toContainText('Your salary and profit together are below the limit, 660,300')
  await type(page, 'Yearly salary before tax', '600 000')
  await expect(row(page, 'State income tax')).toContainText('20% of 14,700, the part above the limit, 660,300')
  await expect(row(page, 'State income tax').getByRole('cell').last()).toHaveText('2,940')
})

test('older people, pension and your own municipal rate', async ({ page }) => {
  await openLog(page)
  await addPayout(page, { platform: 'Agency', currency: 'SEK', earned: '100000', fee: '' })
  await goToTax(page)
  await choose(page, 'Own firm, F-skatt')
  await type(page, 'Birth year', '1950')
  await expect(row(page, 'Egenavgifter')).toContainText('10.21% of 90,000')
  await expect(page.getByLabel('Pension or sickness compensation')).toHaveCount(0)
  await type(page, 'Birth year', '1985')
  await page.getByLabel('Pension or sickness compensation').selectOption('Full pension all year')
  await expect(row(page, 'Egenavgifter')).toContainText('10.21% of 90,000')
  await page.getByLabel('Pension or sickness compensation').selectOption('No')
  await type(page, 'Municipal tax rate', '3')
  await expect(page.getByText('Check the rate. It is usually between 28% and 36%.')).toBeVisible()
  await expect(row(page, 'Municipal income tax')).toContainText('32.40% of 75,000')
  await type(page, 'Municipal tax rate', '29,98')
  await expect(row(page, 'Municipal income tax')).toContainText('29.98% of 75,000')
  await type(page, 'Municipal tax rate', '')
  await expect(page.getByLabel('Municipal tax rate')).toHaveValue('32.40')
})

test('without a company there is no estimate, only the income per payer', async ({ page }) => {
  await openLog(page)
  await addExample(page)
  await goToTax(page)
  await choose(page, 'No company')
  await expect(title(page)).toHaveText('No estimate without a company')
  await expect(page.getByRole('link', { name: 'Rules for selling services without a company' })).toBeVisible()
  await expect(page.getByRole('rowheader')).toHaveText(['Design marketplace', 'Translation agency', 'Tutoring site', 'Testing platform', 'Total'])
  await expect(row(page, 'Design marketplace').getByRole('cell')).toHaveText('56,000')
  await expect(row(page, 'Total').getByRole('cell')).toHaveText('112,000')
  await expect(page.getByText('Set aside')).toHaveCount(0)
  await noAxeProblems(page)
  await fits(page)
  await button(page, 'I have a company, change this').click()
  await expect(page.getByRole('radio', { name: 'No company' })).toBeFocused()
  await choose(page, 'Own firm, F-skatt')
  await expect(page.getByText('Enter your birth year to see the estimate.')).toBeVisible()
})

test('moms shows only when you are registered, sorted by who the buyer is', async ({ page }) => {
  await openLog(page)
  await addExample(page)
  await goToTax(page)
  await choose(page, 'Own firm, F-skatt')
  await type(page, 'Birth year', '1985')
  await expect(page.getByText('You may have to register even below 120,000 SEK')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'For your moms return' })).toHaveCount(0)
  await choose(page, 'Yes', 'Registered for moms?')
  await expect(page.getByRole('heading', { name: 'For your moms return' })).toBeVisible()
  await expect(row(page, 'Not sorted yet')).toContainText('112,000')
  await button(page, 'Say who the buyer is').click()
  await expect(dialog(page)).toContainText('Your buyer is normally whoever your contract is with, which can be the platform or its client. Check the platform’s terms.')
  await noAxeProblems(page)
  await dialog(page).getByLabel('Design marketplace').selectOption('Company in another EU country')
  await dialog(page).getByLabel('Translation agency').selectOption('Company outside the EU')
  await dialog(page).getByLabel('Testing platform').selectOption('Company outside the EU')
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(row(page, 'Companies in other EU countries')).toContainText('56,000')
  await expect(row(page, 'Companies in other EU countries')).toContainText('Box 39')
  await expect(row(page, 'Companies outside the EU')).toContainText('44,000')
  await expect(row(page, 'Companies outside the EU')).toContainText('Box 40')
  await expect(row(page, 'Not sorted yet')).toContainText('12,000')
  await expect(row(page, 'Not sorted yet')).toContainText('Tutoring site')
  await noAxeProblems(page)
  await fits(page)

  await button(page, 'Add or edit costs').click()
  await expect(dialog(page)).toContainText('Platform fees are already counted. Leave out moms that you deduct.')
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toBeHidden()

  // One payout can have another buyer than its platform.
  await page.getByRole('link', { name: 'Payouts', exact: true }).click()
  await openRow(page, 'Testing platform')
  await button(page, 'Edit').click()
  await expect(dialog(page).getByLabel('Buyer for moms')).toContainText('As for the platform: company outside the EU')
  await dialog(page).getByLabel('Buyer for moms').selectOption('Buyer in Sweden')
  await dialog(page).getByRole('button', { name: 'Save changes' }).click()
  await expect(dialog(page)).toBeHidden()
  await goToTax(page)
  await expect(row(page, 'Companies outside the EU')).toContainText('38,000')
  await expect(row(page, 'Buyers in Sweden')).toContainText('6,000')
  await expect(row(page, 'Buyers in Sweden')).toContainText('the estimate counts any moms in these payouts as income')
})

test('payouts without a rate are named, and a year without figures gets no estimate', async ({ page }) => {
  await openLog(page)
  await addPayout(page, { platform: 'Agency', currency: 'SEK', earned: '100000', fee: '' })
  await addPayout(page, { platform: 'Agency', currency: 'USD', date: '2027-02-10', earned: '100', fee: '' })
  await addPayout(page, { platform: 'Old client', currency: 'SEK', date: '2025-06-01', earned: '5000', fee: '' })
  await goToTax(page)
  await choose(page, 'Own firm, F-skatt')
  await type(page, 'Birth year', '1985')
  await expect(page.getByText('1 payout has no rate yet and isn’t counted, so the estimate is too low.')).toBeVisible()
  await openSettings(page)
  await page.getByLabel('Income year').selectOption('2025')
  await expect(title(page)).toHaveText('No estimate for 2025')
  await expect(page.getByText('Left to set aside')).toHaveCount(0)
  await page.getByLabel('Income year').selectOption('2026')
  await choose(page, 'Own firm, F-skatt')
  await expect(title(page)).toHaveText('Nothing to set aside for 2026')
  await expect(page.getByText('It uses Skatteverket’s 2026 rates')).toBeVisible()
})

test('costs can be changed and removed, and unclear amounts are asked about', async ({ page }) => {
  await openLog(page)
  await addPayout(page, { platform: 'Agency', currency: 'SEK', earned: '100000', fee: '' })
  await goToTax(page)
  await choose(page, 'Own firm, F-skatt')
  await type(page, 'Birth year', '1985')
  await addCost(page, 'Laptop', '9000')
  await addCost(page, 'Phone', '499.50')
  await expect(row(page, 'Other costs').getByRole('cell').last()).toHaveText('− 9,500')
  await button(page, 'Add or edit costs').click()
  await dialog(page).getByRole('button', { name: 'Remove Laptop' }).click()
  await dialog(page).getByLabel('SEK').fill('1,234')
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(dialog(page).getByText(/can mean two amounts/)).toBeVisible()
  await expect(dialog(page).getByLabel('SEK')).toBeFocused()
  await noAxeProblems(page)
  await dialog(page).getByLabel('SEK').fill('1234')
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(row(page, 'Other costs').getByRole('cell').last()).toHaveText('− 1,234')
})

test('tax details are encrypted with the lock on, counted as not backed up, and restored', async ({ page, privacy }) => {
  privacy.keepSecret('Zebra laptop', '73914', '1985')
  await openLog(page)
  await addPayout(page, { platform: 'Agency', currency: 'SEK', earned: '100000', fee: '' })
  const backUp = async () => {
    await page.getByRole('banner').getByRole('button', { name: /^Back up/ }).click()
    await dialog(page).getByLabel('Passphrase', { exact: true }).fill(PASS)
    await dialog(page).getByLabel('Type it again').fill(PASS)
    const [download] = await Promise.all([page.waitForEvent('download'), dialog(page).getByRole('button', { name: 'Save backup' }).click()])
    await dialog(page).getByRole('button', { name: 'I have the file' }).click()
    await expect(dialog(page)).toBeHidden()
    return readFileSync(await download.path(), 'utf8')
  }
  await backUp()
  await expect(page.getByRole('banner').getByRole('button', { name: /^Back up/ })).toHaveCount(0)
  await goToTax(page)
  await choose(page, 'Own firm, F-skatt')
  await type(page, 'Birth year', '1985')
  await type(page, 'Preliminary tax paid so far', '73914')
  await addCost(page, 'Zebra laptop', '100')
  await expect(page.getByRole('banner')).toContainText('Tax details not backed up.')
  const file = await backUp()
  await expect(page.getByRole('banner')).not.toContainText('not backed up')

  await page.getByRole('link', { name: 'Backup and lock' }).click()
  await button(page, 'Set a passphrase').click()
  await dialog(page).getByLabel('Passphrase', { exact: true }).fill(LOCK)
  await dialog(page).getByLabel('Type it again').fill(LOCK)
  await dialog(page).getByRole('button', { name: 'Lock the log' }).click()
  await expect(page.getByText('The lock is on', { exact: true })).toBeVisible()
  const stored = await page.evaluate(async () => {
    const wait = <T,>(request: IDBRequest<T>) => new Promise<T>((resolve) => (request.onsuccess = () => resolve(request.result)))
    const db = await wait(indexedDB.open('paid-in-kronor'))
    const all = await wait(db.transaction('settings').objectStore('settings').getAll())
    db.close()
    return JSON.stringify(all, (_key, value) => (value instanceof Uint8Array ? new TextDecoder().decode(value) : value))
  })
  for (const secret of ['Zebra', '73914', '1985']) expect(stored).not.toContain(secret)

  // Changing something while locked keeps it encrypted, and the backup brings the old answer back.
  await goToTax(page)
  await type(page, 'Preliminary tax paid so far', '5')
  await expect(page.getByRole('banner')).toContainText('Tax details not backed up.')
  await page.getByRole('link', { name: 'Backup and lock' }).click()
  await button(page, 'Restore a backup').click()
  await dialog(page).getByLabel('Backup file').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(file) })
  await dialog(page).getByLabel('Passphrase', { exact: true }).fill(PASS)
  await dialog(page).getByRole('button', { name: 'Open backup' }).click()
  await expect(dialog(page)).toContainText('Your tax details here are different, and are replaced too.')
  await dialog(page).getByRole('button', { name: 'Replace 1 payout' }).click()
  await expect(dialog(page)).toBeHidden()
  await goToTax(page)
  await openSettings(page)
  await expect(page.getByLabel('Preliminary tax paid so far')).toHaveValue('73,914')
})

test('paying more than the estimate is said plainly', async ({ page }) => {
  await openLog(page)
  await addPayout(page, { platform: 'Agency', currency: 'SEK', earned: '100000', fee: '' })
  await goToTax(page)
  await choose(page, 'Own firm, F-skatt')
  await type(page, 'Birth year', '1985')
  await type(page, 'Preliminary tax paid so far', '50000')
  await expect(title(page)).toHaveText('Nothing more to set aside')
  await expect(row(page, 'Paid more than the estimate')).toContainText('3,972')
})

test('the tax page works with the keyboard alone', async ({ page, browserName }) => {
  const next = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
  const goTo = async (target: ReturnType<Page['getByRole']>) => {
    for (let i = 0; i < 40; i++) {
      if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return
      await page.keyboard.press(next)
    }
    throw new Error('Tab never got there')
  }
  await openLog(page)
  await addPayout(page, { platform: 'Agency', currency: 'SEK', earned: '100000', fee: '' })
  await goTo(page.getByRole('link', { name: 'Tax', exact: true }))
  await page.keyboard.press('Enter')
  await expect(title(page)).toBeFocused()
  await goTo(page.getByRole('radio', { name: 'Own firm, F-skatt' }))
  await page.keyboard.press('Space')
  await expect(page.getByRole('radio', { name: 'Own firm, F-skatt' })).toBeChecked()
  await goTo(page.getByLabel('Birth year'))
  await page.keyboard.type('1985')
  await page.keyboard.press(next)
  await expect(title(page)).toHaveText('Set aside about 46,000 SEK')
  await goTo(button(page, 'Add or edit costs'))
  await page.keyboard.press('Enter')
  await expect(dialog(page).getByLabel('What')).toBeFocused()
  await page.keyboard.type('Laptop')
  await page.keyboard.press(next)
  await page.keyboard.type('10000')
  await page.keyboard.press('Enter')
  await expect(title(page)).toHaveText('Set aside about 41,000 SEK')
})

test('typing on while an answer is being saved loses nothing', async ({ page }) => {
  await openLog(page)
  await addPayout(page, { platform: 'Agency', currency: 'SEK', earned: '1000', fee: '' })
  await goToTax(page)
  const field = page.getByLabel('Preliminary tax paid so far')
  if (!(await field.isVisible())) await choose(page, 'Own firm, F-skatt')
  await field.evaluate((input: HTMLInputElement) => {
    const write = (text: string) => {
      input.value = text
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    write('1000')
    input.dispatchEvent(new Event('change', { bubbles: true }))
    write('2500')
  })
  // Longer than the save takes.
  await page.waitForTimeout(300)
  await expect(field).toHaveValue('2500')
  await field.fill('25000')
  await field.press('Enter')
  await expect(field).toHaveValue('25,000')
})
