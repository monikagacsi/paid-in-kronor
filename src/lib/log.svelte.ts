import { localToday } from './dates.ts'
import { fillMissingRates, type Entry, type Payout } from './payout.ts'
import { readRateFile, type RateFile } from './rates.ts'
import { openStorage, type Storage } from './storage.ts'

/** The user's payouts, as shown on the page. Every change is saved first and shown after. */
export class Log {
  state = $state<'opening' | 'ready' | 'blocked'>('opening')
  payouts = $state.raw<Payout[]>([])
  rates = $state.raw<RateFile | null>(null)

  platforms = $derived([...new Set(this.payouts.map((payout) => payout.platform))].sort((a, b) => a.localeCompare(b)))
  /** The payout entered last. Its platform and currency are suggested for the next one. */
  latest = $derived(this.payouts.reduce<Payout | undefined>((last, payout) => (last && last.number > payout.number ? last : payout), undefined))

  #storage!: Storage
  #otherTabs = new BroadcastChannel('paid-in-kronor')

  async open() {
    try {
      this.#storage = await openStorage()
      this.payouts = await this.#storage.all()
      this.state = 'ready'
    } catch {
      this.state = 'blocked'
      return
    }
    this.#otherTabs.onmessage = async () => (this.payouts = await this.#storage.all())
    try {
      const response = await fetch('/rates.json')
      if (!response.ok) return
      this.rates = readRateFile(await response.text())
    } catch {
      return // The form says that the rates didn't load. Payouts can still be saved.
    }
    await this.#fillRates()
  }

  async #fillRates() {
    const filled = fillMissingRates(this.payouts, this.rates!)
    const found = filled.filter((payout, i) => payout.rate.from !== 'none' && this.payouts[i]!.rate.from === 'none')
    if (!found.length) return
    this.payouts = filled
    // If this can't be saved, the same rates are found again next time.
    await this.#storage.put(found).then(() => this.#tell(), () => {})
  }

  #tell() {
    this.#otherTabs.postMessage('changed')
  }

  async add(entry: Entry): Promise<Payout> {
    const saved = await this.#storage.add({ ...entry, id: crypto.randomUUID(), recorded: localToday() })
    this.payouts = [...this.payouts, saved]
    this.#tell()
    return saved
  }

  /** Saves a changed payout, or brings a deleted one back. */
  async put(payout: Payout) {
    await this.#storage.put([payout])
    this.payouts = [...this.payouts.filter(({ id }) => id !== payout.id), payout]
    this.#tell()
  }

  async remove(payout: Payout) {
    await this.#storage.remove(payout.id)
    this.payouts = this.payouts.filter(({ id }) => id !== payout.id)
    this.#tell()
  }
}
