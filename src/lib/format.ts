import { decimalsOf } from './money.ts'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export const monthName = (month: number): string => MONTHS[month - 1]!

/** An amount as people type it, without thousands separators: 1234.50 */
export function plainAmount(minor: number, currency: string): string {
  const decimals = decimalsOf(currency)
  const digits = String(Math.abs(minor)).padStart(decimals + 1, '0')
  const whole = digits.slice(0, digits.length - decimals)
  return `${minor < 0 ? '−' : ''}${whole}${decimals ? `.${digits.slice(-decimals)}` : ''}`
}

const withThousands = (text: string) => text.replace(/\d+/, (whole) => whole.replace(/\B(?=(\d{3})+$)/g, ','))

export const formatAmount = (minor: number, currency: string): string => withThousands(plainAmount(minor, currency))

/** Whole kronor, for "About 10,193 SEK". */
export function formatWhole(ore: number): string {
  const kronor = Math.round(Math.abs(ore) / 100)
  return withThousands(`${ore < 0 && kronor ? '−' : ''}${kronor}`)
}

export function formatDate(date: string, style: 'full' | 'long' | 'short' | 'day'): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number]
  const weekday = DAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]!
  if (style === 'full') return `${weekday} ${day} ${monthName(month)} ${year}`
  if (style === 'long') return `${day} ${monthName(month)} ${year}`
  const short = `${day} ${monthName(month).slice(0, 3)}`
  return style === 'day' ? `${weekday.slice(0, 3)} ${short}` : short
}

/** "1 payout" or "10,000 payouts". */
export const countPayouts = (count: number): string => `${withThousands(String(count))} ${count === 1 ? 'payout' : 'payouts'}`
