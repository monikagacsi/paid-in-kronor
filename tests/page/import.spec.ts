import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { addPayout, dialog, openLog, openRow, row } from './log.ts'
import { expect, test } from './privacy-guard.ts'

/** The example's file: 12 payouts, one already added by hand and one without a currency. */
const FEBRUARY = `completed_on,item,"gross, ccy",ccy,platform_fee
2027-02-24,"Icon set, order 98",150.00,USD,30.00
2027-02-18,"Menu layout, order 93",95.00,USD,19.00
2027-02-12,"Poster, order 88",60.00,USD,12.00
2027-02-09,"Book cover, order 84",280.00,USD,56.00
2027-02-08,Banner,20.00,USD,4.00
2027-02-07,Badge,21.00,USD,4.20
2027-02-06,Sticker,22.00,USD,4.40
2027-02-05,Flyer,75.00,,15.00
2027-02-04,Label,23.00,USD,4.60
2027-02-03,Business card,40.00,USD,8.00
2027-02-02,Räksmörgås,24.00,USD,4.80
2027-02-01,<img src=x onerror=alert(1)>,25.00,USD,5.00
`
const noAxeProblems = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([])
const noSideways = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)

const button = (page: Page, name: string | RegExp) => page.getByRole('main').getByRole('button', { name })
const title = (page: Page) => page.getByRole('heading', { level: 1 })

async function choose(page: Page, text: string | Buffer, name = 'february.csv') {
  await page.locator('input[type=file]').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(text as string) })
}

async function startImport(page: Page, text: string | Buffer, platform: string, name?: string) {
  await page.getByRole('link', { name: 'Import', exact: true }).click()
  await choose(page, text, name)
  const known = page.getByRole('radio', { name: new RegExp(`^${platform}`) })
  if (await known.count()) await known.check()
  else {
    const fresh = page.getByRole('radio', { name: /^A new platform/ })
    if (await fresh.count()) await fresh.check()
    await page.getByLabel('Platform name').fill(platform)
  }
  await button(page, 'Continue').click()
}

const openWithCard = async (page: Page) => {
  await openLog(page)
  await addPayout(page, { platform: 'Design marketplace', date: '2027-02-03', currency: 'USD', earned: '40', note: 'Card' })
}

test('the example’s file: two questions, ten payouts, and a way back', async ({ page }) => {
  await openWithCard(page)
  await startImport(page, FEBRUARY, 'Design marketplace')
  await expect(title(page)).toHaveText('Check your first file from Design marketplace')
  await expect(title(page)).toBeFocused()
  await expect(page.getByText('We found 12 payouts in february.csv.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Two need an answer' })).toBeVisible()
  await expect(page.getByText('3 February, Business card, 40.00 USD. You added the same amount by hand.')).toBeVisible()
  await expect(page.getByText('5 February, Flyer, 75.00. The file leaves the currency empty.')).toBeVisible()
  await expect(page.getByRole('columnheader', { name: /Date paid/ })).toContainText('from “completed_on”')
  await expect(row(page, 'Icon set, order 98')).toContainText('150.00 USD')
  await expect(page.getByText('10 of these have no rate yet')).toContainText('Rates here begin on 3 March 2027')
  await expect(page.getByText('The two unanswered ones won’t be added.')).toBeVisible()
  await noAxeProblems(page)
  await noSideways(page)

  await button(page, 'Show the other 6').click()
  await expect(row(page, 'Räksmörgås')).toHaveCount(1)
  await expect(row(page, '<img src=x onerror=alert(1)>')).toHaveCount(1)

  await button(page, 'Add 10 payouts').click()
  await expect(title(page)).toHaveText('February 2027')
  await expect(page.getByRole('status')).toContainText('10 payouts added')
  await expect(page.getByRole('status')).toContainText('From february.csv, Design marketplace.')
  await expect(page.getByRole('rowheader')).toHaveCount(12)
  await openRow(page, '150.00 USD')
  await expect(page.getByText(/entered 22 March 2027, from february\.csv/)).toBeVisible()

  await button(page, 'Undo import').click()
  await expect(page.getByRole('rowheader')).toHaveCount(2)
  await expect(page.getByRole('status')).toContainText('10 payouts removed')
  await button(page, 'Undo').click()
  await expect(page.getByRole('rowheader')).toHaveCount(12)
  await page.reload()
  await expect(page.getByRole('rowheader')).toHaveCount(12)
})

