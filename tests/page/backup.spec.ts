import AxeBuilder from '@axe-core/playwright'
import type { Browser, Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { addMarch, addPayout, dialog, openLog, openRow, row } from './log.ts'
import { expect, test, watchPrivacy } from './privacy-guard.ts'

const PASS = 'violet kettle orbit maple'
const LOCK = 'nine quiet copper boats'

const noAxeProblems = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([])

/** Everything the browser has stored, exactly as it lies there. */
const stored = (page: Page) =>
  page.evaluate(async () => {
    const wait = <T,>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const db = await wait(indexedDB.open('paid-in-kronor'))
    const all = await wait(db.transaction('payouts').objectStore('payouts').getAll())
    const settings = await wait(db.transaction('settings').objectStore('settings').getAll())
    db.close()
    const text = (_key: string, value: unknown) => (value instanceof Uint8Array ? { bytes: [...value].join(), text: new TextDecoder().decode(value) } : value)
    return JSON.parse(JSON.stringify({ all, settings }, text)) as { all: Record<string, any>[]; settings: unknown[] }
  })

async function typeNew(page: Page, passphrase: string) {
  await dialog(page).getByLabel('Passphrase', { exact: true }).fill(passphrase)
  await dialog(page).getByLabel('Type it again').fill(passphrase)
}

/** Saves a backup from the header and returns the file. */
async function backUp(page: Page, confirm = true) {
  await page.getByRole('banner').getByRole('button', { name: /^Back up/ }).click()
  await typeNew(page, PASS)
  const [download] = await Promise.all([page.waitForEvent('download'), dialog(page).getByRole('button', { name: 'Save backup' }).click()])
  await expect(dialog(page)).toContainText(download.suggestedFilename())
  if (confirm) {
    await dialog(page).getByRole('button', { name: 'I have the file' }).click()
    await expect(dialog(page)).toBeHidden()
  }
  return { name: download.suggestedFilename(), text: readFileSync(await download.path(), 'utf8') }
}

async function openFile(page: Page, text: string, passphrase = PASS) {
  await dialog(page).getByLabel('Backup file').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(text) })
  await dialog(page).getByLabel('Passphrase', { exact: true }).fill(passphrase)
  await dialog(page).getByRole('button', { name: 'Open backup' }).click()
}

const goToBackup = (page: Page) => page.getByRole('link', { name: 'Backup and lock' }).click()

async function setLock(page: Page) {
  await goToBackup(page)
  await page.getByRole('button', { name: 'Set a passphrase' }).click()
  await typeNew(page, LOCK)
  await dialog(page).getByRole('button', { name: 'Lock the log' }).click()
  await expect(page.getByText('The lock is on', { exact: true })).toBeVisible()
}

async function unlock(page: Page, passphrase = LOCK) {
  await page.getByLabel('Passphrase', { exact: true }).fill(passphrase)
  await page.getByRole('button', { name: 'Open the log' }).click()
}

/** A browser that has never seen the page, like another device. */
async function otherDevice(browser: Browser, baseURL: string, work: (page: Page) => Promise<void>) {
  const context = await browser.newContext()
  const guard = await watchPrivacy(context, baseURL)
  const page = await context.newPage()
  await page.clock.setFixedTime('2027-03-22T18:00:00+01:00')
  await openLog(page, baseURL)
  await work(page)
  expect(await guard.problems()).toEqual([])
  await context.close()
}

