import type { Table, TableRow } from './csv.ts'
import { decimalShownBy, orderShownBy, readCurrency, readDate, readMoney, type DateOrder, type Decimal, type UnclearDate } from './file-values.ts'
import type { Entry, Payout } from './payout.ts'
import { findRate, type RateFile } from './rates.ts'

export { readDate, readMoney }

export const PARTS = ['date', 'note', 'earned', 'fee', 'currency'] as const
export type Part = (typeof PARTS)[number]
/** The column each part is in, or null when the file doesn't have it. */
export type Columns = Record<Part, number | null>

/** What is remembered about a platform after its first file. */
export type Setup = { columns: Record<Part, string | null>; dateOrder?: DateOrder; currencies: Record<string, string> }
export type Setups = Record<string, Setup>

export type Answers = {
  dateOrder?: DateOrder | undefined
  /** By what the file says, such as "$" or nothing at all. */
  currencies: Record<string, string>
  /** Rows the user corrected by hand, by line. */
  fixed: Record<number, Entry>
}

export type RowProblem = 'too wide' | 'no date' | 'date' | 'future' | 'amount' | 'negative' | 'fee'
export type CheckedRow = {
  line: number
  state: 'ready' | 'date order' | 'currency' | 'problem'
  problem?: RowProblem
  /** Only when everything was read. */
  entry?: Entry
  /** Likely there already: from an earlier import, added by hand, or the same line twice in this file. */
  duplicate?: 'import' | 'hand' | 'file'
  saysCurrency?: string
  /** What could be read, to show in a question. */
  date: string | null
  note: string
  earned: number | null
  cells: string[]
}
export type Check = {
  rows: CheckedRow[]
  dateSample: (UnclearDate & { text: string }) | null
  dateOrder: DateOrder | undefined
  currencies: { says: string; lines: number[] }[]
}

const simple = (header: string) => header.toLowerCase().replace(/[^\p{L}\d%]+/gu, ' ').trim()
const isMoney = (text: string) => readMoney(text, 'USD', '.') !== null || readMoney(text, 'USD', ',') !== null

/** Finds the columns by their names, and checks that the contents fit. */
export function guessColumns({ headers, rows }: Table): Columns {
  const names = headers.map(simple)
  const sample = rows.slice(0, 200)
  const taken = new Set<number>()
  const mostly = (i: number, fits: (text: string) => boolean) => {
    const cells = sample.map(({ cells }) => cells[i] ?? '').filter(Boolean)
    return cells.length > 0 && cells.filter(fits).length * 2 >= cells.length
  }
  const find = (patterns: RegExp[], not: RegExp | null, fits: (text: string) => boolean): number | null => {
    for (const pattern of patterns) {
      const i = names.findIndex((name, i) => !taken.has(i) && pattern.test(name) && !not?.test(name) && mostly(i, fits))
      if (i >= 0) {
        taken.add(i)
        return i
      }
    }
    return null
  }

  const isDateText = (text: string) => readDate(text) !== null
  let date = find([/paid|payout|payment|utbetal|betald/, /complet|settle|processed|slutf/, /date|datum|\bda[yg]\b|when/], null, isDateText)
  if (date === null) {
    const dates = names.flatMap((_, i) => (mostly(i, isDateText) ? [i] : []))
    if (dates.length === 1) taken.add((date = dates[0]!))
  }
  const currency = find([/currency|valuta|\bccy\b|\bcurr\b/], null, (text) => /^\p{L}{3}$/u.test(text))
  const isPart = /fee|avgift|commission|provision|charge|tax|moms|\bvat\b|\brate\b|kurs|\bid\b|balance|saldo|percent|procent|%/
  const earned = find([/gross|brutto/, /earn|intj|income|inkomst/, /^(?!.*\bnet(to)?\b).*(amount|belopp|total|\bsum|price|pris|value)/, /\bnet(to)?\b|payout|paid/], isPart, isMoney)
  const isNet = earned !== null && /\bnet(to)?\b/.test(names[earned]!) && !/gross|brutto/.test(names[earned]!)
  const fee = isNet ? null : find([/fee|avgift|commission|provision|charge|deduct|avdrag/], /\brate\b|percent|procent|%|after|\bnet\b/, isMoney)
  const note = find(
    [/descr|beskriv/, /item|titl?e|project|projekt|\bjob|task|uppdrag|assignment/, /order|client|customer|kund|köpare|\bfor\b|memo|note|detail|what|text|name/],
    /\bid\b|type|typ\b|status|currency|valuta/, (text) => !isDateText(text) && !isMoney(text),
  )
  return { date, note, earned, fee, currency }
}

/** The remembered columns, if this file has all of them. */
export function columnsFrom(setup: Setup, headers: string[]): Columns | null {
  const columns = Object.fromEntries(PARTS.map((part) => [part, setup.columns[part] === null ? null : headers.indexOf(setup.columns[part])])) as Columns
  return Object.values(columns).includes(-1) ? null : columns
}

type Context = { table: Table; columns: Columns; platform: string; answers: Answers; payouts: Payout[]; rates: RateFile | null; today: string }

