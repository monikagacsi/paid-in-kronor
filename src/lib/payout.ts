import { convertToOre } from './money.ts'
import { findRate, type Rate, type RateFile } from './rates.ts'
import type { Buyer } from './tax.ts'

export type Payout = {
  id: string
  /** A running number, never used twice. */
  number: number
  /** The day it was entered here. */
  recorded: string
  /** The day it was paid, such as 2027-03-22. */
  date: string
  platform: string
  currency: string
  /** In the currency's smallest unit. */
  earned: number
  fee: number
  rate: Rate
  /** What reached the bank, in öre. It replaces the converted amount, and the rate is kept beside it. */
  bankOre?: number
  /** What it was for. */
  note: string
  /** Where the platform's own document is saved. */
  original: string
  /** The import it came with. */
  imported?: { id: string; file: string }
  /** Who the buyer is for moms, when it isn't the same as for the platform. */
  buyer?: Buyer
}

/** What the user enters. The rest is filled in when it is saved. */
export type Entry = Omit<Payout, 'id' | 'number' | 'recorded'>
export type Sum = Pick<Payout, 'currency' | 'earned' | 'fee' | 'rate' | 'bankOre'>

/** A payout in öre, or null when it has no rate yet. Rounded once, at the end. */
export function sekOf(payout: Sum): number | null {
  if (payout.bankOre !== undefined) return payout.bankOre
  const left = payout.earned - payout.fee
  switch (payout.rate.from) {
    case 'sek':
      return left
    case 'none':
      return null
    default:
      return convertToOre(left, payout.currency, payout.rate.rate)
  }
}

/** The fee in öre, or null when it can't be known yet. */
export function feeSekOf(payout: Sum): number | null {
  if (payout.fee === 0) return 0
  const left = payout.earned - payout.fee
  // The bank amount shows what a dollar was really worth, so the fee is counted at the same value.
  if (payout.bankOre !== undefined && left > 0) return Math.round((payout.bankOre * payout.fee) / left)
  if (payout.rate.from === 'sek') return payout.fee
  return payout.rate.from === 'none' ? null : convertToOre(payout.fee, payout.currency, payout.rate.rate)
}

/** Adds up payouts. Those without a rate stay out of the sum and are counted, so the page can say so. */
export function totalSek(payouts: Payout[]): { ore: number; feeOre: number; withoutRate: number } {
  const total = { ore: 0, feeOre: 0, withoutRate: 0 }
  for (const payout of payouts) {
    const ore = sekOf(payout)
    if (ore === null) {
      total.withoutRate++
      continue
    }
    total.ore += ore
    total.feeOre += feeSekOf(payout) ?? 0
  }
  return total
}

/** Gives waiting payouts their rate once it is published. A rate that is already kept never changes. */
export function fillMissingRates(payouts: Payout[], file: RateFile): Payout[] {
  return payouts.map((payout) => (payout.rate.from === 'none' ? { ...payout, rate: findRate(file, payout.currency, payout.date) } : payout))
}