test.describe('a backup', () => {
  test('restores every row in an empty browser, and numbers go on from there', async ({ page, browser, baseURL }) => {
    await openLog(page)
    await addMarch(page)
    await page.getByRole('button', { name: /Design marketplace/ }).click()
    const before = await stored(page)
    const { name, text } = await backUp(page)
    expect(name).toBe('paid-in-kronor-backup-2027-03-22.json')
    for (const secret of ['Design marketplace', 'Logo design', '4478', PASS]) expect(text).not.toContain(secret)

    await otherDevice(browser, baseURL!, async (fresh) => {
      await fresh.getByRole('button', { name: 'Restore a backup' }).click()
      await openFile(fresh, text)
      await expect(fresh.getByRole('status')).toContainText('5 payouts restored')
      expect((await stored(fresh)).all).toEqual(before.all)
      await expect(fresh.getByRole('row', { name: /Total for March/ })).toContainText('10,193.20')
      await expect(fresh.getByRole('banner').getByRole('button', { name: /^Back up/ })).toHaveCount(0)
      await addPayout(fresh, { platform: 'New site', earned: '1' })
      await expect(fresh.getByText('No. 6,')).toBeVisible()
    })
  })

  test('that was changed, a wrong passphrase and another file all fail safely', async ({ page }) => {
    await openLog(page)
    await addPayout(page, { platform: 'Design marketplace', earned: '320' })
    const { text } = await backUp(page)
    await addPayout(page, { platform: 'Tutoring site', earned: '60' })
    const before = await stored(page)
    await goToBackup(page)
    await page.getByRole('button', { name: 'Restore a backup' }).click()

    await openFile(page, text, 'violet kettle orbit Maple')
    await expect(dialog(page).getByRole('alert')).toContainText('The backup didn’t open')
    await expect(dialog(page).getByLabel('Passphrase', { exact: true })).toBeFocused()
    const file = JSON.parse(text)
    await openFile(page, JSON.stringify({ ...file, data: file.data.replace(/^./, (c: string) => (c === 'A' ? 'B' : 'A')) }))
    await expect(dialog(page).getByRole('alert')).toContainText('The backup didn’t open')
    await openFile(page, 'date;amount\n2027-03-22;320')
    await expect(dialog(page).getByRole('alert')).toContainText('This isn’t a backup')
    await noAxeProblems(page)
    expect(await stored(page)).toEqual(before)
  })

  test('says what a restore would lose, and replaces only after a yes', async ({ page }) => {
    await openLog(page)
    await addPayout(page, { platform: 'Design marketplace', earned: '320' })
    const { text } = await backUp(page)
    await addPayout(page, { platform: 'Tutoring site', earned: '60' })
    const before = await stored(page)
    await goToBackup(page)
    await page.getByRole('button', { name: 'Restore a backup' }).click()
    await openFile(page, text)
    await expect(dialog(page)).toContainText('1 payout, saved 22 March 2027')
    await expect(dialog(page)).toContainText('1 of them isn’t in the backup and will be lost')
    expect(await stored(page)).toEqual(before)

    // The browser stops halfway: nothing may be half replaced.
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function () {
        IDBObjectStore.prototype.put = put
        throw new DOMException('Full', 'QuotaExceededError')
      }
    })
    await dialog(page).getByRole('button', { name: 'Replace 2 payouts' }).click()
    await expect(dialog(page).getByRole('alert')).toContainText('Nothing was changed')
    expect(await stored(page)).toEqual(before)

    await dialog(page).getByRole('button', { name: 'Replace 2 payouts' }).click()
    await expect(page.getByRole('status')).toContainText('1 payout restored')
    await expect(row(page, 'Design marketplace')).toHaveCount(1)
    await expect(row(page, 'Tutoring site')).toHaveCount(0)
    // Number 2 was used once, so it isn't used again.
    await addPayout(page, { platform: 'New site', earned: '1' })
    await expect(page.getByText('No. 3,')).toBeVisible()
  })

  test('needs a passphrase that is long enough and typed twice', async ({ page }) => {
    await openLog(page)
    await addPayout(page, { platform: 'Design marketplace', earned: '320' })
    await page.getByRole('banner').getByRole('button', { name: /^Back up/ }).click()
    const field = dialog(page).getByLabel('Passphrase', { exact: true })
    await field.fill('short')
    await dialog(page).getByRole('button', { name: 'Save backup' }).click()
    await expect(field).toBeFocused()
    await expect(field).toHaveAccessibleDescription(/at least 12 characters/)
    await field.fill(PASS)
    await dialog(page).getByLabel('Type it again').fill(PASS + 'x')
    await dialog(page).getByRole('button', { name: 'Save backup' }).click()
    await expect(dialog(page).getByLabel('Type it again')).toHaveAccessibleDescription(/don’t match/)
    await expect(field).toHaveAttribute('type', 'password')
    await dialog(page).getByLabel('Show what I type').check()
    await expect(field).toHaveAttribute('type', 'text')
    await noAxeProblems(page)
  })
})

