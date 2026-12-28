import AxeBuilder from '@axe-core/playwright'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { addMarch, addPayout, dialog, fillForm, madeUpRates, openForm, openLog, openRow, row } from './log.ts'
import { expect, test, watchPrivacy } from './privacy-guard.ts'

const noAxeProblems = async (page: import('@playwright/test').Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([])

test.describe('the first visit', () => {
  test('explains the page, and says who keeps the records', async ({ page }) => {
    await openLog(page)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Keep track of what every platform pays you, in SEK')
    await expect(page.getByRole('figure', { name: 'An example payout' })).toContainText('2,560.00')
    await expect(page.getByText('It also means we can’t bring them back.')).toBeVisible()
    await expect(page.getByText('made-up payouts')).toHaveCount(0)
  })

  test('the first payout opens its month, with the sum written out', async ({ page }) => {
    await openLog(page)
    await addPayout(page, { platform: 'Design marketplace', date: '2027-03-22', currency: 'USD', earned: '320.00', fee: '64.00', note: 'Logo design', original: 'Documents/2027' })
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('March 2027')
    const details = page.getByRole('group', { name: 'How it adds up' })
    for (const text of ['320.00', '− 64.00', '256.00', '× 10.00', '2,560.00', 'Riksbanken mid-rate, 22 March 2027']) await expect(details).toContainText(text)
    await expect(page.getByText('Original saved in Documents/2027')).toBeVisible()
    await expect(page.getByText('No. 1, entered 22 March 2027')).toBeVisible()
    await expect(row(page, 'Design marketplace').getByRole('button')).toBeFocused()
  })
})

test('a payout survives closing the browser', async ({ playwright, browserName, baseURL }) => {
  const folder = mkdtempSync(join(tmpdir(), 'browser-'))
  try {
    for (const visit of ['first', 'second']) {
      const context = await playwright[browserName].launchPersistentContext(folder, { baseURL: baseURL! })
      const guard = await watchPrivacy(context, baseURL!)
      const page = await context.newPage()
      await openLog(page)
      if (visit === 'first') await addPayout(page, { platform: 'Tutoring site', date: '2027-03-22', currency: 'GBP', earned: '60', fee: '6' })
      await expect(row(page, 'Tutoring site')).toContainText('702.00')
      expect(await guard.problems()).toEqual([])
      await context.close()
    }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test.describe('the March page of the example', () => {
  test.beforeEach(async ({ page }) => {
    await openLog(page)
    await addMarch(page)
  })

  test('adds up', async ({ page }) => {
    await expect(page.getByText('About 10,193 SEK after fees, from 4 platforms. They kept about 835 SEK.')).toBeVisible()
    await expect(page.getByRole('row', { name: /Total for March/ })).toContainText('10,193.20')
    await expect(row(page, '1,053.00')).toHaveCount(1)
    await expect(page.getByRole('rowheader').first()).toContainText('Design marketplace')
  })

  test('can show one platform', async ({ page }) => {
    await page.getByLabel('Show').selectOption('Tutoring site')
    await expect(page.getByText('About 1,755 SEK after fees, from Tutoring site. It kept about 195 SEK.')).toBeVisible()
    await expect(row(page, 'Design marketplace')).toHaveCount(0)
    await page.getByRole('button', { name: 'Whole year' }).click()
    await expect(row(page, 'March')).toContainText('1,755.00')
  })

  test('has a year with every month so far, and opens a month', async ({ page }) => {
    await page.getByRole('button', { name: 'Whole year' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('2027')
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
    await expect(page.getByRole('rowheader')).toHaveText([/January/, /February/, /March/, /Total for 2027/])
    await expect(page.getByRole('row', { name: /January/ }).getByRole('cell').first()).toContainText(/^0/)
    await expect(page.getByRole('row', { name: /Total for 2027/ })).toContainText('10,193.20')
    await page.getByRole('link', { name: 'March', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('March 2027')
  })

  test('moves between months, and Back works', async ({ page }) => {
    await page.getByRole('link', { name: 'February 2027' }).click()
    await expect(page.getByText('No payouts in February 2027.')).toBeVisible()
    await page.goBack()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('March 2027')
  })

  test('works for a screen reader, with stacked rows too', async ({ page }) => {
    await openRow(page, 'Design marketplace')
    await expect(page.getByRole('table')).toBeVisible()
    await expect(row(page, 'Design marketplace').getByRole('cell').first()).toHaveText('22 Mar')
    await noAxeProblems(page)
    await page.getByRole('button', { name: 'Whole year' }).click()
    await expect(row(page, 'March')).toBeVisible()
    await noAxeProblems(page)
  })

  test('never needs sideways scrolling', async ({ page }) => {
    const spare = () => page.evaluate(() => {
      const wide = [...document.querySelectorAll('body *')].filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === 'auto')
      return wide.length + document.documentElement.scrollWidth - document.documentElement.clientWidth
    })
    await openRow(page, 'Design marketplace')
    expect(await spare()).toBe(0)
    await page.getByRole('button', { name: 'Whole year' }).click()
    expect(await spare()).toBe(0)
  })
})

test.describe('the rate', () => {
  test('for a weekend is Friday’s, and says so', async ({ page }) => {
    await openLog(page)
    await addPayout(page, { platform: 'Tutoring site', date: '2027-03-20', currency: 'GBP', earned: '90', fee: '9' })
    await expect(page.getByRole('group', { name: 'How it adds up' })).toContainText('Riksbanken mid-rate, 19 March 2027')
    await expect(row(page, 'Tutoring site').getByText('Riksbanken, Fri 19 Mar')).toHaveCount(1)
  })

  test('can be missing: the payout waits outside the total, and gets its rate later', async ({ page }) => {
    await openLog(page)
    await page.clock.setFixedTime('2027-03-23T09:00:00+01:00')
    await addPayout(page, { platform: 'Early site', date: '2027-03-22', currency: 'USD', earned: '10' })
    await openForm(page)
    await fillForm(page, { platform: 'Late site', date: '2027-03-23', earned: '100' })
    await expect(dialog(page)).toContainText('No rate for 23 March yet')
    await expect(dialog(page)).toContainText('It stays out of the totals until it has a rate.')
    await dialog(page).getByRole('button', { name: 'Save without a rate' }).click()
    await expect(row(page, 'Late site')).toContainText('No rate yet')
    await expect(page.getByText('1 payout has no rate yet and isn’t counted.')).toBeVisible()
    await expect(page.getByRole('row', { name: /Total for March/ })).toContainText('100.00')

    const newer = structuredClone(madeUpRates)
    newer.dates.push('2027-03-23')
    for (const list of Object.values(newer.rates)) list.push('12.00')
    await page.route('**/rates.json', (route) => route.fulfill({ json: newer }))
    await page.reload()
    await expect(row(page, 'Late site')).toContainText('1,200.00')
    await expect(row(page, 'Early site')).toContainText('100.00')
  })

  test('can be typed for a currency Riksbanken leaves out', async ({ page }) => {
    await openLog(page)
    await openForm(page)
    await fillForm(page, { platform: 'Kyiv agency', currency: 'Another currency', code: 'UAH', earned: '1000' })
    await expect(dialog(page)).toContainText('Riksbanken has no rate for UAH')
    await fillForm(page, { rate: '0,25' })
    await dialog(page).getByRole('button', { name: 'Add payout' }).click()
    await expect(row(page, 'Kyiv agency')).toContainText('250.00')
    await expect(page.getByRole('group', { name: 'How it adds up' })).toContainText('Entered by you')
  })

  test('file can fail to load, and payouts can still be saved', async ({ page }) => {
    await openLog(page)
    await page.route('**/rates.json', (route) => route.fulfill({ status: 503, body: '' }))
    await page.reload()
    await openForm(page)
    await fillForm(page, { platform: 'Any site', earned: '10' })
    await expect(dialog(page)).toContainText('The exchange rates didn’t load')
    await dialog(page).getByRole('button', { name: 'Save without a rate' }).click()
    await expect(row(page, 'Any site')).toContainText('No rate yet')
  })
})

test.describe('the bank amount', () => {
  test('replaces the converted amount and shows both, and can be taken away', async ({ page }) => {
    await openLog(page)
    await addPayout(page, { platform: 'Translation agency', date: '2027-03-16', currency: 'EUR', earned: '410' })
    await page.getByRole('button', { name: 'Enter bank amount' }).click()
    await dialog(page).getByRole('button', { name: 'Save' }).click()
    await expect(dialog(page)).toContainText('Enter the SEK you received')
    await dialog(page).getByLabel('SEK received').fill('4478,20')
    await dialog(page).getByRole('button', { name: 'Save' }).click()
    await expect(row(page, 'Translation agency')).toContainText('4,478.20')
    const details = page.getByRole('group', { name: 'How it adds up' })
    await expect(details).toContainText('From your bank')
    await expect(details).toContainText('4,510.00')
    await page.getByRole('button', { name: 'Change bank amount' }).click()
    await expect(dialog(page).getByLabel('SEK received')).toHaveValue('4478.20')
    await dialog(page).getByRole('button', { name: 'Use the rate instead' }).click()
    await expect(row(page, 'Translation agency')).toContainText('4,510.00')
    await expect(page.getByRole('button', { name: 'Enter bank amount' })).toBeFocused()
  })
})

test.describe('the form', () => {
  test('explains an unclear amount beside the field, and keeps what was typed', async ({ page }) => {
    await openLog(page)
    await openForm(page)
    await fillForm(page, { platform: 'Design marketplace', earned: '1,234' })
    await dialog(page).getByRole('button', { name: 'Add payout' }).click()
    const earned = dialog(page).getByLabel('Earned', { exact: true })
    await expect(earned).toBeFocused()
    await expect(earned).toHaveAccessibleDescription('“1,234” can mean two amounts. Write 1234 or 1234.00.')
    await expect(earned).toHaveValue('1,234')
    await noAxeProblems(page)
    await fillForm(page, { earned: '1234' })
    await expect(dialog(page)).toContainText('12,340.00')
  })

  test('remembers the last platform and currency', async ({ page }) => {
    await openLog(page)
    await addPayout(page, { platform: 'Tutoring site', currency: 'GBP', earned: '60' })
    await openForm(page)
    await expect(dialog(page).getByLabel('Platform')).toHaveValue('Tutoring site')
    await expect(dialog(page).getByLabel('Currency', { exact: true })).toHaveValue('GBP')
    await expect(dialog(page).getByLabel('Date paid')).toHaveValue('2027-03-22')
    await expect(dialog(page)).toContainText('Monday 22 March 2027')
  })

  test('changes a payout, and moves with it to its new month', async ({ page }) => {
    await openLog(page)
    await addPayout(page, { platform: 'Design marketplace', date: '2027-03-22', currency: 'USD', earned: '320', fee: '64', note: 'Logo' })
    await page.getByRole('button', { name: 'Edit' }).click()
    await expect(dialog(page).getByLabel('What it was for')).toHaveValue('Logo')
    await fillForm(page, { earned: '100', fee: '0' })
    await dialog(page).getByRole('button', { name: 'Save changes' }).click()
    await expect(row(page, 'Design marketplace')).toContainText('1,000.00')
    await page.getByRole('button', { name: 'Edit' }).click()
    await fillForm(page, { date: '2027-02-10' })
    await dialog(page).getByRole('button', { name: /Save/ }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('February 2027')
    await page.reload()
    await expect(row(page, 'Design marketplace')).toHaveCount(1)
  })

  test('closing it changes nothing', async ({ page }) => {
    await openLog(page)
    await addPayout(page, { platform: 'Design marketplace', earned: '10' })
    await page.getByRole('button', { name: 'Edit' }).click()
    await fillForm(page, { earned: '999' })
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toBeHidden()
    await expect(row(page, 'Design marketplace')).toContainText('100.00')
    await expect(page.getByRole('button', { name: 'Edit' })).toBeFocused()
  })

  test('treats typed code as plain text', async ({ page }) => {
    await openLog(page)
    await addPayout(page, { platform: '<img src=x onerror=alert(1)>', earned: '10', note: '<b>bold</b>' })
    await expect(row(page, '<img src=x onerror=alert(1)>')).toHaveCount(1)
    await expect(page.getByText('<b>bold</b>')).toBeVisible()
  })
})

test('a deleted payout can be brought back, even the only one', async ({ page }) => {
  await openLog(page)
  await addPayout(page, { platform: 'Design marketplace', earned: '320', fee: '64', note: 'Logo design' })
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('status')).toContainText('Payout deleted')
  await expect(page.getByRole('status')).toContainText('Logo design, 2,560.00 SEK.')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Keep track/)
  await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(row(page, 'Design marketplace')).toContainText('2,560.00')
  await expect(page.getByText('No. 1,')).toBeVisible()
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('status')).toContainText('Payout deleted')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Keep track/)
  await addPayout(page, { platform: 'Design marketplace', earned: '1' })
  await expect(page.getByText('No. 2,')).toBeVisible()
})

test('a change that can’t be saved says so, and nothing typed is lost', async ({ page }) => {
  await openLog(page)
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('Full', 'QuotaExceededError')
    }
  })
  await openForm(page)
  await fillForm(page, { platform: 'Design marketplace', earned: '320' })
  await dialog(page).getByRole('button', { name: 'Add payout' }).click()
  await expect(dialog(page).getByRole('alert')).toContainText('This wasn’t saved')
  await expect(dialog(page).getByLabel('Earned', { exact: true })).toHaveValue('320')
})

test('a browser that can’t store anything says so at once', async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('Blocked', 'SecurityError')
    }
  })
  await openLog(page)
  await expect(page.getByRole('alert')).toContainText('This browser won’t let the page save')
  await expect(page.getByRole('button', { name: /Add/ })).toHaveCount(0)
})

