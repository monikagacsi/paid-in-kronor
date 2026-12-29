import Papa from 'papaparse'
import { describe, expect, test } from 'vitest'
import { exportName, payoutsCsv } from '../../src/lib/export.ts'
import { totalSek, type Payout } from '../../src/lib/payout.ts'

const base: Payout = {
  id: 'a', number: 1, recorded: '2027-03-22', date: '2027-03-20', platform: 'Översättning & Co', currency: 'GBP', earned: 9000, fee: 900,
  rate: { from: 'riksbanken', rate: '13.12345', date: '2027-03-19' }, note: 'Räksmörgås; "extra"', original: 'Documents/Åäö',
}
const read = (text: string, delimiter: string) => Papa.parse<Record<string, string>>(text.slice(1), { header: true, delimiter }).data
const comma = (payouts: Payout[], buyers: Parameters<typeof payoutsCsv>[1]['buyers'] = null) => read(payoutsCsv(payouts, { style: 'comma', buyers }), ';')
const point = (payouts: Payout[]) => read(payoutsCsv(payouts, { style: 'point', buyers: null }), ',')

describe('the CSV', () => {
  test('starts with the mark Excel needs to read Swedish letters, and has no blank line at the end', () => {
    const text = payoutsCsv([base], { style: 'comma', buyers: null })
    expect([...new TextEncoder().encode(text).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
    expect(text.split('\r\n')).toHaveLength(2)
  })

  test('holds what a bookkeeping voucher needs', () => {
    expect(comma([base])).toEqual([{
      'No.': '1', 'Date paid': '2027-03-20', 'Date recorded': '2027-03-22', 'Paid by': 'Översättning & Co', 'What it was for': 'Räksmörgås; "extra"', Currency: 'GBP', Earned: '90,00', Fee: '9,00', 'After fee': '81,00',
      'SEK for 1 unit': '13,12345', 'Rate date': '2027-03-19', 'Rate from': 'Sveriges Riksbank', 'Fee in SEK': '118,11', 'SEK after fee': '1063,00', 'Original saved in': 'Documents/Åäö',
    }])
  })

  test('commas and points swap roles for English programs', () => {
    expect(point([base])[0]).toMatchObject({ Earned: '90.00', 'SEK for 1 unit': '13.12345', 'What it was for': 'Räksmörgås; "extra"' })
  })

  test('is sorted by date, and its SEK add up to the total on the screen', () => {
    const payouts: Payout[] = [
      { ...base, number: 3, date: '2027-03-22' }, base, { ...base, number: 2, bankOre: 447_820 }, { ...base, number: 4, date: '2027-03-01', earned: 100, fee: 5000 },
      { ...base, number: 5, date: '2027-03-23', rate: { from: 'none', reason: 'not published yet' } },
    ]
    const rows = point(payouts)
    expect(rows.map((row) => row['No.'])).toEqual(['4', '1', '2', '3', '5'])
    expect(Math.round(rows.reduce((sum, row) => sum + Number(row['SEK after fee']) * 100, 0))).toBe(totalSek(payouts).ore)
    expect(rows[2]).toMatchObject({ 'Rate from': 'Bank amount', 'SEK for 1 unit': '', 'SEK after fee': '4478.20' })
    expect(rows[4]).toMatchObject({ 'Rate from': 'No rate yet', 'SEK for 1 unit': '', 'SEK after fee': '', 'Fee in SEK': '' })
  })

  test('typed rates, SEK and currencies without decimals', () => {
    expect(comma([{ ...base, currency: 'JPY', earned: 9000, fee: 0, rate: { from: 'user', rate: '0.0671' } }])[0]).toMatchObject({ Earned: '9000', 'SEK for 1 unit': '0,0671', 'Rate from': 'Entered by hand', 'Rate date': '' })
    expect(comma([{ ...base, currency: 'SEK', rate: { from: 'sek' } }])[0]).toMatchObject({ 'Rate from': 'Paid in SEK', 'SEK for 1 unit': '', 'SEK after fee': '81,00' })
  })

  test('text that a spreadsheet could run is made safe, and real negative numbers stay numbers', () => {
    for (const bad of ['=1+1', '+46 70', '-2', '@SUM(A1)', '\t=1', ' =1', '\n@x', '＝1', '=HYPERLINK("http://x";"y")']) {
      const [row] = comma([{ ...base, note: bad, platform: bad, original: bad }])
      for (const column of ['What it was for', 'Paid by', 'Original saved in']) expect(row![column], bad).toMatch(/^'/)
    }
    const text = payoutsCsv([{ ...base, earned: 100, fee: 5000 }], { style: 'comma', buyers: null })
    expect(comma([{ ...base, earned: 100, fee: 5000 }])[0]).toMatchObject({ 'After fee': '-49,00' })
    expect(text).toContain(';-49,00;')
    expect(text).not.toContain("'-")
    // The minus sign must be the one spreadsheets know.
    expect(text).not.toContain('−')
  })

  test('a line break in a note can’t start a new row', () => {
    const text = payoutsCsv([{ ...base, note: 'one\r\n=two' }], { style: 'comma', buyers: null })
    expect(text.split(/\r\n|\n|\r/)).toHaveLength(2)
  })

  test('the buyer is added for those who report moms', () => {
    const rows = comma([base, { ...base, number: 2, buyer: 'sweden' }, { ...base, number: 3, platform: 'New' }], { [base.platform]: 'eu' })
    expect(rows.map((row) => row['Buyer for moms'])).toEqual(['Company in another EU country', 'Buyer in Sweden', ''])
  })
})

test('files are named after what they hold', () => {
  expect(exportName('2027-03', '')).toBe('paid-in-kronor-2027-03')
  expect(exportName('2027', 'Översättning & Co / ../x')).toBe('paid-in-kronor-2027-översättning-co-x')
  expect(exportName('2027', '//')).toBe('paid-in-kronor-2027')
})