test.describe('what isn’t backed up', () => {
  test('is counted until the user has the file', async ({ page }) => {
    const header = page.getByRole('banner').getByRole('button', { name: /^Back up/ })
    await openLog(page)
    await expect(header).toHaveCount(0)
    await addPayout(page, { platform: 'Design marketplace', earned: '320' })
    await addPayout(page, { platform: 'Tutoring site', earned: '60' })
    await goToBackup(page)
    await expect(page.getByText('2 payouts aren’t backed up.')).toBeVisible()

    await backUp(page, false)
    await page.keyboard.press('Escape')
    await expect(page.getByText('2 payouts aren’t backed up.')).toBeVisible()
    await backUp(page)
    await expect(page.getByText('Last backup: 22 March 2027.')).toBeVisible()
    await expect(header).toHaveCount(0)
    await expect(page.getByRole('banner')).toContainText('Backed up 22 March 2027.')

    await page.getByRole('link', { name: 'Payouts', exact: true }).click()
    await openRow(page, 'Tutoring site')
    await page.getByRole('button', { name: 'Edit' }).click()
    await dialog(page).getByLabel('Earned', { exact: true }).fill('61')
    await dialog(page).getByRole('button', { name: 'Save changes' }).click()
    await expect(dialog(page)).toBeHidden()
    await page.reload()
    await goToBackup(page)
    await expect(page.getByText('1 payout isn’t backed up.')).toBeVisible()
  })

  test('brings a reminder at 25', async ({ page }) => {
    await openLog(page)
    await addPayout(page, { platform: 'Design marketplace', earned: '320' })
    await expect(page.getByText(/aren’t backed up/)).toHaveCount(0)
    await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve) => {
        const opening = indexedDB.open('paid-in-kronor')
        opening.onsuccess = () => resolve(opening.result)
      })
      await new Promise<void>((resolve) => {
        const change = db.transaction(['payouts', 'settings'], 'readwrite')
        const payouts = change.objectStore('payouts')
        const reading = payouts.getAll()
        reading.onsuccess = () => {
          for (let i = 2; i <= 25; i++) payouts.put({ ...reading.result[0], id: `made-up-${i}`, number: i })
          // Payouts saved before this version have no list yet. They all count as not backed up.
          change.objectStore('settings').delete('notBackedUp')
        }
        change.oncomplete = () => resolve()
      })
      db.close()
    })
    await page.reload()
    await expect(page.getByText('25 payouts aren’t backed up')).toBeVisible()
    await expect(page.getByText('If this browser’s data is cleared, they are gone.')).toBeVisible()
    await page.getByRole('main').getByRole('button', { name: 'Save a backup' }).click()
    await expect(dialog(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('main').getByRole('button', { name: 'Save a backup' })).toBeFocused()
  })
})

test('the browser is asked to keep the payouts, and the page says what it answered', async ({ page }) => {
  await page.addInitScript(() => {
    let kept = false
    StorageManager.prototype.persisted = async () => kept
    StorageManager.prototype.persist = async () => (kept = true)
  })
  await openLog(page)
  await goToBackup(page)
  await expect(page.getByText(/^This browser may clear your payouts/)).toBeVisible()
  await page.getByRole('link', { name: 'Payouts', exact: true }).click()
  await addPayout(page, { platform: 'Design marketplace', earned: '320' })
  await goToBackup(page)
  await expect(page.getByText(/^This browser has agreed to keep your payouts/)).toBeVisible()
})