test('two open tabs show the same payouts', async ({ page, context }) => {
  await openLog(page)
  const second = await context.newPage()
  await openLog(second)
  await addPayout(page, { platform: 'Design marketplace', earned: '320' })
  await expect(row(second, 'Design marketplace')).toHaveCount(1)
})

test('nothing about a payout is ever sent, whatever the user does', async ({ page, privacy }) => {
  privacy.keepSecret('Zebra Studio', '7391.42', '614.27', 'logo-order-118', '68123.45')
  await openLog(page)
  await addPayout(page, { platform: 'Zebra Studio', earned: '7391.42', fee: '614.27', note: 'logo-order-118' })
  await page.getByRole('button', { name: 'Enter bank amount' }).click()
  await dialog(page).getByLabel('SEK received').fill('68123.45')
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  await page.getByLabel('Show').selectOption('Zebra Studio')
  await page.getByRole('button', { name: 'Whole year' }).click()
  await page.reload()
  await page.getByRole('link', { name: 'March', exact: true }).click()
  await openRow(page, 'Zebra Studio')
  await page.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(row(page, 'Zebra Studio')).toContainText('68,123.45')
  // The fixture checks every request when the test ends.
})

test('everything works with the keyboard alone', async ({ page, browserName }) => {
  // Safari on a Mac moves to buttons with Option and Tab.
  const next = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
  const goTo = async (name: string | RegExp, role: 'button' | 'link' | 'textbox' | 'combobox' = 'button') => {
    const target = page.getByRole(role, { name }).first()
    for (let i = 0; i < 40; i++) {
      if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return
      await page.keyboard.press(next)
    }
    throw new Error(`Tab never reached ${name}`)
  }
  await openLog(page)
  await goTo('Add your first payout')
  await page.keyboard.press('Enter')
  await expect(dialog(page).getByLabel('Platform')).toBeFocused()
  await page.keyboard.type('Design marketplace')
  await goTo('Earned', 'textbox')
  await page.keyboard.type('320')
  await goTo('Fee', 'textbox')
  await page.keyboard.type('64')
  await page.keyboard.press('Enter')
  await expect(row(page, 'Design marketplace')).toContainText('2,560.00')

  await goTo('Enter bank amount')
  await page.keyboard.press('Enter')
  await expect(dialog(page).getByLabel('SEK received')).toBeFocused()
  await page.keyboard.type('2500')
  await page.keyboard.press('Enter')
  await expect(row(page, 'Design marketplace')).toContainText('2,500.00')

  await goTo('Edit')
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await goTo('Delete')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(row(page, 'Design marketplace').getByRole('button')).toBeFocused()
  await page.keyboard.press('Shift+' + next)
  await goTo('Whole year')
  await page.keyboard.press('Enter')
  await goTo(/^March$/, 'link')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('March 2027')
})
