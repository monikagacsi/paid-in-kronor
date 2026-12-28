import { describe, expect, test } from 'vitest'
import { feeSekOf, fillMissingRates, sekOf, totalSek, type Payout } from '../../src/lib/payout.ts'
import type { RateFile } from '../../src/lib/rates.ts'

const riksbanken = { from: 'riksbanken', rate: '10.00', date: '2027-03-22' } as const
const payout = (change: Partial<Payout> = {}): Payout => ({
  id: 'a', number: 1, recorded: '2027-03-22', note: '', original: '', date: '2027-03-22', platform: 'Design marketplace', currency: 'USD', earned: 32000, fee: 6400, rate: riksbanken, ...change,
})

describe('a payout in SEK', () => {
  test('is earned minus fee, times the rate', () => {
    // 320.00 − 64.00 = 256.00, × 10.00 = 2,560.00
    expect(sekOf(payout())).toBe(256000)
  })

  test('is rounded once, after the fee is taken off', () => {
    // 0.10 − 0.05 = 0.05, × 10.1 = 0.505, so 0.51. Rounding each part first gives 1.01 − 0.51 = 0.50.
    expect(sekOf(payout({ earned: 10, fee: 5, rate: { from: 'user', rate: '10.1' } }))).toBe(51)
  })

  test('is negative when the fee is larger than the payout', () => {
    expect(sekOf(payout({ earned: 1000, fee: 1500 }))).toBe(-5000)
  })

  test('works for a currency without decimals', () => {
    expect(sekOf(payout({ currency: 'JPY', earned: 16000, fee: 1000, rate: { from: 'user', rate: '0.06472' } }))).toBe(97080)
  })

  test('uses the bank amount when there is one, and keeps the rate', () => {
    const fromBank = payout({ bankOre: 255010 })
    expect(sekOf(fromBank)).toBe(255010)
    expect(fromBank.rate).toEqual(riksbanken)
  })

  test('is the same amount when paid in SEK', () => {
    expect(sekOf(payout({ currency: 'SEK', earned: 50000, fee: 1000, rate: { from: 'sek' } }))).toBe(49000)
  })

  test('is unknown without a rate', () => {
    expect(sekOf(payout({ rate: { from: 'none', reason: 'not published yet' } }))).toBeNull()
  })
})

describe('what the platform kept, in SEK', () => {
  test('is the fee times the rate', () => expect(feeSekOf(payout())).toBe(64000))
  test('is the fee itself when paid in SEK', () => {
    expect(feeSekOf(payout({ currency: 'SEK', earned: 50000, fee: 1000, rate: { from: 'sek' } }))).toBe(1000)
  })
  test('follows the bank’s own rate when there is a bank amount', () => {
    // 2,550.00 for 256.00 is 9.9609… per dollar, so 64.00 is 637.50.
    expect(feeSekOf(payout({ bankOre: 255000 }))).toBe(63750)
  })
  test('is unknown without a rate, but no fee is always zero', () => {
    const none = { from: 'none', reason: 'not published yet' } as const
    expect(feeSekOf(payout({ rate: none }))).toBeNull()
    expect(feeSekOf(payout({ rate: none, fee: 0 }))).toBe(0)
  })
})

describe('totals', () => {
  test('match the March page in the example', () => {
    const march = [
      payout(),
      payout({ currency: 'GBP', earned: 9000, fee: 900, rate: { from: 'riksbanken', rate: '13.00', date: '2027-03-19' } }),
      payout({ currency: 'EUR', earned: 41000, fee: 0, bankOre: 447820 }),
      payout({ earned: 14000, fee: 0 }),
      payout({ currency: 'GBP', earned: 6000, fee: 600, rate: { from: 'riksbanken', rate: '13.00', date: '2027-03-03' } }),
    ]
    expect(totalSek(march)).toEqual({ ore: 1019320, feeOre: 83500, withoutRate: 0 })
  })

  test('leave out a payout without a rate, and say so', () => {
    expect(totalSek([payout(), payout({ rate: { from: 'none', reason: 'not published yet' } })])).toEqual({ ore: 256000, feeOre: 64000, withoutRate: 1 })
  })

  test('count nothing as zero', () => expect(totalSek([])).toEqual({ ore: 0, feeOre: 0, withoutRate: 0 }))
})

describe('when new rates arrive', () => {
  const file: RateFile = {
    source: 'Sveriges Riksbank', unit: 'SEK for 1 unit', closedDays: [], calendarThrough: '2027-12-28',
    dates: ['2027-03-22'], rates: { USD: ['11.11111'] },
  }

  test('a payout waiting for its rate gets it', () => {
    const [filled] = fillMissingRates([payout({ rate: { from: 'none', reason: 'not published yet' } })], file)
    expect(filled!.rate).toEqual({ from: 'riksbanken', rate: '11.11111', date: '2027-03-22' })
  })

  test('a rate already kept, typed or replaced by the bank amount never changes', () => {
    const settled = [payout(), payout({ rate: { from: 'user', rate: '9.5' } }), payout({ bankOre: 1 })]
    expect(fillMissingRates(settled, file)).toEqual(settled)
  })
})