test('answers change what is added', async ({ page }) => {
  await openWithCard(page)
  await startImport(page, FEBRUARY, 'Design marketplace')
  await button(page, 'Skip it').click()
  await expect(page.getByRole('heading', { name: 'One needs an answer' })).toBeVisible()
  await button(page, 'Another currency').click()
  await page.getByLabel('Currency', { exact: true }).selectOption('EUR')
  await button(page, 'Use this currency').click()
  await expect(page.getByRole('heading', { name: /an answer/ })).toHaveCount(0)
  await button(page, 'Add 11 payouts').click()
  await expect(page.getByRole('status')).toContainText('11 payouts added')
  await expect(row(page, '75.00 EUR')).toHaveCount(1)
})

test('nothing is saved before “Add payouts”', async ({ page }) => {
  await openWithCard(page)
  await startImport(page, FEBRUARY, 'Design marketplace')
  await button(page, 'Cancel').click()
  await expect(title(page)).toHaveText('Import payouts from a file')
  await startImport(page, FEBRUARY, 'Design marketplace')
  await page.reload()
  await page.getByRole('link', { name: 'Payouts', exact: true }).click()
  await expect(page.getByRole('rowheader')).toHaveCount(2)
})

test('the second file from a platform skips the column check, and the same file finds only duplicates', async ({ page }) => {
  await openLog(page)
  await page.getByRole('link', { name: 'Import a file' }).click()
  await startImport(page, FEBRUARY, 'Design marketplace')
  await button(page, 'USD').click()
  await button(page, 'Add 12 payouts').click()
  await expect(page.getByRole('status')).toContainText('12 payouts added')

  await page.getByRole('link', { name: 'Import', exact: true }).click()
  await expect(page.getByRole('radio', { name: /^Design marketplace/ })).toHaveAccessibleName(/Remembered/)
  await choose(page, FEBRUARY)
  await expect(page.getByRole('radio', { name: /^Design marketplace/ })).toBeChecked()
  await button(page, 'Continue').click()
  await expect(title(page)).toHaveText('Check the payouts from Design marketplace')
  await expect(page.getByRole('heading', { name: 'Did we read the columns correctly?' })).toHaveCount(0)
  await expect(page.getByText('Are these 11 already in your log?')).toBeVisible()
  await button(page, 'USD').click()
  await expect(page.getByText('Are these 12 already in your log?')).toBeVisible()
  await expect(button(page, /^Add \d/)).toHaveCount(0)
  await button(page, 'Skip all 12').click()
  await expect(page.getByText('There is nothing to add.')).toBeVisible()
})

test('unclear dates are asked about once', async ({ page }) => {
  await openLog(page)
  await page.goto('/#import')
  await startImport(page, 'Date;Job;Amount;Currency\n03/02/2027;Logo;1 320,00;EUR\n04/02/2027;Flyer;75,00;EUR\n', 'Agency')
  await expect(page.getByText('Is 03/02/2027 3 February or 2 March?')).toBeVisible()
  await button(page, '3 February').click()
  await expect(row(page, 'Logo')).toContainText('3 Feb 2027')
  await expect(row(page, 'Logo')).toContainText('1,320.00 EUR')
  await button(page, 'Add 2 payouts').click()
  await startImport(page, 'Date;Job;Amount;Currency\n05/02/2027;Card;10,00;EUR\n', 'Agency')
  await expect(row(page, 'Card')).toContainText('5 Feb 2027')
})

test('a column can be changed, and one that isn’t recognised is asked for', async ({ page }) => {
  await openLog(page)
  await page.goto('/#import')
  await startImport(page, 'a,b,c,d\n2027-03-03,Logo,320.00,64.00\n', 'Odd site')
  await expect(page.getByText('Which column is what you earned?')).toBeVisible()
  await expect(button(page, /^Add \d/)).toHaveCount(0)
  await page.getByLabel('Earned', { exact: true }).selectOption('c')
  await page.getByLabel('Fee', { exact: true }).selectOption('d')
  await page.getByLabel('What it was for').selectOption('b')
  await button(page, 'Use these columns').click()
  await button(page, 'USD').click()
  await expect(row(page, 'Logo')).toContainText('320.00 USD')
  await button(page, 'Change a column').click()
  await page.getByLabel('Fee', { exact: true }).selectOption('Not in the file')
  await button(page, 'Use these columns').click()
  await button(page, 'Add 1 payout').click()
  await expect(row(page, 'Odd site')).toContainText('3,200.00')
  await expect(page.getByRole('banner')).toContainText('Stored on this device only. 1 payout not backed up')
})