test.describe('the lock', () => {
  test('encrypts everything, and opens with the passphrase only', async ({ page }) => {
    await openLog(page)
    await addMarch(page)
    await setLock(page)
    const locked = await stored(page)
    expect(locked.all).toHaveLength(5)
    for (const text of ['marketplace', 'Logo', 'GBP', '4478', LOCK]) expect(JSON.stringify(locked)).not.toContain(text)

    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('The log is locked')
    await expect(page.getByText('Design marketplace')).toHaveCount(0)
    await expect(page.getByLabel('Passphrase', { exact: true })).toBeFocused()
    await noAxeProblems(page)
    await unlock(page, 'Nine quiet copper boats')
    await expect(page.getByRole('alert')).toContainText('That passphrase didn’t open the log')
    await expect(page.getByLabel('Passphrase', { exact: true })).toBeFocused()
    await unlock(page)
    await page.getByRole('link', { name: 'Payouts', exact: true }).click()
    await expect(page.getByRole('row', { name: /Total for March/ })).toContainText('10,193.20')

    // Later changes are encrypted too, each with its own nonce.
    await addPayout(page, { platform: 'Hidden later', currency: 'USD', earned: '1' })
    await page.getByRole('button', { name: 'Edit' }).click()
    await dialog(page).getByLabel('Earned', { exact: true }).fill('2')
    await dialog(page).getByRole('button', { name: 'Save changes' }).click()
    await expect(row(page, 'Hidden later')).toContainText('20.00')
    const after = await stored(page)
    expect(JSON.stringify(after)).not.toContain('Hidden later')
    expect(new Set([...locked.all, ...after.all].map(({ nonce }) => nonce.bytes)).size).toBe(6)
  })

  test('can be used at once, also in other tabs', async ({ page, context }) => {
    await openLog(page)
    await addPayout(page, { platform: 'Design marketplace', earned: '320' })
    const second = await context.newPage()
    await openLog(second)
    await setLock(page)
    await expect(second.getByRole('heading', { level: 1 })).toHaveText('The log is locked')
    await unlock(second)
    await expect(row(second, 'Design marketplace')).toHaveCount(1)
    await page.getByRole('button', { name: 'Lock now' }).click()
    for (const tab of [page, second]) {
      await expect(tab.getByRole('heading', { level: 1 })).toHaveText('The log is locked')
      await expect(tab.getByText('Design marketplace')).toHaveCount(0)
    }
  })

  test('is taken off with the passphrase', async ({ page }) => {
    await openLog(page)
    await addPayout(page, { platform: 'Design marketplace', earned: '320' })
    await setLock(page)
    await page.getByRole('button', { name: 'Remove the lock' }).click()
    await dialog(page).getByLabel('Passphrase', { exact: true }).fill('something else')
    await dialog(page).getByRole('button', { name: 'Remove the lock' }).click()
    await expect(dialog(page).getByRole('alert')).toContainText('That passphrase didn’t open the log')
    await dialog(page).getByLabel('Passphrase', { exact: true }).fill(LOCK)
    await dialog(page).getByRole('button', { name: 'Remove the lock' }).click()
    await expect(page.getByText('The lock is off', { exact: true })).toBeVisible()
    await page.reload()
    await page.getByRole('link', { name: 'Payouts', exact: true }).click()
    await expect(row(page, 'Design marketplace')).toHaveCount(1)
  })

  test('says before it is set that nobody can reset it', async ({ page }) => {
    await openLog(page)
    await page.getByRole('link', { name: 'Lock the log with a passphrase' }).click()
    await page.getByRole('button', { name: 'Set a passphrase' }).click()
    await expect(dialog(page)).toContainText('Nobody can reset it')
  })

  test('with a forgotten passphrase leaves the backup as a way back', async ({ page }) => {
    await openLog(page)
    await addPayout(page, { platform: 'Design marketplace', earned: '320' })
    const { text } = await backUp(page)
    await setLock(page)
    await page.reload()
    await page.getByRole('button', { name: 'Restore a backup' }).click()
    await openFile(page, text)
    await expect(dialog(page)).toContainText('replaces the locked log, which holds 1 payout')
    await dialog(page).getByRole('button', { name: 'Replace the locked log' }).click()
    await expect(page.getByRole('status')).toContainText('The lock is off')
    await page.reload()
    await page.getByRole('link', { name: 'Payouts', exact: true }).click()
    await expect(row(page, 'Design marketplace')).toHaveCount(1)
  })

  test('stays on after a restore', async ({ page }) => {
    await openLog(page)
    await addPayout(page, { platform: 'Design marketplace', earned: '320' })
    const { text } = await backUp(page)
    await setLock(page)
    await page.getByRole('button', { name: 'Restore a backup' }).click()
    await openFile(page, text)
    await dialog(page).getByRole('button', { name: 'Replace 1 payout' }).click()
    await expect(page.getByRole('status')).toContainText('1 payout restored')
    expect(JSON.stringify(await stored(page))).not.toContain('Design marketplace')
  })
})

