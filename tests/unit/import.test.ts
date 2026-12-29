import { describe, expect, test } from 'vitest'
import { readTable } from '../../src/lib/csv.ts'
import { checkImport, guessColumns, readDate, readMoney, type Answers, type Columns } from '../../src/lib/import.ts'
import type { Payout } from '../../src/lib/payout.ts'
import type { RateFile } from '../../src/lib/rates.ts'

const table = (text: string) => readTable(new TextEncoder().encode(text))
const rates: RateFile = {
  source: 'Sveriges Riksbank', unit: 'SEK for 1 unit', closedDays: [], calendarThrough: '2027-12-31',
  dates: ['2027-02-22', '2027-02-23', '2027-02-24'], rates: { USD: ['10', '10', '10.5'], EUR: ['11', '11', '11'] },
}
const example = `completed_on,item,"gross, ccy",ccy,platform_fee
2027-02-24,"Icon set, order 98",150.00,USD,30.00
2027-02-23,"Menu layout, order 93",95.00,USD,19.00
2027-02-23,Flyer,75.00,,15.00
`
const answers = (more: Partial<Answers> = {}): Answers => ({ currencies: {}, fixed: {}, ...more })
const check = (text: string, more: { answers?: Partial<Answers>; payouts?: Payout[]; columns?: Partial<Columns> } = {}) => {
  const read = table(text)
  return checkImport({
    table: read, columns: { ...guessColumns(read), ...more.columns }, platform: 'Design marketplace', answers: answers(more.answers),
    payouts: more.payouts ?? [], rates, today: '2027-03-22',
  })
}
const saved = (entries: object[]): Payout[] => entries.map((entry, i) => ({ id: String(i), number: i + 1, recorded: '2027-03-01', ...entry }) as Payout)

describe('columns', () => {
  const names = (text: string) => {
    const read = table(text)
    return Object.fromEntries(Object.entries(guessColumns(read)).map(([part, i]) => [part, i === null ? null : read.headers[i]]))
  }
  test('are guessed from their names and contents', () => {
    expect(names(example)).toEqual({ date: 'completed_on', note: 'item', earned: 'gross, ccy', fee: 'platform_fee', currency: 'ccy' })
    expect(names('Skapad;Utbetalningsdatum;Uppdrag;Belopp;Avgift;Valuta\n2027-02-01;2027-02-24;Logo;320,00;64,00;SEK')).toEqual({
      date: 'Utbetalningsdatum', note: 'Uppdrag', earned: 'Belopp', fee: 'Avgift', currency: 'Valuta',
    })
    expect(names('Transaction ID,Created,Paid out,Net amount,Service fee,Gross amount,Fee rate,Description\n1,2027-02-01,2027-02-24,80,20,100,0.2,Logo')).toMatchObject({
      date: 'Paid out', earned: 'Gross amount', fee: 'Service fee', note: 'Description', currency: null,
    })
  })
  test('that hold the amount after the fee are used without the fee, so it isn’t taken off twice', () => {
    expect(names('Date,Net,Fee\n2027-02-24,80.00,20.00')).toMatchObject({ earned: 'Net', fee: null })
  })
  test('that can’t be recognised are left for the user', () => {
    expect(names('a,b,c\nx,y,z')).toEqual({ date: null, note: null, earned: null, fee: null, currency: null })
    expect(names('when,what,how much\n2027-02-24,Logo,soon')).toMatchObject({ date: 'when', earned: null })
  })
})