test('rows that can’t be read are fixed here or left out', async ({ page }) => {
  await openLog(page)
  await page.goto('/#import')
  await startImport(page, 'date,item,amount,currency\n2027-02-24,Logo,320.00,USD\n,Flyer,75.00,USD\n,Card,40.00,USD\n', 'Agency')
  await expect(page.getByText('2 of 3 rows have no date')).toBeVisible()
  await button(page, 'Fix row 3').click()
  await expect(dialog(page).getByLabel('Earned', { exact: true })).toHaveValue('75.00')
  await expect(dialog(page).getByLabel('Date paid')).toHaveValue('')
  await noAxeProblems(page)
  await dialog(page).getByLabel('Date paid').fill('2027-02-20')
  await dialog(page).getByRole('button', { name: 'Use this payout' }).click()
  await expect(page.getByText('1 of 3 rows has no date')).toBeVisible()
  await expect(row(page, 'Flyer')).toContainText('20 Feb 2027')
  await button(page, 'Leave it out').click()
  await button(page, 'Add 2 payouts').click()
  await expect(page.getByRole('status')).toContainText('2 payouts added')
})

test('a file that isn’t a CSV is refused in plain words', async ({ page }) => {
  await openLog(page)
  await page.goto('/#import')
  await choose(page, '%PDF-1.7', 'payouts.pdf')
  await expect(page.getByRole('alert')).toContainText('We can’t read payouts.pdf')
  await choose(page, 'date,item,amount\n2027-02-24,"Logo,320.00\n2027-02-25,Flyer,75.00\n', 'broken.csv')
  await expect(page.getByRole('alert')).toContainText('broken.csv is damaged')
  await noAxeProblems(page)
  await button(page, 'Add by hand').click()
  await dialog(page).getByLabel('Platform').fill('Agency')
  await dialog(page).getByLabel('Earned', { exact: true }).fill('10')
  await dialog(page).getByRole('button', { name: 'Add payout' }).click()
  await expect(title(page)).toHaveText('March 2027')
})

test('Continue without a file or platform says what is missing', async ({ page }) => {
  await openLog(page)
  await page.goto('/#import')
  await button(page, 'Continue').click()
  await expect(page.getByRole('alert')).toContainText('Choose a file first')
  await choose(page, FEBRUARY)
  await button(page, 'Continue').click()
  await expect(page.getByLabel('Platform name')).toHaveAccessibleDescription('Enter the platform’s name')
})

test('a file can be dropped on the page', async ({ page }) => {
  await openLog(page)
  await page.goto('/#import')
  const data = await page.evaluateHandle((text) => {
    const transfer = new DataTransfer()
    transfer.items.add(new File([text], 'dropped.csv'))
    return transfer
  }, FEBRUARY)
  await page.getByText('Or drop').dispatchEvent('drop', { dataTransfer: data })
  await expect(page.getByText('dropped.csv')).toBeVisible()
})

test('10,000 rows go in, and out again', async ({ page }) => {
  await openLog(page)
  await page.goto('/#import')
  const lines = Array.from({ length: 10_000 }, (_, i) => `2026-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')},Task ${i},${(i % 900) + 1}.50,USD`)
  await startImport(page, `date,item,amount,currency\n${lines.join('\n')}`, 'Micro tasks')
  await button(page, 'Add 10,000 payouts').click()
  await expect(page.getByRole('status')).toContainText('10,000 payouts added', { timeout: 15_000 })
  await button(page, 'Undo import').click()
  await expect(page.getByRole('status')).toContainText('10,000 payouts removed', { timeout: 15_000 })
})

test('an import that can’t be saved adds nothing', async ({ page }) => {
  await openWithCard(page)
  await startImport(page, FEBRUARY, 'Design marketplace')
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    let left = 5
    IDBObjectStore.prototype.put = function (...args) {
      if (!left--) throw new DOMException('Full', 'QuotaExceededError')
      return put.apply(this, args)
    }
  })
  await button(page, 'Add 10 payouts').click()
  await expect(page.getByRole('alert')).toContainText('Nothing was added')
  await page.reload()
  await page.getByRole('link', { name: 'Payouts', exact: true }).click()
  await expect(page.getByRole('rowheader')).toHaveCount(2)
})

