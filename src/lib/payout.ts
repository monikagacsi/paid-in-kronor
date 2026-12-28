import { convertToOre } from './money.ts'
import { findRate, type Rate, type RateFile } from './rates.ts'

export type Payout = {
  id: string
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
}

/** A payout in öre, or null when it has no rate yet. Rounded once, at the end. */
export function sekOf(payout: Payout): number | null {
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

/** Adds up payouts. Those without a rate stay out of the sum and are counted, so the page can say so. */
export function totalSek(payouts: Payout[]): { ore: number; withoutRate: number } {
  const amounts = payouts.map(sekOf)
  return {
    ore: amounts.reduce<number>((sum, amount) => sum + (amount ?? 0), 0),
    withoutRate: amounts.filter((amount) => amount === null).length,
  }
}

/** Gives waiting payouts their rate once it is published. A rate that is already kept never changes. */
export function fillMissingRates(payouts: Payout[], file: RateFile): Payout[] {
  return payouts.map((payout) => (payout.rate.from === 'none' ? { ...payout, rate: findRate(file, payout.currency, payout.date) } : payout))
}
