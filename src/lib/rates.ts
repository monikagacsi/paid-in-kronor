import { addDays, isDate, isWeekend } from './dates.ts'
import { isRate } from './money.ts'

/** The file published with the site. Each currency has one rate per date, in the same order as `dates`. */
export type RateFile = {
  source: 'Sveriges Riksbank'
  unit: 'SEK for 1 unit'
  /** Weekdays when Swedish banks are closed, so no rate is expected. */
  closedDays: string[]
  calendarThrough: string
  dates: string[]
  rates: Record<string, (string | null)[]>
}

export type NoRateReason = 'not published yet' | 'too early' | 'currency not covered' | 'missing from the rate file' | 'rates not loaded'

/** Where a payout's rate came from. It is saved with the payout. */
export type Rate =
  | { from: 'riksbanken'; rate: string; date: string }
  | { from: 'user'; rate: string }
  | { from: 'sek' }
  | { from: 'none'; reason: NoRateReason }

/** The longest closed stretches are about five days, so a wider gap means the file is incomplete. */
const LONGEST_GAP_DAYS = 7

export function isBankDay(file: Pick<RateFile, 'closedDays' | 'calendarThrough'>, date: string): boolean {
  return !isWeekend(date) && (date > file.calendarThrough || !file.closedDays.includes(date))
}

/** Riksbanken's rate for a day. On a closed day it is the latest earlier rate, with that rate's own date. */
export function findRate(file: RateFile, currency: string, date: string): Rate {
  if (!isDate(date)) throw new Error(`Not a date: ${date}`)
  if (currency === 'SEK') return { from: 'sek' }
  const none = (reason: NoRateReason): Rate => ({ from: 'none', reason })
  if (!Object.hasOwn(file.rates, currency)) return none('currency not covered')
  if (date < file.dates[0]!) return none('too early')

  const rates = file.rates[currency]!
  const newest = file.dates[rates.findLastIndex((rate) => rate !== null)]
  if (newest === undefined) return none('missing from the rate file')
  for (let day = addDays(newest, 1); day <= date; day = addDays(day, 1)) {
    if (isBankDay(file, day)) return none('not published yet')
  }

  const index = file.dates.findLastIndex((day, i) => day <= date && rates[i] !== null)
  const found = file.dates[index]
  if (found === undefined || found < addDays(date, -LONGEST_GAP_DAYS)) return none('missing from the rate file')
  return { from: 'riksbanken', rate: rates[index]!, date: found }
}

/** Reads and checks the rate file. A file that is damaged in any way is refused as a whole. */
export function readRateFile(text: string): RateFile {
  const refuse = (why: string): never => {
    throw new Error(`Can't use the rate file: ${why}`)
  }
  let file: RateFile
  try {
    file = JSON.parse(text)
  } catch {
    return refuse('it is not complete JSON')
  }
  if (file?.source !== 'Sveriges Riksbank' || file.unit !== 'SEK for 1 unit') refuse('unknown source or unit')
  if (!Array.isArray(file.closedDays) || !file.closedDays.every(isDate) || !isDate(file.calendarThrough)) refuse('bad calendar')
  if (!Array.isArray(file.dates) || !file.dates.length || !file.dates.every(isDate)) refuse('bad dates')
  if (file.dates.some((date, i) => i > 0 && date <= file.dates[i - 1]!)) refuse('dates out of order')
  if (typeof file.rates !== 'object' || !file.rates || !Object.keys(file.rates).length) refuse('no rates')
  for (const [currency, rates] of Object.entries(file.rates)) {
    if (!Array.isArray(rates) || rates.length !== file.dates.length) refuse(`${currency} doesn't match the dates`)
    if (!rates.every((rate) => rate === null || isRate(rate))) refuse(`bad rate for ${currency}`)
  }
  return file
}