describe('dates', () => {
  test.each([
    ['2027-02-24', '2027-02-24'], ['2027-02-24T23:59:00Z', '2027-02-24'], ['2027-02-24 10:11:12', '2027-02-24'], ['2027/02/24', '2027-02-24'], ['20270224', '2027-02-24'],
    ['24/02/2027', '2027-02-24'], ['02/24/2027', '2027-02-24'], ['2/24/2027 9:15 PM', '2027-02-24'], ['24.2.2027', '2027-02-24'], ['03.04.2027', '2027-04-03'],
    ['4/4/2027', '2027-04-04'], ['24 Feb 2027', '2027-02-24'], ['Feb 24, 2027', '2027-02-24'], ['Wed, February 24, 2027', '2027-02-24'], ['24-Feb-2027', '2027-02-24'], ['24 oktober 2026', '2026-10-24'], ['1 maj 2027', '2027-05-01'],
  ])('reads %s', (text, date) => expect(readDate(text)).toBe(date))
  test.each(['', 'soon', '2027-02-30', '31/02/2027', '24/02/27', '13/13/2027', '1234.50', '45000'])('refuses %s', (text) => expect(readDate(text)).toBeNull())
  test('sees when day and month can be swapped', () => {
    expect(readDate('03/04/2027')).toEqual({ dmy: '2027-04-03', mdy: '2027-03-04' })
  })
  test('one clear date in the file settles the others, else the user is asked', () => {
    const rows = (first: string) => `date,item,amount,currency\n${first},A,1,USD\n03/02/2027,B,2,USD\n`
    expect(check(rows('02/24/2027')).rows[1]!.entry!.date).toBe('2027-03-02')
    expect(check(rows('24/02/2027')).rows[1]!.entry!.date).toBe('2027-02-03')
    const unclear = check(rows('01/02/2027'))
    expect(unclear.dateSample).toEqual({ text: '01/02/2027', dmy: '2027-02-01', mdy: '2027-01-02' })
    expect(unclear.rows.map(({ state }) => state)).toEqual(['date order', 'date order'])
    expect(check(rows('01/02/2027'), { answers: { dateOrder: 'dmy' } }).rows[1]!.entry!.date).toBe('2027-02-03')
    // What the file itself shows is stronger than what was remembered.
    expect(check(rows('02/24/2027'), { answers: { dateOrder: 'dmy' } }).rows[1]!.entry!.date).toBe('2027-03-02')
  })
})

describe('amounts', () => {
  test.each([
    ['320.00', 32000, null], ['320,00', 32000, null], ['1 234,50 SEK', 123450, 'SEK'], ['USD 1,234.50', 123450, 'USD'], ['€75', 7500, 'EUR'], ['75.5 £', 7550, 'GBP'], ['US$10', 1000, 'USD'],
    ['$10.00', 1000, '$'], ['100 kr', 10000, 'kr'], ['-12.00', -1200, null], ['−12.00', -1200, null], ['(12.00)', -1200, null], ['-$12.00', -1200, '$'],
  ])('reads %s', (text, minor, currency) => expect(readMoney(text, 'USD', null)).toEqual({ minor, currency }))
  test.each(['', 'free', '1,234', '12.345', '1.2.3', '=1+1', '10 20'])('refuses %s', (text) => expect(readMoney(text, 'USD', null)).toBeNull())
  test('one clear amount in the file settles what 1,234 means', () => {
    expect(readMoney('1,234', 'USD', '.')).toEqual({ minor: 123400, currency: null })
    expect(readMoney('1.234', 'USD', ',')).toEqual({ minor: 123400, currency: null })
    expect(readMoney('1,234', 'USD', ',')).toBeNull()
    const file = (other: string) => `date,item,amount,currency\n2027-02-24,A,"1,234",USD\n2027-02-24,B,"${other}",USD\n`
    expect(check(file('75.00')).rows[0]!.entry!.earned).toBe(123400)
    expect(check(file('75')).rows[0]!).toMatchObject({ state: 'problem', problem: 'amount' })
  })
  test('a yen has no decimals', () => expect(readMoney('1,234', 'JPY', null)).toEqual({ minor: 1234, currency: null }))
})

