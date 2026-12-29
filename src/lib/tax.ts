/// <reference types="vite/client" />
import { parseAmount } from './money.ts'
import { feeSekOf, sekOf, type Payout } from './payout.ts'

// A rough estimate for a sole trader. Every rate comes from a file in data/tax, one per year, with its source.

type Source = { url: string; checked: string }
type Group = { group: string; bornFrom: number | null; bornTo: number | null; ratePercent: string; standardDeductionPercent: string }
export type Figures = {
  year: number
  stateTax: { limitSek: number; ratePercent: string; source: Source }
  averageMunicipalRatePercent: { value: string; source: Source }
  egenavgifter: Group[]
  egenavgifterSource: Source
  /** Last days to declare the year. Added once Skatteverket has published them. */
  declare?: { incomeTax: string; momsYearly: string; momsYearlyWithEuTrade: string; source: Source }
}

export const PENSIONS = ['no', 'pension', 'sickness'] as const
export const BUYERS = ['eu', 'outside', 'sweden', 'private'] as const
export type Pension = (typeof PENSIONS)[number]
export type Buyer = (typeof BUYERS)[number]
export const BUYER_NAMES: Record<Buyer, string> = {
  eu: 'Company in another EU country',
  outside: 'Company outside the EU',
  sweden: 'Buyer in Sweden',
  private: 'Private person abroad',
}
/** A firm of one's own, a firm and a job, or no company. */
export type Work = 'f' | 'fa' | 'none'
export type Cost = { id: string; what: string; ore: number }

/** Salary and tax paid are whole kronor. `rate` is the user's own municipal rate, or null for the average. */
export type TaxYear = { work: Work | null; pension: Pension; salary: number; paid: number; moms: boolean; rate: string | null; costs: Cost[] }
export type Tax = { born: number | null; years: Record<string, TaxYear>; buyers: Record<string, Buyer> }

export const noTax: Tax = { born: null, years: {}, buyers: {} }
export const isEmptyTax = ({ born, years, buyers }: Tax): boolean => born === null && !Object.keys(years).length && !Object.keys(buyers).length

const files = import.meta.glob<Figures>('../../data/tax/*.json', { eager: true, import: 'default' })
const byYear = new Map(Object.values(files).map((figures) => [String(figures.year), figures]))

export const yearsWithFigures = (): string[] => [...byYear.keys()].sort()
export const figuresFor = (year: string): Figures | null => byYear.get(year) ?? null

/** The deadlines that come next, or the last known ones when they have passed. */
export function deadlinesAt(today: string) {
  const known = [...byYear.values()].sort((a, b) => a.year - b.year).flatMap(({ year, declare }) => (declare ? [{ year, ...declare }] : []))
  return known.find(({ incomeTax }) => incomeTax >= today) ?? known.at(-1) ?? null
}

const EMPTY: TaxYear = { work: null, pension: 'no', salary: 0, paid: 0, moms: false, rate: null, costs: [] }

/** A year's answers. A year not answered yet begins with how the user worked in the latest year before it. */
export function yearOf({ years }: Tax, year: string): TaxYear {
  if (Object.hasOwn(years, year)) return years[year]!
  const before = Object.keys(years).filter((other) => other < year).sort().at(-1)
  return before ? { ...EMPTY, work: years[before]!.work, moms: years[before]!.moms } : EMPTY
}

/** The rate and deduction for egenavgifter. Pension and sickness compensation matter only for those with the full rate. */
export function groupFor({ egenavgifter }: Figures, born: number, pension: Pension): Group {
  const age = egenavgifter.find(({ group, bornFrom, bornTo }) => ['full', 'older', 'oldest'].includes(group) && (bornFrom ?? 0) <= born && born <= (bornTo ?? Infinity))!
  if (age.group !== 'full' || pension === 'no') return age
  const name = pension === 'pension' ? 'fullPensionAllYear' : 'fullSicknessOrActivityCompensationAnyPartOfYear'
  return egenavgifter.find(({ group }) => group === name)!
}

/** "28.97" as 2897, so percentages stay whole numbers. */
function hundredths(percent: string): bigint {
  const [whole, fraction = ''] = percent.split('.')
  return BigInt(whole + fraction.padEnd(2, '0'))
}

/** An amount times some percentages, rounded once to whole kronor. */
function share(kronor: number, ...percents: bigint[]): number {
  const divisor = 10_000n ** BigInt(percents.length)
  return Number((percents.reduce((product, percent) => product * percent, BigInt(kronor)) * 2n + divisor) / (divisor * 2n))
}

const toKronor = (ore: number) => Math.sign(ore) * Math.round(Math.abs(ore) / 100)

