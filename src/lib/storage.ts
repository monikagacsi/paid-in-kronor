import type { Payout } from './payout.ts'

// Everything is kept in this browser's own IndexedDB. Nothing here can reach the network.

const NAME = 'paid-in-kronor'
const PAYOUTS = 'payouts'
const SETTINGS = 'settings'
const NEXT_NUMBER = 'nextNumber'

export type Storage = {
  all(): Promise<Payout[]>
  /** Saves a new payout and gives it the next running number, both or neither. */
  add(payout: Omit<Payout, 'number'>): Promise<Payout>
  put(payouts: Payout[]): Promise<void>
  remove(id: string): Promise<void>
}

export function openStorage(): Promise<Storage> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(NAME, 1)
    opening.onupgradeneeded = () => {
      opening.result.createObjectStore(PAYOUTS, { keyPath: 'id' })
      opening.result.createObjectStore(SETTINGS)
    }
    opening.onerror = () => reject(opening.error)
    opening.onsuccess = () => resolve(wrap(opening.result))
  })
}

function wrap(db: IDBDatabase): Storage {
  // Lets a newer version of the page, open in another tab, update the storage.
  db.onversionchange = () => db.close()

  /** Runs one all-or-nothing change. It has succeeded only when the browser says it is written. */
  function change<T>(work: (payouts: IDBObjectStore, settings: IDBObjectStore) => () => T): Promise<T> {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([PAYOUTS, SETTINGS], 'readwrite', { durability: 'strict' })
      transaction.onabort = () => reject(transaction.error ?? new Error('The browser stopped the change'))
      const result = work(transaction.objectStore(PAYOUTS), transaction.objectStore(SETTINGS))
      transaction.oncomplete = () => resolve(result())
    })
  }

  return {
    all: () =>
      new Promise((resolve, reject) => {
        const reading = db.transaction(PAYOUTS).objectStore(PAYOUTS).getAll()
        reading.onsuccess = () => resolve(reading.result)
        reading.onerror = () => reject(reading.error)
      }),
    add: (payout) =>
      change((payouts, settings) => {
        let saved: Payout
        const reading = settings.get(NEXT_NUMBER)
        reading.onsuccess = () => {
          saved = { ...payout, number: reading.result ?? 1 }
          payouts.put(saved)
          settings.put(saved.number + 1, NEXT_NUMBER)
        }
        return () => saved
      }),
    put: (changed) =>
      change((payouts) => {
        for (const payout of changed) payouts.put(payout)
        return () => undefined
      }),
    remove: (id) =>
      change((payouts) => {
        payouts.delete(id)
        return () => undefined
      }),
  }
}
