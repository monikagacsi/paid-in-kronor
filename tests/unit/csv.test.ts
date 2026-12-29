import { expect, test } from 'vitest'
import { FileProblem, readTable } from '../../src/lib/csv.ts'

const utf8 = (text: string) => new TextEncoder().encode(text)
const problem = (bytes: Uint8Array) => {
  try {
    readTable(bytes)
  } catch (error) {
    expect(error).toBeInstanceOf(FileProblem)
    return (error as FileProblem).kind
  }
  return null
}

test.each([
  ['commas', 'date,item,amount\n2027-02-24,"Logo, blue",320.00\n'],
  ['semicolons with decimal commas', 'date;item;amount\n2027-02-24;"Logo, blue";320.00\n'],
  ['tabs', 'date\titem\tamount\n2027-02-24\tLogo, blue\t320.00\n'],
  ['Windows line ends and empty lines', 'date,item,amount\r\n\r\n2027-02-24,"Logo, blue",320.00\r\n,,\r\n'],
  ['Excel’s separator line', 'sep=;\r\ndate;item;amount\r\n2027-02-24;"Logo, blue";320.00'],
  ['lines above the table', 'Payout report\nMade 1 March 2027\n\ndate;item;amount\n2027-02-24;Logo, blue;320.00\n'],
])('reads a file with %s', (_name, text) => {
  expect(readTable(utf8(text))).toMatchObject({ headers: ['date', 'item', 'amount'], rows: [{ cells: ['2027-02-24', 'Logo, blue', '320.00'] }] })
})

test('decimal commas don’t split a semicolon file', () => {
  expect(readTable(utf8('Datum;Text;Belopp;Avgift\n2027-02-24;Logo;320,00;64,00\n2027-02-25;Flyer;75,00;0,00\n')).rows.map(({ cells }) => cells)).toEqual([
    ['2027-02-24', 'Logo', '320,00', '64,00'], ['2027-02-25', 'Flyer', '75,00', '0,00'],
  ])
})

test('Swedish letters survive every common encoding', () => {
  const text = 'Datum;Köpare;Belopp\n2027-02-24;Räksmörgås Åre;1\n'
  const utf16 = new Uint8Array(new Uint16Array([0xfeff, ...[...text].map((c) => c.charCodeAt(0))]).buffer)
  const windows = Uint8Array.from(text, (c) => c.charCodeAt(0))
  for (const bytes of [utf8(text), utf8('\ufeff' + text), utf16, windows]) {
    expect(readTable(bytes)).toMatchObject({ headers: ['Datum', 'Köpare', 'Belopp'], rows: [{ cells: ['2027-02-24', 'Räksmörgås Åre', '1'] }] })
  }
})

test('columns without a name or with the same name can be told apart', () => {
  expect(readTable(utf8('date,amount,amount,\n2027-02-24,1,2,x')).headers).toEqual(['date', 'amount', 'amount (2)', 'Column 4'])
})

test('a file without column names keeps its first row', () => {
  const table = readTable(utf8('2027-02-24,Logo,320.00\n2027-02-25,Flyer,75.00'))
  expect(table.headers).toEqual(['Column 1', 'Column 2', 'Column 3'])
  expect(table.rows).toHaveLength(2)
})

test('rows keep the line number a spreadsheet shows, and a row that is too wide is marked', () => {
  const { rows } = readTable(utf8('date,item,amount\n2027-02-24,Logo,320,00\n2027-02-25,Flyer\n2027-02-26,Card,1,\n'))
  expect(rows).toEqual([
    { line: 2, cells: ['2027-02-24', 'Logo', '320', '00'], tooWide: true },
    { line: 3, cells: ['2027-02-25', 'Flyer', ''], tooWide: false },
    { line: 4, cells: ['2027-02-26', 'Card', '1'], tooWide: false },
  ])
})

test('files that aren’t a table are refused', () => {
  expect(problem(utf8('%PDF-1.7 something'))).toBe('not a CSV')
  expect(problem(Uint8Array.of(0x50, 0x4b, 3, 4, 0, 0, 0, 9))).toBe('spreadsheet')
  expect(problem(Uint8Array.of(0, 1, 2, 3, 0, 0, 0, 9))).toBe('not a CSV')
  expect(problem(utf8('just some words\nand more'))).toBe('not a CSV')
  expect(problem(utf8(''))).toBe('empty')
  expect(problem(utf8('date,item,amount\n'))).toBe('empty')
  // A quote that never closes would swallow the rows after it.
  expect(problem(utf8('date,item,amount\n2027-02-24,"Logo,320.00\n2027-02-25,Flyer,75.00\n'))).toBe('broken')
})