/** Reads every row. Nothing is saved, and whatever is unclear is marked instead of guessed. */
export function checkImport({ table, columns, platform, answers, payouts, rates, today }: Context): Check {
  const cell = (row: TableRow, part: Part) => (columns[part] === null ? '' : (row.cells[columns[part]] ?? ''))

  const orders = new Set(table.rows.map((row) => orderShownBy(cell(row, 'date'))).filter((order) => order !== null))
  const dateOrder = orders.size === 1 ? [...orders][0] : answers.dateOrder
  const decimals = new Set(table.rows.flatMap((row) => [decimalShownBy(cell(row, 'earned')), decimalShownBy(cell(row, 'fee'))]).filter((sign) => sign !== null))
  const decimal: Decimal | null = decimals.size === 1 ? [...decimals][0]! : null

  let dateSample: Check['dateSample'] = null
  const unknown = new Map<string, number[]>()

  const rows = table.rows.map((row): CheckedRow => {
    const { line, cells } = row
    const fixed = answers.fixed[line]
    if (fixed) return { line, cells, state: 'ready', entry: fixed, date: fixed.date, note: fixed.note, earned: fixed.earned }

    const dateText = cell(row, 'date')
    const read = readDate(dateText)
    const unclear = read !== null && typeof read === 'object'
    const date = unclear ? (dateOrder ? read[dateOrder] : null) : read

    // How the amount is read depends on the currency, because a yen has no decimals.
    const inCell = readMoney(cell(row, 'earned'), 'USD', decimal)?.currency ?? ''
    const says = cell(row, 'currency') || inCell
    const currency = readCurrency(says) ?? (Object.hasOwn(answers.currencies, says) ? answers.currencies[says]! : null)
    const earned = readMoney(cell(row, 'earned'), currency ?? 'USD', decimal)?.minor ?? null
    const fee = cell(row, 'fee') ? (readMoney(cell(row, 'fee'), currency ?? 'USD', decimal)?.minor ?? null) : 0
    const note = cell(row, 'note').slice(0, 300)
    const shown = { line, cells, date, note, earned }

    const problem: RowProblem | null =
      row.tooWide ? 'too wide'
      : !dateText ? 'no date'
      : read === null || (date !== null && date < '2000') ? 'date'
      : date !== null && date > today ? 'future'
      : earned === null || (earned === 0 && !fee) ? 'amount'
      : earned < 0 ? 'negative'
      : fee === null ? 'fee'
      : null
    if (problem) return { ...shown, state: 'problem', problem }

    if (!currency) unknown.set(says, [...(unknown.get(says) ?? []), line])
    if (date === null) {
      dateSample ??= { ...(read as UnclearDate), text: dateText }
      return { ...shown, state: 'date order' }
    }
    if (!currency) return { ...shown, state: 'currency', saysCurrency: says }
    const rate = currency === 'SEK' ? { from: 'sek' as const } : rates ? findRate(rates, currency, date) : { from: 'none' as const, reason: 'rates not loaded' as const }
    // Platforms write a fee as 5.00 or as -5.00.
    return { ...shown, state: 'ready', entry: { date, platform, currency, earned: earned!, fee: Math.abs(fee!), rate, note, original: '' } }
  })

  markDuplicates(rows, payouts)
  return { rows, dateSample, dateOrder, currencies: [...unknown].map(([says, lines]) => ({ says, lines })) }
}

/** Each payout in the log explains at most one row, so two equal payouts on one day are both kept. */
function markDuplicates(rows: CheckedRow[], payouts: Payout[]) {
  const keyOf = ({ platform, date, currency, earned }: Entry) => `${platform.toLowerCase()}|${date}|${currency}|${earned}`
  const known = new Map<string, Payout[]>()
  for (const payout of payouts) {
    const key = keyOf(payout)
    const others = known.get(key)
    if (others) others.push(payout)
    else known.set(key, [payout])
  }
  const match = (fits: (payout: Payout, entry: Entry) => boolean) => {
    for (const row of rows) {
      if (!row.entry || row.duplicate) continue
      const candidates = known.get(keyOf(row.entry)) ?? []
      const i = candidates.findIndex((payout) => fits(payout, row.entry!))
      if (i >= 0) row.duplicate = candidates.splice(i, 1)[0]!.imported ? 'import' : 'hand'
    }
  }
  match((payout, entry) => payout.note === entry.note)
  match(() => true)

  const lines = new Set<string>()
  for (const row of rows) {
    const line = JSON.stringify(row.cells)
    if (lines.has(line) && row.entry && !row.duplicate) row.duplicate = 'file'
    lines.add(line)
  }
}

/** What to remember, so the next file from this platform needs no questions about its columns. */
export function setupFrom({ headers }: Table, columns: Columns, check: Check, currencies: Record<string, string>): Setup {
  const names = Object.fromEntries(PARTS.map((part) => [part, columns[part] === null ? null : headers[columns[part]]!])) as Setup['columns']
  // An empty cell in a currency column is an exception, so it is asked about each time.
  const remembered = Object.fromEntries(Object.entries(currencies).filter(([says]) => says || columns.currency === null))
  return { columns: names, ...(check.dateOrder ? { dateOrder: check.dateOrder } : {}), currencies: remembered }
}
