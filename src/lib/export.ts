import { plainAmount } from './format.ts'
import { feeSekOf, sekOf, type Payout } from './payout.ts'
import { BUYER_NAMES, buyerOf, type Buyer } from './tax.ts'

/** Swedish and most European spreadsheets expect 1234,50 and semicolons. English ones expect 1234.50 and commas. */
export type CsvStyle = 'comma' | 'point'

/** Text goes in quotes. A spreadsheet runs text that begins like a formula, so an apostrophe keeps it text. */
function textCell(text: string): string {
  const line = text.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ')
  return `"${(/^\s*[=+\-@＝＋－＠]/u.test(line) ? `'${line}` : line).replaceAll('"', '""')}"`
}

/** Oldest first, as in a journal. */
export const byDate = (payouts: Payout[]): Payout[] => [...payouts].sort((a, b) => a.date.localeCompare(b.date) || a.number - b.number)

function rateFrom({ rate, bankOre }: Payout): string {
  if (bankOre !== undefined) return 'Bank amount'
  return { riksbanken: 'Sveriges Riksbank', user: 'Entered by hand', sek: 'Paid in SEK', none: 'No rate yet' }[rate.from]
}

/** One row per payout. With `buyers`, for those who report moms, each row also says who the buyer is. */
export function payoutsCsv(payouts: Payout[], { style, buyers }: { style: CsvStyle; buyers: Record<string, Buyer> | null }): string {
  const number = (text: string) => (style === 'comma' ? text.replace('.', ',') : text)
  // Numbers use the plain minus sign, because a spreadsheet reads "−" as text.
  const amount = (minor: number | null, currency: string) => (minor === null ? '' : number(plainAmount(minor, currency).replace('−', '-')))

  const columns: [string, (payout: Payout) => string][] = [
    ['No.', ({ number }) => String(number)],
    ['Date paid', ({ date }) => date],
    ['Date recorded', ({ recorded }) => recorded],
    ['Paid by', ({ platform }) => textCell(platform)],
    ['What it was for', ({ note }) => textCell(note)],
    ['Currency', ({ currency }) => currency],
    ['Earned', ({ earned, currency }) => amount(earned, currency)],
    ['Fee', ({ fee, currency }) => amount(fee, currency)],
    ['After fee', ({ earned, fee, currency }) => amount(earned - fee, currency)],
    // With a bank amount the rate wasn't used, so showing it would only make the sum look wrong.
    ['SEK for 1 unit', ({ rate, bankOre }) => ('rate' in rate && bankOre === undefined ? number(rate.rate) : '')],
    ['Rate date', ({ rate, bankOre }) => (rate.from === 'riksbanken' && bankOre === undefined ? rate.date : '')],
    ['Rate from', rateFrom],
    ['Fee in SEK', (payout) => amount(sekOf(payout) === null ? null : feeSekOf(payout), 'SEK')],
    ['SEK after fee', (payout) => amount(sekOf(payout), 'SEK')],
    ['Original saved in', ({ original }) => textCell(original)],
  ]
  if (buyers) {
    columns.push(['Buyer for moms', ({ buyer, platform }) => {
      const known = buyer ?? buyerOf(platform, buyers)
      return known ? BUYER_NAMES[known] : ''
    }])
  }

  const separator = style === 'comma' ? ';' : ','
  const lines = [columns.map(([name]) => name), ...byDate(payouts).map((payout) => columns.map(([, cell]) => cell(payout)))]
  // Excel recognises Swedish letters only when the file begins with this mark.
  return `\uFEFF${lines.map((cells) => cells.join(separator)).join('\r\n')}`
}

/** A file name without its ending, such as "paid-in-kronor-2027-03-tutoring-site". */
export function exportName(period: string, platform: string): string {
  const name = platform.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
  return ['paid-in-kronor', period, name].filter(Boolean).join('-')
}
