import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import type { Payout } from '../../src/lib/payout.ts'
import { estimate, figuresFor, groupFor, momsRows, noTax, readBirthYear, readKronor, readMunicipalRate, roughly, yearOf, yearsWithFigures, type Buyer, type TaxYear } from '../../src/lib/tax.ts'

const plain: TaxYear = { work: 'f', pension: 'no', salary: 0, paid: 0, moms: false, rate: null, costs: [] }
const of2027 = (change: Partial<TaxYear> = {}, earned = 112_000, fee = 8_500, born = 1985) =>
  estimate({ figures: figuresFor('2027')!, born, year: { ...plain, ...change }, earnedOre: earned * 100, feeOre: fee * 100 })
const costs = [{ id: 'a', what: 'Laptop', ore: 300_000 }, { id: 'b', what: 'Phone', ore: 50_000 }]

describe('the figures', () => {
  test('every file has a source and a check date for each rate, and covers every birth year once', () => {
    const files = readdirSync('data/tax')
    expect(yearsWithFigures().map((year) => `${year}.json`).sort()).toEqual(files.sort())
    for (const name of files) {
      const file = JSON.parse(readFileSync(`data/tax/${name}`, 'utf8'))
      expect(`${file.year}.json`).toBe(name)
      for (const source of [file.stateTax.source, file.averageMunicipalRatePercent.source, file.egenavgifterSource]) {
        expect(source.url).toMatch(/^https:\/\/www\.(skatteverket|scb)\.se\//)
        expect(source.checked).toMatch(/^\d{4}-\d\d-\d\d$/)
      }
      for (let born = 1920; born <= file.year; born++) {
        const fits = file.egenavgifter.filter((g: { group: string; bornFrom: number | null; bornTo: number | null }) => ['full', 'older', 'oldest'].includes(g.group) && (g.bornFrom ?? 0) <= born && born <= (g.bornTo ?? 9999))
        expect(fits, `${name} ${born}`).toHaveLength(1)
      }
    }
  })

  test('a year without a file has no figures', () => {
    expect(figuresFor('2025')).toBeNull()
    expect(figuresFor('constructor')).toBeNull()
  })

  test('the birth year limit moves with the year', () => {
    const rate = (year: string, born: number, pension: TaxYear['pension'] = 'no') => groupFor(figuresFor(year)!, born, pension).ratePercent
    expect(rate('2026', 1959)).toBe('28.97')
    expect(rate('2027', 1959)).toBe('10.21')
    expect(rate('2027', 1960)).toBe('28.97')
    expect(rate('2026', 1958)).toBe('10.21')
    expect(rate('2027', 1938)).toBe('10.21')
    expect(rate('2027', 1937)).toBe('0')
    expect(rate('2027', 1985, 'pension')).toBe('10.21')
    expect(rate('2027', 1985, 'sickness')).toBe('10.21')
    // Pension doesn't bring fees back for the oldest.
    expect(rate('2027', 1937, 'pension')).toBe('0')
  })
})

describe('the estimate', () => {
  test('the worked example: 21,728 + 24,300 SEK on a profit of 100,000 SEK', () => {
    expect(of2027({ costs })).toEqual({
      earned: 112_000, fees: 8_500, costs: 3_500, profit: 100_000, base: 75_000, deductionPercent: '25', socialPercent: '28.97', social: 21_728,
      municipalPercent: '32.40', municipal: 24_300, above: 0, state: 0, paid: 0, left: 46_028,
    })
    expect(of2027({ costs, paid: 12_000 }).left).toBe(34_028)
  })

  test('the same profit in 2026 uses that year’s average rate', () => {
    const { municipal, social } = estimate({ figures: figuresFor('2026')!, born: 1985, year: plain, earnedOre: 10_000_000, feeOre: 0 })
    expect([social, municipal]).toEqual([21_728, 24_285])
  })

  test('your own municipal rate replaces the average', () => {
    expect(of2027({ costs, rate: '29.98' })).toMatchObject({ municipalPercent: '29.98', municipal: 22_485 })
  })

  test('state tax is 20% of the part above the limit, and a salary fills the space below it first', () => {
    expect(of2027({ costs, work: 'fa', salary: 585_300 }).state).toBe(0)
    expect(of2027({ costs, work: 'fa', salary: 600_000 })).toMatchObject({ above: 14_700, state: 2_940 })
    // Tax on the salary itself is the employer's to withhold, so no more than the profit counts.
    expect(of2027({ costs, work: 'fa', salary: 900_000 })).toMatchObject({ above: 75_000, state: 15_000 })
    expect(of2027({}, 1_000_000, 0)).toMatchObject({ base: 750_000, above: 89_700, state: 17_940 })
  })

  test('a salary typed earlier is left out when there is no job', () => {
    expect(of2027({ costs, work: 'f', salary: 900_000 }).state).toBe(0)
  })

  test('older people and people on a full pension have their own rate and deduction', () => {
    expect(of2027({ costs }, 112_000, 8_500, 1950)).toMatchObject({ base: 90_000, social: 9_189, municipal: 29_160 })
    expect(of2027({ costs, pension: 'pension' })).toMatchObject({ base: 90_000, social: 9_189 })
    expect(of2027({ costs }, 112_000, 8_500, 1930)).toMatchObject({ base: 100_000, social: 0, municipal: 32_400 })
  })

  test('a loss gives no tax, and tax already paid comes back as less than nothing left', () => {
    expect(of2027({ costs, paid: 1_000 }, 2_000, 0)).toMatchObject({ profit: -1_500, base: 0, social: 0, municipal: 0, state: 0, left: -1_000 })
  })

  test('the lines add up in whole kronor', () => {
    const e = estimate({ figures: figuresFor('2027')!, born: 1985, year: { ...plain, costs: [{ id: 'a', what: '', ore: 1_050 }] }, earnedOre: 1_234_550, feeOre: 101_050 })
    expect(e.earned - e.fees - e.costs).toBe(e.profit)
    expect(e.social + e.municipal + e.state - e.paid).toBe(e.left)
  })

  test('large sums stay exact', () => {
    expect(of2027({}, 10_000_000_000, 0).social).toBe(2_172_750_000)
  })
})

test('the headline is rounded to what an estimate can bear', () => {
  expect([34_028, 46_028, 9_449, 1_250, 940, 94, 4].map(roughly)).toEqual([34_000, 46_000, 9_400, 1_300, 940, 90, 4])
})

describe('the answers', () => {
  test('a new year starts from how you worked the year before, without its amounts', () => {
    const tax = { ...noTax, years: { '2026': { ...plain, work: 'fa' as const, moms: true, salary: 400_000, paid: 5_000, rate: '30.00', costs } } }
    expect(yearOf(tax, '2026').paid).toBe(5_000)
    expect(yearOf(tax, '2027')).toEqual({ ...plain, work: 'fa', moms: true })
    expect(yearOf(tax, '2025')).toEqual({ ...plain, work: null })
    expect(yearOf(noTax, '2027').work).toBeNull()
  })

  test('whole kronor are read with any thousands separator', () => {
    for (const text of ['12000', '12,000', '12 000', '12.000', '12000.00', '12000,00']) expect(readKronor(text), text).toEqual({ kronor: 12_000 })
    expect(readKronor('')).toEqual({ kronor: 0 })
    for (const text of ['12000.50', 'abc', '-5', '1,2,3']) expect(readKronor(text), text).toHaveProperty('error')
  })

  test('a municipal rate and a birth year are checked', () => {
    expect(readMunicipalRate('32,4')).toEqual({ rate: '32.40' })
    expect(readMunicipalRate(' 29.98 % ')).toEqual({ rate: '29.98' })
    expect(readMunicipalRate('')).toEqual({ rate: null })
    for (const text of ['3.24', '324', '32.405', 'x']) expect(readMunicipalRate(text), text).toHaveProperty('error')
    expect(readBirthYear('1985', '2027')).toEqual({ born: 1985 })
    for (const text of ['', '85', '2026', '1850', '19855']) expect(readBirthYear(text, '2027'), text).toHaveProperty('error')
  })
})

test('sales are sorted by buyer: the payout’s own, else the platform’s', () => {
  const payout = (platform: string, earned: number, buyer?: Buyer, rate: Payout['rate'] = { from: 'sek' }): Payout =>
    ({ id: `${platform}${earned}`, number: 1, recorded: '2027-03-22', date: '2027-03-22', platform, currency: 'SEK', earned, fee: 100, rate, note: '', original: '', ...(buyer ? { buyer } : {}) })
  const rows = momsRows(
    [payout('A', 500_000), payout('A', 100_000, 'sweden'), payout('B', 300_000), payout('C', 20_000), payout('constructor', 10_000), payout('A', 700, undefined, { from: 'none', reason: 'not published yet' })],
    { A: 'eu', B: 'outside' },
  )
  // Before fees, because the buyer's whole price is what the return asks for.
  expect(rows).toEqual({ eu: 500_000, outside: 300_000, sweden: 100_000, private: 0, unsorted: 30_000, unsortedPlatforms: ['C', 'constructor'] })
})
