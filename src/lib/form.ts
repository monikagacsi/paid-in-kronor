import { isDate } from './dates.ts'
import { plainAmount } from './format.ts'
import { decimalsOf, parseAmount, parseRate, type AmountProblem } from './money.ts'
import type { Entry, Payout, Sum } from './payout.ts'
import { findRate, type Rate, type RateFile } from './rates.ts'
import type { Buyer } from './tax.ts'

/** The form as typed. `ownRate` and `bank` are null until the user opens those fields. */
export type Fields = {
  platform: string
  date: string
  earned: string
  fee: string
  currency: string
  otherCurrency: string
  ownRate: string | null
  bank: string | null
  note: string
  original: string
  /** Empty means the same as for the platform. */
  buyer: Buyer | ''
}
export type Errors = Partial<Record<keyof Fields, string>>

export const OTHER = 'other'

export const emptyFields = (today: string, last?: Payout): Fields => ({
  platform: last?.platform ?? '', date: today, earned: '', fee: '', currency: last?.currency ?? 'USD', otherCurrency: '',
  ownRate: null, bank: null, note: '', original: '', buyer: '',
})

export const fieldsOf = (payout: Payout): Fields => ({
  platform: payout.platform,
  date: payout.date,
  earned: plainAmount(payout.earned, payout.currency),
  fee: plainAmount(payout.fee, payout.currency),
  currency: payout.currency,
  otherCurrency: '',
  ownRate: payout.rate.from === 'user' ? payout.rate.rate : null,
  bank: payout.bankOre === undefined ? null : plainAmount(payout.bankOre, 'SEK'),
  note: payout.note,
  original: payout.original,
  buyer: payout.buyer ?? '',
})

export function explain(problem: AmountProblem, text: string, currency: string, whenEmpty: string): string {
  switch (problem) {
    case 'empty':
      return whenEmpty
    case 'not a number':
      return 'Enter the amount as a number. For example 320.00 or 320,00.'
    case 'unclear': {
      const digits = text.replace(/\D/g, '')
      return `“${text.trim()}” can mean two amounts. Write ${digits} or ${digits}.00.`
    }
    case 'too many decimals':
      return `${currency} has ${decimalsOf(currency) || 'no'} decimals.`
    case 'too large':
      return 'This amount is too large.'
  }
}

/** Reads a SEK amount from the bank. */
export function readBank(text: string): { ore: number; error?: undefined } | { error: string } {
  const amount = parseAmount(text, 'SEK')
  return amount.ok ? { ore: amount.minor } : { error: explain(amount.problem, text, 'SEK', 'Enter the SEK you received') }
}

type Context = { rates: RateFile | null; today: string; platforms: string[]; previous?: Payout | undefined }

/** Reads the whole form. `sum` is there as soon as it can be calculated, `entry` only when everything is right. */
export function readForm(fields: Fields, { rates, today, platforms, previous }: Context): { errors: Errors; sum: Sum | null; entry: Entry | null } {
  const errors: Errors = {}

  const typed = fields.platform.trim()
  const platform = platforms.find((name) => name.toLowerCase() === typed.toLowerCase()) ?? typed
  if (!platform) errors.platform = 'Enter who paid you'

  const { date } = fields
  if (!isDate(date)) errors.date = 'Enter the date you were paid'
  else if (date > today) errors.date = 'This date is in the future'
  else if (date < '2000') errors.date = 'Check the year'

  const currency = fields.currency === OTHER ? fields.otherCurrency.trim().toUpperCase() : fields.currency
  if (!/^[A-Z]{3}$/.test(currency)) errors.otherCurrency = 'Enter the three-letter code, such as AED.'

  const earned = parseAmount(fields.earned, currency)
  if (!earned.ok) errors.earned = explain(earned.problem, fields.earned, currency, 'Enter what you earned')
  const fee = parseAmount(fields.fee.trim() || '0', currency)
  if (!fee.ok) errors.fee = explain(fee.problem, fields.fee, currency, '')
  if (earned.ok && fee.ok && !earned.minor && !fee.minor) errors.earned = 'Enter an amount above zero'

  const ownRate = fields.ownRate !== null && currency !== 'SEK' ? parseRate(fields.ownRate) : undefined
  if (ownRate === null) errors.ownRate = `Enter the SEK for 1 ${currency}. For example 10.52.`

  const bank = fields.bank === null ? null : readBank(fields.bank)
  if (bank?.error) errors.bank = bank.error

  if (errors.date || errors.otherCurrency || errors.ownRate || errors.bank || errors.earned || !earned.ok || !fee.ok) return { errors, sum: null, entry: null }

  const unchanged = previous?.rate.from === 'riksbanken' && previous.date === date && previous.currency === currency
  const rate: Rate = ownRate ? { from: 'user', rate: ownRate }
    : unchanged ? previous.rate
    : currency === 'SEK' ? { from: 'sek' }
    : rates ? findRate(rates, currency, date)
    : { from: 'none', reason: 'rates not loaded' }

  const sum: Sum = { currency, earned: earned.minor, fee: fee.minor, rate, ...(bank && !bank.error ? { bankOre: (bank as { ore: number }).ore } : {}) }
  const entry = errors.platform ? null : { ...sum, date, platform, note: fields.note.trim(), original: fields.original.trim(), ...(fields.buyer ? { buyer: fields.buyer } : {}) }
  return { errors, sum, entry }
}
