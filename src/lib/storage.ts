import { missingFrom, type Backup } from './backup.ts'
import { makeKey, newSalt, open, seal, type Sealed } from './crypto.ts'
import type { Setups } from './import.ts'
import type { Payout } from './payout.ts'
import { noTax, type Tax } from './tax.ts'

// Everything is kept in this browser's own IndexedDB. Nothing here can reach the network.

const NAME = 'paid-in-kronor'
const PAYOUTS = 'payouts'
const SETTINGS = 'settings'

type Salt = Uint8Array<ArrayBuffer>
/** With the lock on, a payout is stored encrypted. Only its random id stays readable. */
type Row = Payout | (Sealed & { id: string })
type Settings = {
  nextNumber?: number
  /** Ids of payouts added or changed since the last backup. Missing means all of them. */
  notBackedUp?: string[]
  lastBackup?: string
  /** What is remembered about each platform's files. Encrypted with the lock on. */
  platforms?: Setups | Sealed
  /** The answers on the tax page. Encrypted with the lock on. */
  tax?: Tax | Sealed
  taxNotBackedUp?: boolean
  /** `check` opens only with the right passphrase. */
  lock?: { salt: Salt; check: Sealed }
}
type Key = { key: CryptoKey; salt: Salt }

export type Contents = { payouts: Payout[]; nextNumber: number; notBackedUp: string[]; lastBackup: string | undefined; platforms: Setups; tax: Tax; taxNotBackedUp: boolean; hasLock: boolean }

export class Locked extends Error {}

const CHECK = 'lock'
const PLATFORMS = 'platforms'
const TAX = 'tax'
const same = (a: Salt, b: Salt) => a.length === b.length && a.every((byte, i) => byte === b[i])

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(NAME, 1)
    opening.onupgradeneeded = () => {
      opening.result.createObjectStore(PAYOUTS, { keyPath: 'id' })
      opening.result.createObjectStore(SETTINGS)
    }
    opening.onerror = () => reject(opening.error)
    opening.onsuccess = () => resolve(opening.result)
  })
}

export class Storage {
  #db: IDBDatabase
  #key: Key | null = null

  private constructor(db: IDBDatabase) {
    this.#db = db
    // Lets a newer version of the page, open in another tab, update the storage.
    db.onversionchange = () => db.close()
  }

  static open = async (): Promise<Storage> => new Storage(await openDatabase())

