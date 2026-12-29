import type { Backup } from './backup.ts'
import { localToday } from './dates.ts'
import type { Setup, Setups } from './import.ts'
import { fillMissingRates, type Entry, type Payout } from './payout.ts'
import { readRateFile, type RateFile } from './rates.ts'
import { noTax, yearOf, type Tax, type TaxYear } from './tax.ts'
import { Locked, Storage, type Contents } from './storage.ts'

/** The user's payouts, as shown on the page. Every change is saved first and shown after. */
export class Log {
  state = $state<'opening' | 'ready' | 'locked' | 'blocked'>('opening')
  payouts = $state.raw<Payout[]>([])
  rates = $state.raw<RateFile | null>(null)
  /** How many payouts were added or changed since the last backup. */
  notBackedUp = $state(0)
  lastBackup = $state<string>()
  hasLock = $state(false)
  /** What is remembered about each platform's files. */
  setups = $state.raw<Setups>({})
  /** The answers on the tax page. */
  tax = $state.raw<Tax>(noTax)
  taxNotBackedUp = $state(false)
  /** The only thing known about a locked log. */
  lockedCount = $state(0)
  /** Whether the browser has promised not to clear the payouts by itself. */
  lasting = $state(false)

  platforms = $derived([...new Set(this.payouts.map((payout) => payout.platform))].sort((a, b) => a.localeCompare(b)))
  /** The payout entered last. Its platform and currency are suggested for the next one. */
  latest = $derived(this.payouts.reduce<Payout | undefined>((last, payout) => (last && last.number > payout.number ? last : payout), undefined))

  #storage!: Storage
  #nextNumber = 1
  #otherTabs = new BroadcastChannel('paid-in-kronor')

  async open() {
    this.#otherTabs.onmessage = ({ data }) => {
      // Loading the page again is the surest way to forget the payouts and the key.
      if (data === 'lock changed') location.reload()
      else if (this.state === 'ready') this.#refresh().catch(() => location.reload())
    }
    const loading = this.#loadRates()
    try {
      this.#storage = await Storage.open()
      await this.#refresh()
      this.state = 'ready'
    } catch (error) {
      if (error instanceof Locked) this.lockedCount = await this.#storage.count()
      this.state = error instanceof Locked ? 'locked' : 'blocked'
    }
    navigator.storage?.persisted().then((lasting) => (this.lasting = lasting), () => {})
    await loading
    await this.#fillRates()
  }

  async #refresh() {
    const { payouts, nextNumber, notBackedUp, lastBackup, platforms, tax, taxNotBackedUp, hasLock }: Contents = await this.#storage.read()
    this.payouts = payouts
    this.#nextNumber = nextNumber
    this.notBackedUp = notBackedUp.length
    this.lastBackup = lastBackup
    this.hasLock = hasLock
    this.setups = platforms
    this.tax = tax
    this.taxNotBackedUp = taxNotBackedUp
  }

  async #loadRates() {
    try {
      const response = await fetch('./rates.json')
      if (response.ok) this.rates = readRateFile(await response.text())
    } catch {
      // The form says that the rates didn't load. Payouts can still be saved.
    }
  }

  async #fillRates() {
    if (!this.rates || this.state !== 'ready') return
    const filled = fillMissingRates(this.payouts, this.rates)
    const found = filled.filter((payout, i) => payout.rate.from !== 'none' && this.payouts[i]!.rate.from === 'none')
    if (!found.length) return
    this.payouts = filled
    // If this can't be saved, the same rates are found again next time.
    await this.#storage.put(found).then(() => this.#changed(), () => {})
  }

  async #changed() {
    await this.#refresh()
    this.#otherTabs.postMessage('changed')
  }

  /** Asks the browser not to clear the payouts by itself. Some browsers ask the user, so nothing waits for the answer. */
  #askToKeep() {
    if (!this.lasting) navigator.storage?.persist().then((lasting) => (this.lasting = lasting), () => {})
  }

  #new = (entry: Entry) => ({ ...entry, id: crypto.randomUUID(), recorded: localToday() })

  async add(entry: Entry): Promise<Payout> {
    const [saved] = await this.#storage.add([this.#new(entry)])
    await this.#changed()
    this.#askToKeep()
    return saved!
  }

  /** Saves a whole import, or nothing of it, and remembers how the platform's files look. */
  async addImport(entries: Entry[], platform: string, setup: Setup): Promise<Payout[]> {
    const saved = await this.#storage.add(entries.map(this.#new), { [platform]: setup })
    await this.#changed()
    this.#askToKeep()
    return saved
  }

  /** Saves changed payouts, or brings deleted ones back. */
  async put(...payouts: Payout[]) {
    await this.#storage.put(payouts)
    await this.#changed()
  }

  async remove(...payouts: Payout[]) {
    await this.#storage.remove(payouts.map(({ id }) => id))
    await this.#changed()
  }

  async changeTax(change: (tax: Tax) => Tax) {
    await this.#storage.changeTax(change)
    await this.#changed()
    this.#askToKeep()
  }

  changeTaxYear = (year: string, answers: Partial<TaxYear>) =>
    this.changeTax((tax) => ({ ...tax, years: { ...tax.years, [year]: { ...yearOf(tax, year), ...answers } } }))

  /** What goes into a backup file made now. */
  snapshot = (): Backup => ({ savedOn: localToday(), nextNumber: this.#nextNumber, payouts: this.payouts, platforms: this.setups, tax: this.tax })

  async markBackedUp(backup: Backup) {
    await this.#storage.markBackedUp(backup)
    await this.#changed()
  }

  async restore(backup: Backup) {
    await this.#storage.restore(backup)
    if (this.state === 'locked') this.#otherTabs.postMessage('lock changed')
    await this.#changed()
    this.state = 'ready'
    this.#askToKeep()
    await this.#fillRates()
  }

  /** Opens a locked log. False means the passphrase is wrong. */
  async unlock(passphrase: string): Promise<boolean> {
    if (!(await this.#storage.unlock(passphrase))) return false
    await this.#refresh()
    this.state = 'ready'
    await this.#fillRates()
    return true
  }

  async lock(passphrase: string) {
    await this.#storage.lock(passphrase)
    await this.#refresh()
    this.#otherTabs.postMessage('lock changed')
  }

  async removeLock(passphrase: string): Promise<boolean> {
    if (!(await this.#storage.removeLock(passphrase))) return false
    await this.#refresh()
    this.#otherTabs.postMessage('lock changed')
    return true
  }

  /** Closes a log that has a lock, in every tab. */
  lockNow() {
    this.#otherTabs.postMessage('lock changed')
    location.reload()
  }

  async deleteEverything() {
    await this.#storage.deleteEverything()
    this.#otherTabs.postMessage('lock changed')
    await this.#refresh()
    this.state = 'ready'
  }
}
