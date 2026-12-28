// Money is always a whole number of the currency's smallest unit: öre, cents, yen.

/** Currencies that don't have two decimals, from ISO 4217. Saved amounts depend on this list, so never change an entry. */
const DECIMALS: Record<string, number> = {
  BIF: 0, CLP: 0, DJF: 0, GNF: 0, ISK: 0, JPY: 0, KMF: 0, KRW: 0, PYG: 0, RWF: 0, UGX: 0, VND: 0, VUV: 0, XAF: 0, XOF: 0, XPF: 0,
  BHD: 3, IQD: 3, JOD: 3, KWD: 3, LYD: 3, OMR: 3, TND: 3,
}

const LARGEST = 1_000_000_000_000n

export const decimalsOf = (currency: string): number => (Object.hasOwn(DECIMALS, currency) ? DECIMALS[currency]! : 2)

export type AmountProblem = 'empty' | 'not a number' | 'unclear' | 'too many decimals' | 'too large'
export type AmountResult = { ok: true; minor: number } | { ok: false; problem: AmountProblem }

/** Reads an amount as people and platforms write it. Refuses anything that can mean two different amounts. */
export function parseAmount(text: string, currency: string): AmountResult {
  const refuse = (problem: AmountProblem): AmountResult => ({ ok: false, problem })
  const amount = text.trim().replace(/[\u00a0\u2009\u202f]/g, ' ').replaceAll('’', "'")
  if (!amount) return refuse('empty')
  if (!/^\d([\d .,']*\d)?$/.test(amount)) return refuse('not a number')

  const decimals = decimalsOf(currency)
  // Thousands in groups of three with one kind of separator, then perhaps decimals with another kind.
  const grouped = /^([1-9]\d{0,2}(?:([ .,'])\d{3})(?:\2\d{3})*)(?:(?!\2)[.,](\d+))?$/.exec(amount)
  const plain = /^(\d+)(?:[.,](\d+))?$/.exec(amount)
  // "1,234" is either 1234 or 1.234, unless the currency has no decimals.
  if (grouped && plain && decimals > 0) return refuse('unclear')
  if (!grouped && !plain) return refuse('unclear')

  const whole = grouped ? grouped[1]!.replace(/\D/g, '') : plain![1]!
  const fraction = ((grouped ? grouped[3] : plain![2]) ?? '').replace(/0+$/, '')
  if (fraction.length > decimals) return refuse('too many decimals')

  const minor = BigInt(whole + fraction.padEnd(decimals, '0'))
  return minor > LARGEST ? refuse('too large') : { ok: true, minor: Number(minor) }
}

/** Reads a rate the user types. A rate is kept as text, so no digit is lost. */
export function parseRate(text: string): string | null {
  const rate = text.trim().replace(',', '.')
  return /^\d{1,6}(\.\d{1,10})?$/.test(rate) && /[1-9]/.test(rate) ? rate : null
}

export const isRate = (rate: unknown): rate is string => typeof rate === 'string' && /^\d+(\.\d+)?$/.test(rate) && /[1-9]/.test(rate)

/** Converts to öre with exact whole-number arithmetic. Half an öre is rounded away from zero. */
export function convertToOre(minor: number, currency: string, rate: string): number {
  if (!isRate(rate)) throw new Error(`Not a usable rate: ${rate}`)
  const [whole, fraction = ''] = rate.split('.')
  const divisor = 10n ** BigInt(fraction.length + decimalsOf(currency))
  const product = BigInt(minor) * BigInt(whole! + fraction) * 100n
  const size = product < 0n ? -product : product
  const rounded = (size * 2n + divisor) / (divisor * 2n)
  return Number(product < 0n ? -rounded : rounded)
}