  /** One tab at a time. Encrypting takes a moment, and another tab must not change anything meanwhile. */
  #alone<T>(work: () => Promise<T>): Promise<T> {
    return navigator.locks.request(NAME, work) as Promise<T>
  }

  #rows(): Promise<{ rows: Row[]; settings: Settings }> {
    return new Promise((resolve, reject) => {
      const transaction = this.#db.transaction([PAYOUTS, SETTINGS])
      const rows = transaction.objectStore(PAYOUTS).getAll()
      const names = transaction.objectStore(SETTINGS).getAllKeys()
      const values = transaction.objectStore(SETTINGS).getAll()
      transaction.oncomplete = () => resolve({ rows: rows.result, settings: Object.fromEntries(names.result.map((name, i) => [name, values.result[i]])) })
      transaction.onabort = () => reject(transaction.error)
    })
  }

  /** Runs one all-or-nothing change. It has succeeded only when the browser says it is written. */
  #write(work: (payouts: IDBObjectStore, settings: IDBObjectStore) => void): Promise<void> {
    return new Promise((resolve, reject) => {
      const transaction = this.#db.transaction([PAYOUTS, SETTINGS], 'readwrite', { durability: 'strict' })
      transaction.oncomplete = () => resolve()
      transaction.onabort = () => reject(transaction.error ?? new Error('The browser stopped the change'))
      try {
        work(transaction.objectStore(PAYOUTS), transaction.objectStore(SETTINGS))
      } catch (error) {
        reject(error)
        transaction.abort()
      }
    })
  }

  /** Stops a tab that doesn't know about a new, changed or removed lock from reading or writing the wrong way. */
  #checkKey({ lock }: Settings) {
    if (lock ? !this.#key || !same(lock.salt, this.#key.salt) : this.#key) throw new Locked()
  }

  #seal = async (payout: Payout, key = this.#key): Promise<Row> => (key ? { id: payout.id, ...(await seal(key.key, JSON.stringify(payout), payout.id)) } : payout)

  /** A setting that says something about the user, so the lock covers it. Its name is encrypted with it, so two can't be swapped. */
  #sealSetting = async <T>(name: string, value: T, key = this.#key): Promise<T | Sealed> => (key ? seal(key.key, JSON.stringify(value), name) : value)

  async #openSetting<T extends object>(name: string, value: T | Sealed): Promise<T> {
    return 'nonce' in value && value.nonce instanceof Uint8Array ? JSON.parse(await open(this.#key!.key, value as Sealed, name)) : (value as T)
  }

  #setups = ({ platforms = {} }: Settings) => this.#openSetting<Setups>(PLATFORMS, platforms)
  #tax = ({ tax = noTax }: Settings) => this.#openSetting<Tax>(TAX, tax)

  async #contents(): Promise<Contents> {
    const { rows, settings } = await this.#rows()
    this.#checkKey(settings)
    const key = this.#key?.key
    const payouts = await Promise.all(rows.map(async (row) => ('data' in row ? (JSON.parse(await open(key!, row, row.id)) as Payout) : row)))
    return {
      payouts,
      nextNumber: settings.nextNumber ?? 1,
      notBackedUp: settings.notBackedUp ?? rows.map(({ id }) => id),
      lastBackup: settings.lastBackup,
      platforms: await this.#setups(settings),
      tax: await this.#tax(settings),
      taxNotBackedUp: settings.taxNotBackedUp ?? false,
      hasLock: Boolean(settings.lock),
    }
  }

  /** The settings a change needs, without opening every payout. */
  async #settings() {
    const { rows, settings } = await this.#rows()
    this.#checkKey(settings)
    return { nextNumber: settings.nextNumber ?? 1, notBackedUp: settings.notBackedUp ?? rows.map(({ id }) => id) }
  }

  read = (): Promise<Contents> => this.#alone(() => this.#contents())

  /** How many payouts are stored, which can be told without the passphrase. */
  count = async (): Promise<number> => (await this.#rows()).rows.length

  /** Tries a passphrase. It is right when it opens the check. */
  async #keyFor(passphrase: string): Promise<Key | null> {
    const { lock } = (await this.#rows()).settings
    if (!lock) return null
    const key = await makeKey(passphrase, lock.salt)
    return open(key, lock.check, CHECK).then(() => ({ key, salt: lock.salt }), () => null)
  }

  async unlock(passphrase: string): Promise<boolean> {
    const key = await this.#keyFor(passphrase)
    if (key) this.#key = key
    return Boolean(key)
  }

  /**
   * Saves new payouts with the next running numbers, all or none. An import also saves what to remember about
   * its platform.
   */
  add(added: Omit<Payout, 'number'>[], remember?: Setups): Promise<Payout[]> {
    return this.#alone(async () => {
      const { nextNumber, notBackedUp } = await this.#settings()
      const saved = added.map((payout, i): Payout => ({ ...payout, number: nextNumber + i }))
      const rows = await Promise.all(saved.map((payout) => this.#seal(payout)))
      const setups = remember && (await this.#sealSetting(PLATFORMS, { ...(await this.#setups((await this.#rows()).settings)), ...remember }))
      await this.#write((payouts, settings) => {
        for (const row of rows) payouts.put(row)
        settings.put(nextNumber + saved.length, 'nextNumber')
        settings.put([...notBackedUp, ...saved.map(({ id }) => id)], 'notBackedUp')
        if (setups) settings.put(setups, PLATFORMS)
      })
      return saved
    })
  }

  put(changed: Payout[]): Promise<void> {
    return this.#alone(async () => {
      const { notBackedUp } = await this.#settings()
      const rows = await Promise.all(changed.map((payout) => this.#seal(payout)))
      await this.#write((payouts, settings) => {
        for (const row of rows) payouts.put(row)
        settings.put([...new Set([...notBackedUp, ...changed.map(({ id }) => id)])], 'notBackedUp')
      })
    })
  }

  remove(ids: string[]): Promise<void> {
    return this.#alone(async () => {
      const { notBackedUp } = await this.#settings()
      await this.#write((payouts, settings) => {
        for (const id of ids) payouts.delete(id)
        const gone = new Set(ids)
        settings.put(notBackedUp.filter((id) => !gone.has(id)), 'notBackedUp')
      })
    })
  }

  /** Changes the tax answers as they are now, so two quick changes can't undo each other. */
  changeTax(change: (tax: Tax) => Tax): Promise<void> {
    return this.#alone(async () => {
      const { settings: before } = await this.#rows()
      this.#checkKey(before)
      const tax = await this.#sealSetting(TAX, change(await this.#tax(before)))
      await this.#write((_payouts, settings) => {
        settings.put(tax, TAX)
        settings.put(true, 'taxNotBackedUp')
      })
    })
  }

  /** Called once the user has the file. What was changed after the file was made still counts as not backed up. */
  markBackedUp(backup: Backup): Promise<void> {
    return this.#alone(async () => {
      const { payouts: now, tax } = await this.#contents()
      const missing = missingFrom(backup.payouts, now).map(({ id }) => id)
      await this.#write((_payouts, settings) => {
        settings.put(missing, 'notBackedUp')
        if (JSON.stringify(backup.tax) === JSON.stringify(tax)) settings.put(false, 'taxNotBackedUp')
        settings.put(backup.savedOn, 'lastBackup')
      })
    })
  }

  /** Replaces everything with a backup. An open lock stays on. A closed one can't be used, so it goes. */
  restore(backup: Backup): Promise<void> {
    return this.#alone(async () => {
      const { settings: before } = await this.#rows()
      const dropLock = Boolean(before.lock) && !this.#key
      if (!dropLock) this.#checkKey(before)
      const rows = await Promise.all(backup.payouts.map((payout) => this.#seal(payout)))
      const setups = await this.#sealSetting(PLATFORMS, backup.platforms ?? {})
      const tax = await this.#sealSetting(TAX, backup.tax ?? noTax)
      await this.#write((payouts, settings) => {
        payouts.clear()
        for (const row of rows) payouts.put(row)
        // A number that was used here isn't used again, even if its payout is gone.
        settings.put(Math.max(backup.nextNumber, before.nextNumber ?? 1), 'nextNumber')
        settings.put([], 'notBackedUp')
        settings.put(setups, PLATFORMS)
        settings.put(tax, TAX)
        settings.put(false, 'taxNotBackedUp')
        settings.put(backup.savedOn, 'lastBackup')
        if (dropLock) settings.delete('lock')
      })
    })
  }

  /** Encrypts every payout with a new key, in one change. */
  lock(passphrase: string): Promise<void> {
    return this.#alone(async () => {
      const { payouts: all, platforms, tax } = await this.#contents()
      const salt = newSalt()
      const key: Key = { key: await makeKey(passphrase, salt), salt }
      const lock = { salt, check: await seal(key.key, CHECK, CHECK) }
      const rows = await Promise.all(all.map((payout) => this.#seal(payout, key)))
      const setups = await this.#sealSetting(PLATFORMS, platforms, key)
      const sealedTax = await this.#sealSetting(TAX, tax, key)
      await this.#write((payouts, settings) => {
        for (const row of rows) payouts.put(row)
        settings.put(setups, PLATFORMS)
        settings.put(sealedTax, TAX)
        settings.put(lock, 'lock')
      })
      this.#key = key
    })
  }

  /** Takes the lock off, if the passphrase is right. */
  removeLock(passphrase: string): Promise<boolean> {
    return this.#alone(async () => {
      if (!(await this.#keyFor(passphrase))) return false
      const { payouts: all, platforms, tax } = await this.#contents()
      await this.#write((payouts, settings) => {
        for (const payout of all) payouts.put(payout)
        settings.put(platforms, PLATFORMS)
        settings.put(tax, TAX)
        settings.delete('lock')
      })
      this.#key = null
      return true
    })
  }

  deleteEverything(): Promise<void> {
    return this.#alone(async () => {
      await this.#write((payouts, settings) => {
        payouts.clear()
        settings.clear()
      })
      this.#key = null
    })
  }
}
