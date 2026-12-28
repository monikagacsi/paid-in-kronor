import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { addDays } from '../src/lib/dates.ts'
import { isRate } from '../src/lib/money.ts'
import { isBankDay, readRateFile, type RateFile } from '../src/lib/rates.ts'

const SERVICE = 'https://api.riksbank.se/swea/v1'
const CURRENCIES_AGAINST_SEK = 130
const ALWAYS_EXPECTED = ['USD', 'EUR', 'GBP']
const TRIES = 4

type Options = {
  path: string
  /** Today's date in Sweden. */
  today: string
  /** Where a new file begins. */
  firstDay: string
  get: (url: string) => Promise<string>
}
type Table = Map<string, Map<string, string>>

/** Fetches a page as text. Waits a minute and tries again if the service is busy, because its limit is per minute. */
export async function getText(url: string, fetchPage = fetch, wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))) {
  for (let attempt = 1; ; attempt++) {
    let problem: string
    try {
      const response = await fetchPage(url, { signal: AbortSignal.timeout(60_000) })
      if (response.ok) return await response.text()
      problem = `status ${response.status}`
      if (response.status < 500 && response.status !== 429) attempt = TRIES
    } catch (error) {
      problem = String(error)
    }
    if (attempt >= TRIES) throw new Error(`Riksbanken didn't answer ${url}: ${problem}`)
    await wait(60_000)
  }
}

/** Reads rates by date and currency, keeping each rate as the text Riksbanken sent. */
function readObservations(text: string, today: string): Table {
  // `source` is the exact text of a number, before it becomes a JavaScript number.
  const asText = (key: string, value: unknown, context?: { source?: string }) => (key === 'value' ? (context?.source ?? value) : value)
  const rows: unknown = JSON.parse(text, asText as Parameters<typeof JSON.parse>[1])
  if (!Array.isArray(rows) || !rows.length) throw new Error('Riksbanken sent no rates')
  const table: Table = new Map()
  for (const { seriesId, date, value } of rows) {
    const currency = /^SEK([A-Z]{3})PMI$/.exec(seriesId)?.[1]
    if (!currency) continue
    if (!isRate(value)) throw new Error(`Unusable rate for ${currency} on ${date}: ${value}`)
    if (date > today) throw new Error(`Rate from the future: ${currency} on ${date}`)
    if (!table.has(date)) table.set(date, new Map())
    table.get(date)!.set(currency, value)
  }
  for (const [date, rates] of table) {
    const absent = ALWAYS_EXPECTED.filter((currency) => !rates.has(currency))
    if (absent.length) throw new Error(`No rate for ${absent.join(', ')} on ${date}`)
  }
  return table
}

function readCalendar(text: string, today: string) {
  const days: { calendarDate: string; swedishBankday: boolean }[] = JSON.parse(text)
  const calendarThrough = days.at(-1)?.calendarDate
  if (!calendarThrough || calendarThrough < today) throw new Error('The calendar of bank days ends too soon')
  const closed = days.filter((day) => day.swedishBankday === false).map((day) => day.calendarDate)
  // Weekends are always closed, so only the other closed days are listed.
  return { calendarThrough, closedDays: closed.filter((date) => isBankDay({ closedDays: [], calendarThrough }, date)) }
}

function toTable(file: RateFile): Table {
  return new Map(file.dates.map((date, i) => [
    date,
    new Map(Object.entries(file.rates).flatMap(([currency, rates]) => (rates[i] ? [[currency, rates[i]] as const] : []))),
  ]))
}

/** A rate that doubles or halves from one day to the next is far more likely a changed unit than a real change. */
function checkJumps(file: RateFile) {
  for (const [currency, rates] of Object.entries(file.rates)) {
    let before: number | undefined
    rates.forEach((rate, i) => {
      if (rate === null) return
      const now = Number(rate)
      if (before && (now > before * 2 || now < before / 2)) throw new Error(`${currency} jumps from ${before} to ${rate} on ${file.dates[i]}`)
      before = now
    })
  }
}

const asText = (file: RateFile) => {
  const { rates, ...rest } = file
  const lines = Object.entries(rates).map(([currency, list]) => `    ${JSON.stringify(currency)}: ${JSON.stringify(list)}`)
  const top = Object.entries(rest).map(([key, value]) => `  ${JSON.stringify(key)}: ${JSON.stringify(value)}`)
  return `{\n${[...top, `  "rates": {\n${lines.join(',\n')}\n  }`].join(',\n')}\n}\n`
}

/** Adds the newest rates to the published file. Any problem stops it before the file is touched. */
export async function updateRates({ path, today, firstDay, get }: Options) {
  const old = existsSync(path) ? readRateFile(readFileSync(path, 'utf8')) : null
  const start = old?.dates[0] ?? firstDay
  const twoWeeksBack = old ? addDays(old.dates.at(-1)!, -14) : start
  const from = twoWeeksBack < start ? start : twoWeeksBack

  const fresh = readObservations(await get(`${SERVICE}/Observations/ByGroup/${CURRENCIES_AGAINST_SEK}/${from}/${today}`), today)
  const calendar = readCalendar(await get(`${SERVICE}/CalendarDays/${start}/${addDays(today, 365)}`), today)

  const table = old ? toTable(old) : new Map()
  const added: string[] = []
  const corrected: string[] = []
  for (const [date, rates] of fresh) {
    const known = table.get(date)
    if (!known) added.push(date)
    for (const [currency, rate] of rates) {
      const before = known?.get(currency)
      if (before && before !== rate) corrected.push(`${currency} ${date}: ${before} → ${rate}`)
    }
    table.set(date, new Map([...(known ?? []), ...rates]))
  }

  const dates = [...table.keys()].sort()
  const currencies = [...new Set([...table.values()].flatMap((rates) => [...rates.keys()]))].sort()
  const file: RateFile = {
    source: 'Sveriges Riksbank',
    unit: 'SEK for 1 unit',
    ...calendar,
    dates,
    rates: Object.fromEntries(currencies.map((currency) => [currency, dates.map((date) => table.get(date)!.get(currency) ?? null)])),
  }
  checkJumps(file)
  const text = asText(file)
  readRateFile(text)

  // Written beside the old file and then swapped in, so a stop halfway can't leave a broken file.
  if (!old || text !== readFileSync(path, 'utf8')) {
    writeFileSync(`${path}.new`, text)
    renameSync(`${path}.new`, path)
  }

  const missing: string[] = []
  for (let day = start; day < today; day = addDays(day, 1)) if (isBankDay(file, day) && !table.has(day)) missing.push(day)
  return { added: added.sort(), corrected, missing, newest: dates.at(-1)! }
}

if (import.meta.main) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(new Date())
  const result = await updateRates({ path: 'public/rates.json', today, firstDay: '2025-12-29', get: getText })
  console.log(`Newest rates: ${result.newest}. Days added: ${result.added.length}.`)
  if (result.corrected.length) console.log(`Corrected by Riksbanken:\n${result.corrected.join('\n')}`)
  if (result.missing.length) {
    console.error(`Bank days without rates: ${result.missing.join(', ')}`)
    process.exitCode = 1
  }
}
