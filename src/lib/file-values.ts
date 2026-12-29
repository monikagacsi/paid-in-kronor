import { isDate } from './dates.ts'
import { parseAmount } from './money.ts'

// Reads dates and amounts as platforms write them. Anything that can mean two things is never guessed.

export type DateOrder = 'dmy' | 'mdy'
/** A date such as 03/04/2027, with both meanings. */
export type UnclearDate = Record<DateOrder, string>

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'ma[yj]', 'jun', 'jul', 'aug', 'sep', 'o[ck]t', 'nov', 'dec'].map((start) => new RegExp(`^${start}[a-z]*\\.?$`, 'i'))
const WEEKDAY = /^(mon|tue|wed|thu|fri|sat|sun|mån|tis|ons|tor|fre|lör|sön)[a-zåäö]*\.?,?\s+/i

const build = (year: string, month: string | number, day: string): string | null => {
  const date = `${year}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}`
  return isDate(date) ? date : null
}

export function readDate(text: string): string | UnclearDate | null {
  const date = text.trim().replace(/[T ,]+\d{1,2}[:.]\d{2}([:. ].*|[AZ+-].*)?$/i, '').replace(WEEKDAY, '')
  let parts = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(date) ?? /^(20\d{2})(\d{2})(\d{2})$/.exec(date)
  if (parts) return build(parts[1]!, parts[2]!, parts[3]!)

  parts = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4})$/.exec(date)
  if (parts) {
    const [, a, separator, b, year] = parts as unknown as [string, string, string, string, string]
    const dmy = build(year, b, a)
    // With dots, the day always comes first.
    if (separator === '.') return dmy
    const mdy = build(year, a, b)
    return dmy && mdy && dmy !== mdy ? { dmy, mdy } : (dmy ?? mdy)
  }

  const words = /^(\d{1,2})[ -]+([a-z]+\.?)[ ,-]+(\d{4})$/i.exec(date) ?? /^([a-z]+\.?) +(\d{1,2})(?:st|nd|rd|th)?,? +(\d{4})$/i.exec(date)
  if (!words) return null
  const [day, name] = /^\d/.test(words[1]!) ? [words[1]!, words[2]!] : [words[2]!, words[1]!]
  const month = MONTHS.findIndex((pattern) => pattern.test(name)) + 1
  return month ? build(words[3]!, month, day) : null
}

/** Which order a clear date shows, such as 24/02/2027. */
export function orderShownBy(text: string): DateOrder | null {
  const parts = /^\s*(\d{1,2})[-/](\d{1,2})[-/]\d{4}\b/.exec(text)
  if (!parts || typeof readDate(text) !== 'string') return null
  return Number(parts[1]) > 12 ? 'dmy' : Number(parts[2]) > 12 ? 'mdy' : null
}

const KNOWN = new Set(Intl.supportedValuesOf('currency'))
export const allCurrencies = (): string[] => [...KNOWN]
const SIGNS: Record<string, string> = { '€': 'EUR', '£': 'GBP', US$: 'USD' }

/** The currency a word or sign stands for. "$" and "kr" can mean several, so they give null. */
export function readCurrency(text: string): string | null {
  const word = text.trim().toUpperCase()
  if (Object.hasOwn(SIGNS, word)) return SIGNS[word]!
  return KNOWN.has(word) ? word : null
}

export type Decimal = '.' | ','

/** Which decimal sign a clear amount shows, such as 320.00 or 1.234.567. */
export function decimalShownBy(text: string): Decimal | null {
  const digits = /\d[\d .,'’\u00a0\u202f]*/.exec(text)?.[0].trim() ?? ''
  const signs = digits.replace(/[^.,]/g, '')
  const last = signs.at(-1) as Decimal | undefined
  if (!last) return null
  const other = last === '.' ? ',' : '.'
  if (signs.includes(other)) return signs.indexOf(last) === signs.length - 1 ? last : null
  if (signs.length > 1) return other
  return /[.,]\d{3}$/.test(digits) ? null : last
}

/** Reads an amount with or without a minus and a currency. `currency` is what the cell itself says, as a code if it is clear. */
export function readMoney(text: string, currency: string, decimal: Decimal | null): { minor: number; currency: string | null } | null {
  let rest = text.trim()
  let negative = false
  const strip = (pattern: RegExp) => {
    const parts = pattern.exec(rest)
    if (!parts || negative) return
    negative = true
    rest = `${parts[1]}${parts[2] ?? ''}`.trim()
  }
  strip(/^\((.*)\)$/)
  strip(/^([^\d\-−]*)[-−]\s*(.*)$/)
  strip(/^(.*\d)\s*[-−]$/)

  const parts = /^([\p{L}\p{Sc}]{0,10})\s*(\d(?:[\d .,'’\u00a0\u202f]*\d)?)\s*([\p{L}\p{Sc}]{0,10})$/u.exec(rest)
  if (!parts || (parts[1] && parts[3])) return null
  const says = parts[1] || parts[3] || null

  let digits = parts[2]!
  if (decimal && /^\d{1,3}[.,]\d{3}$/.test(digits)) {
    // "1,234" is a thousand and something once the file has shown that its decimals use the other sign.
    if (digits.includes(decimal)) return null
    digits = digits.replace(/[.,]/, '')
  }
  const amount = parseAmount(digits, currency)
  return amount.ok ? { minor: negative && amount.minor ? -amount.minor : amount.minor, currency: says && (readCurrency(says) ?? says) } : null
}