test('everything can be deleted, also when it is locked', async ({ page }) => {
  await openLog(page)
  for (const locked of [false, true]) {
    await addPayout(page, { platform: 'Design marketplace', earned: '320' })
    if (locked) {
      await setLock(page)
      await page.reload()
    } else await goToBackup(page)
    await page.getByRole('button', { name: 'Delete everything' }).click()
    await expect(dialog(page)).toContainText('can’t be undone')
    await page.keyboard.press('Escape')
    expect((await stored(page)).all).toHaveLength(1)
    await page.getByRole('button', { name: 'Delete everything' }).click()
    await dialog(page).getByRole('button', { name: 'Delete 1 payout' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Keep track/)
    expect(await stored(page)).toEqual({ all: [], settings: [] })
  }
})

test('the backup page fits, and passes the accessibility check', async ({ page }) => {
  await openLog(page)
  await addPayout(page, { platform: 'Design marketplace', earned: '320' })
  await setLock(page)
  await noAxeProblems(page)
  for (const button of ['Save a backup', 'Restore a backup', 'Remove the lock', 'Delete everything']) {
    await page.getByRole('main').getByRole('button', { name: button }).click()
    await noAxeProblems(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('main').getByRole('button', { name: button })).toBeFocused()
  }
})

test('backup, restore and lock leave nothing in any request', async ({ page, privacy }) => {
  privacy.keepSecret('Zebra Studio', '7391.42', PASS, LOCK)
  await openLog(page)
  await addPayout(page, { platform: 'Zebra Studio', earned: '7391.42' })
  const { text } = await backUp(page)
  privacy.keepSecret(JSON.parse(text).data.slice(0, 40))
  await setLock(page)
  await page.reload()
  await unlock(page)
  await page.getByRole('button', { name: 'Restore a backup' }).click()
  await openFile(page, text)
  await dialog(page).getByRole('button', { name: 'Replace 1 payout' }).click()
  await expect(page.getByRole('status')).toContainText('1 payout restored')
})

test('backup and lock work with the keyboard alone', async ({ page, browserName }) => {
  const next = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
  const goTo = async (name: string | RegExp, role: 'button' | 'link' = 'button', within = page.locator('body')) => {
    const target = within.getByRole(role, { name }).first()
    for (let i = 0; i < 40; i++) {
      if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return
      await page.keyboard.press(next)
    }
    throw new Error(`Tab never reached ${name}`)
  }
  await openLog(page)
  await addPayout(page, { platform: 'Design marketplace', earned: '320' })
  await goTo('Backup and lock', 'link')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  await goTo('Save a backup')
  await page.keyboard.press('Enter')
  await page.keyboard.type(PASS)
  await page.keyboard.press(next)
  await page.keyboard.type(PASS)
  await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')])
  await expect(dialog(page).getByRole('button', { name: 'I have the file' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Last backup: 22 March 2027.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save a backup' })).toBeFocused()
  await goTo('Set a passphrase')
  await page.keyboard.press('Enter')
  await page.keyboard.type(LOCK)
  await page.keyboard.press(next)
  await page.keyboard.type(LOCK)
  await page.keyboard.press('Enter')
  await expect(page.getByText('The lock is on', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Remove the lock' })).toBeFocused()
  await goTo('Lock now')
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Passphrase', { exact: true })).toBeFocused()
  await page.keyboard.type(LOCK)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Backup and lock')
})