test('an earlier import can still be undone, and an edited payout remembers its file', async ({ page }) => {
  await openWithCard(page)
  await startImport(page, FEBRUARY, 'Design marketplace')
  await button(page, 'Add 10 payouts').click()
  await openRow(page, '150.00 USD')
  await page.getByRole('button', { name: 'Edit' }).click()
  await dialog(page).getByLabel('Earned', { exact: true }).fill('151')
  await dialog(page).getByRole('button', { name: /^Save/ }).click()
  await expect(dialog(page)).toBeHidden()
  await page.reload()
  await page.getByRole('link', { name: 'Import', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Earlier imports' })).toBeVisible()
  await expect(page.getByText('10 payouts, Design marketplace, 22 March 2027')).toBeVisible()
  await button(page, 'Undo import').click()
  await expect(page.getByRole('status')).toContainText('10 payouts removed')
  await expect(page.getByRole('heading', { name: 'Earlier imports' })).toHaveCount(0)
})

test('import leaves nothing in any request, and nothing readable behind the lock', async ({ page, privacy }) => {
  privacy.keepSecret('Zebra Studio', 'logo-order-118', '7391.42', 'secret-file')
  await openLog(page)
  await page.goto('/#backup')
  await button(page, 'Set a passphrase').click()
  await dialog(page).getByLabel('Passphrase', { exact: true }).fill('nine quiet copper boats')
  await dialog(page).getByLabel('Type it again').fill('nine quiet copper boats')
  await dialog(page).getByRole('button', { name: 'Lock the log' }).click()
  await expect(page.getByText('The lock is on', { exact: true })).toBeVisible()
  await startImport(page, 'date,item,amount,currency\n2027-02-24,logo-order-118,7391.42,USD\n', 'Zebra Studio', 'secret-file.csv')
  await button(page, 'Add 1 payout').click()
  await expect(page.getByRole('status')).toContainText('1 payout added')
  const stored = await page.evaluate(async () => {
    const wait = <T,>(request: IDBRequest<T>) => new Promise<T>((resolve) => (request.onsuccess = () => resolve(request.result)))
    const db = await wait(indexedDB.open('paid-in-kronor'))
    const parts = await Promise.all(['payouts', 'settings'].map((name) => wait(db.transaction(name).objectStore(name).getAll())))
    db.close()
    return JSON.stringify(parts, (_key, value) => (value instanceof Uint8Array ? new TextDecoder().decode(value) : value))
  })
  for (const secret of ['Zebra', 'logo-order', 'secret-file', 'item']) expect(stored).not.toContain(secret)
  await page.reload()
  await page.getByLabel('Passphrase', { exact: true }).fill('nine quiet copper boats')
  await page.getByRole('button', { name: 'Open the log' }).click()
  await page.getByRole('link', { name: 'Import', exact: true }).click()
  await expect(page.getByRole('radio', { name: /^Zebra Studio/ })).toHaveAccessibleName(/Remembered/)
})

test('import works with the keyboard alone', async ({ page, browserName }) => {
  const next = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
  const goTo = async (role: 'button' | 'link' | 'textbox', name: string | RegExp) => {
    const target = page.getByRole(role, { name }).first()
    for (let i = 0; i < 40; i++) {
      if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return
      await page.keyboard.press(next)
    }
    throw new Error(`Tab never reached ${name}`)
  }
  await openLog(page)
  await goTo('link', 'Import a file')
  await page.keyboard.press('Enter')
  await expect(title(page)).toBeFocused()
  await goTo('button', 'Choose a file')
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Enter')])
  await chooser.setFiles({ name: 'february.csv', mimeType: 'text/csv', buffer: Buffer.from(FEBRUARY) })
  await expect(page.getByText('february.csv')).toBeVisible()
  await goTo('textbox', 'Platform name')
  await page.keyboard.type('Design marketplace')
  await page.keyboard.press('Enter')
  await expect(title(page)).toBeFocused()
  await goTo('button', 'USD')
  await page.keyboard.press('Enter')
  await goTo('button', 'Add 12 payouts')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Undo import' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status')).toContainText('12 payouts removed')
})