describe('a check', () => {
  test('reads the example’s file, converts it, and asks for the missing currency', () => {
    const { rows, currencies } = check(example)
    expect(rows[0]).toMatchObject({
      line: 2, state: 'ready',
      entry: { date: '2027-02-24', platform: 'Design marketplace', note: 'Icon set, order 98', currency: 'USD', earned: 15000, fee: 3000, rate: { from: 'riksbanken', rate: '10.5', date: '2027-02-24' }, original: '' },
    })
    expect(rows[2]).toMatchObject({ state: 'currency', saysCurrency: '' })
    expect(currencies).toEqual([{ says: '', lines: [4] }])
    expect(check(example, { answers: { currencies: { '': 'EUR' } } }).rows[2]!.entry).toMatchObject({ currency: 'EUR', earned: 7500 })
  })

  test('asks about a sign or word that isn’t one known currency', () => {
    const file = 'date,amount,currency\n2027-02-24,$10,\n2027-02-24,10,Dollars\n2027-02-24,10,usd\n2027-02-24,10,XQZ\n'
    expect(check(file).currencies).toEqual([{ says: '$', lines: [2] }, { says: 'Dollars', lines: [3] }, { says: 'XQZ', lines: [5] }])
    expect(check(file, { answers: { currencies: { $: 'CAD' } } }).rows[0]!.entry!.currency).toBe('CAD')
  })

  test('reads fees written with or without a minus, and an empty fee as none', () => {
    const fees = check('date,amount,fee,currency\n2027-02-24,10,-2,USD\n2027-02-24,11,2,USD\n2027-02-24,12,,USD\n').rows.map(({ entry }) => entry!.fee)
    expect(fees).toEqual([200, 200, 0])
  })

  test('marks what can’t be read, and never guesses', () => {
    const { rows } = check('date,item,amount,fee,currency\n,A,1,0,USD\nsoon,B,1,0,USD\n2027-02-24,C,free,0,USD\n2027-02-24,D,-5,0,USD\n2027-02-24,E,5,some,USD\n2028-01-01,F,5,0,USD\n2027-02-24,G,0,0,USD\n2027-02-24,H,5,0,USD,extra\n')
    expect(rows.map(({ problem }) => problem)).toEqual(['no date', 'date', 'amount', 'negative', 'fee', 'future', 'amount', 'too wide'])
    expect(rows.every(({ entry }) => !entry)).toBe(true)
  })

  test('uses a row the user fixed', () => {
    const entry = check(example).rows[0]!.entry!
    const { rows } = check('date,amount,currency\nsoon,150.00,USD\n', { answers: { fixed: { 2: entry } } })
    expect(rows[0]).toMatchObject({ state: 'ready', entry })
  })

  test('a second import of the same file finds every payout again', () => {
    const file = 'date,item,amount,currency\n2027-02-24,A,40,USD\n2027-02-24,A,40,USD\n2027-02-24,B,40,USD\n'
    const first = check(file)
    const { rows } = check(file, { payouts: saved(first.rows.map(({ entry }) => ({ ...entry, imported: { id: 'x', file: 'a.csv' } }))) })
    expect(rows.map(({ duplicate }) => duplicate)).toEqual(['import', 'import', 'import'])
  })

  test('a payout added by hand counts once, and only on its own platform, day and amount', () => {
    const file = 'date,item,amount,currency\n2027-02-24,Card,40,USD\n2027-02-24,Other card,40,USD\n2027-02-23,Card,40,USD\n2027-02-24,Card,40,EUR\n'
    const entry = check(file).rows[0]!.entry!
    expect(check(file, { payouts: saved([{ ...entry, note: '', fee: 100 }]) }).rows.map(({ duplicate }) => duplicate)).toEqual(['hand', undefined, undefined, undefined])
    expect(check(file, { payouts: saved([{ ...entry, note: 'Other card' }]) }).rows.map(({ duplicate }) => duplicate)).toEqual([undefined, 'hand', undefined, undefined])
    expect(check(file, { payouts: saved([{ ...entry, platform: 'Elsewhere' }]) }).rows.every(({ duplicate }) => !duplicate)).toBe(true)
  })

  test('the same line twice in one file is asked about', () => {
    expect(check('id,date,amount,currency\n1,2027-02-24,40,USD\n1,2027-02-24,40,USD\n2,2027-02-24,40,USD\n').rows.map(({ duplicate }) => duplicate)).toEqual([undefined, 'file', undefined])
  })

  test('cells that hold HTML or a formula stay plain text', () => {
    const { rows } = check('date,item,amount,currency\n2027-02-24,<img src=x onerror=alert(1)>,1,USD\n2027-02-24,=HYPERLINK("x"),2,USD\n')
    expect(rows.map(({ entry }) => entry!.note)).toEqual(['<img src=x onerror=alert(1)>', '=HYPERLINK("x")'])
  })

  test('10,000 rows are read within two seconds, twice over', () => {
    const lines = Array.from({ length: 10_000 }, (_, i) => `2027-02-${String((i % 24) + 1).padStart(2, '0')},Task ${i},${(i % 900) + 1}.50,USD`)
    const text = `date,item,amount,currency\n${lines.join('\n')}`
    const start = performance.now()
    const first = check(text)
    const again = check(text, { payouts: saved(first.rows.map(({ entry }) => entry!)) })
    expect(first.rows.filter(({ state }) => state === 'ready')).toHaveLength(10_000)
    expect(again.rows.filter(({ duplicate }) => duplicate)).toHaveLength(10_000)
    expect(performance.now() - start).toBeLessThan(2000)
  })
})