export type Estimate = {
  earned: number; fees: number; costs: number; profit: number
  base: number; deductionPercent: string; socialPercent: string; social: number
  municipalPercent: string; municipal: number
  /** The part of the base above the state tax limit. */
  above: number
  state: number
  paid: number
  /** Below zero when more is paid than the estimate. */
  left: number
}

/** Everything is in whole kronor from the first line on, so the lines add up as shown. */
export function estimate({ figures, born, year, earnedOre, feeOre }: { figures: Figures; born: number; year: TaxYear; earnedOre: number; feeOre: number }): Estimate {
  const earned = toKronor(earnedOre)
  const fees = toKronor(feeOre)
  const costs = toKronor(year.costs.reduce((sum, { ore }) => sum + ore, 0))
  const profit = earned - fees - costs
  const taxed = Math.max(profit, 0)

  const { ratePercent, standardDeductionPercent } = groupFor(figures, born, year.pension)
  const municipalPercent = year.rate ?? figures.averageMunicipalRatePercent.value
  const kept = 10_000n - hundredths(standardDeductionPercent)
  const base = share(taxed, kept)
  const social = share(taxed, kept, hundredths(ratePercent))
  const municipal = share(taxed, kept, hundredths(municipalPercent))

  // A salary fills the space below the limit first. State tax on the salary itself is withheld by the employer.
  const salary = year.work === 'fa' ? year.salary : 0
  const above = Math.min(base, Math.max(salary + base - figures.stateTax.limitSek, 0))
  const state = share(above, hundredths(figures.stateTax.ratePercent))

  return {
    earned, fees, costs, profit, base, deductionPercent: standardDeductionPercent, socialPercent: ratePercent, social,
    municipalPercent, municipal, above, state, paid: year.paid, left: social + municipal + state - year.paid,
  }
}

/** An estimate can't be more exact than about two digits. */
export function roughly(kronor: number): number {
  const step = kronor >= 10_000 ? 1_000 : kronor >= 1_000 ? 100 : kronor >= 10 ? 10 : 1
  return Math.round(kronor / step) * step
}

/** What was earned before the fee, in öre, or null without a rate. */
export function earnedSekOf(payout: Payout): number | null {
  const ore = sekOf(payout)
  return ore === null ? null : ore + (feeSekOf(payout) ?? 0)
}

export const buyerOf = (platform: string, buyers: Tax['buyers']): Buyer | undefined => (Object.hasOwn(buyers, platform) ? buyers[platform] : undefined)

export type MomsRows = Record<Buyer | 'unsorted', number> & { unsortedPlatforms: string[] }

/** Sales in öre by who the buyer is: the payout's own answer, else the platform's. */
export function momsRows(payouts: Payout[], buyers: Tax['buyers']): MomsRows {
  const rows = { eu: 0, outside: 0, sweden: 0, private: 0, unsorted: 0 }
  const unsorted = new Set<string>()
  for (const payout of payouts) {
    const ore = earnedSekOf(payout)
    if (ore === null) continue
    const buyer = payout.buyer ?? buyerOf(payout.platform, buyers)
    rows[buyer ?? 'unsorted'] += ore
    if (!buyer) unsorted.add(payout.platform)
  }
  return { ...rows, unsortedPlatforms: [...unsorted].sort((a, b) => a.localeCompare(b)) }
}

/** Whole kronor. "12,000" is clear here, because these amounts have no öre. */
export function readKronor(text: string): { kronor: number } | { error: string } {
  if (!text.trim()) return { kronor: 0 }
  const amount = parseAmount(text, 'JPY')
  return amount.ok ? { kronor: amount.minor } : { error: 'Enter whole kronor, such as 12,000.' }
}

/** Municipal rates have two decimals and lie between about 28% and 36%. The room around that is for later years. */
export function readMunicipalRate(text: string): { rate: string | null } | { error: string } {
  const rate = text.replace('%', '').trim().replace(',', '.')
  if (!rate) return { rate: null }
  if (!/^\d{2}(\.\d{1,2})?$/.test(rate) || Number(rate) < 25 || Number(rate) > 40) return { error: 'Check the rate. It is usually between 28% and 36%.' }
  const [whole, fraction = ''] = rate.split('.')
  return { rate: `${whole}.${fraction.padEnd(2, '0')}` }
}

export function readBirthYear(text: string, year: string): { born: number } | { error: string } {
  const born = Number(text.trim())
  return /^\d{4}$/.test(text.trim()) && born >= 1900 && born <= Number(year) - 10 ? { born } : { error: 'Enter the year with four digits, such as 1985.' }
}
