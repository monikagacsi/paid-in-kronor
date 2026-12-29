import { expect, test } from 'vitest'
import { BackupProblem, missingFrom, openBackup, saveBackup } from '../../src/lib/backup.ts'
import type { Payout } from '../../src/lib/payout.ts'

const pass = 'four random words here'
const payouts: Payout[] = [
  { id: 'a', number: 1, recorded: '2027-03-22', date: '2027-03-20', platform: 'Översättning & Co', currency: 'GBP', earned: 9000, fee: 900, rate: { from: 'riksbanken', rate: '13.00', date: '2027-03-19' }, note: '“Logo”', original: '' },
  { id: 'b', number: 3, recorded: '2027-03-22', date: '2027-03-16', platform: 'Agency', currency: 'EUR', earned: 41000, fee: 0, rate: { from: 'user', rate: '11.0100' }, bankOre: 447820, note: '', original: '' },
  { id: 'c', number: 4, recorded: '2027-03-22', date: '2027-03-16', platform: 'Local', currency: 'SEK', earned: 1, fee: 0, rate: { from: 'sek' }, note: '', original: '' },
  { id: 'd', number: 5, recorded: '2027-03-22', date: '2027-03-22', platform: 'Late', currency: 'USD', earned: 1, fee: 0, rate: { from: 'none', reason: 'not published yet' }, note: '', original: '' },
]
const backup = { savedOn: '2027-03-22', nextNumber: 7, payouts }

const problem = async (text: string, passphrase = pass) => {
  const error = await openBackup(text, passphrase).then(() => null, (e) => e)
  expect(error).toBeInstanceOf(BackupProblem)
  return error.kind
}

test('every field of every payout comes back', async () => {
  expect(await openBackup(await saveBackup(backup, pass), pass)).toEqual(backup)
})

test('the file shows nothing about the payouts', async () => {
  const text = await saveBackup(backup, pass)
  for (const secret of ['Agency', 'GBP', '447820', '11.0100', pass]) expect(text).not.toContain(secret)
  expect(await saveBackup(backup, pass)).not.toBe(text)
})

test('a wrong passphrase and any change to the file are refused', async () => {
  const text = await saveBackup(backup, pass)
  expect(await problem(text, 'wrong')).toBe('did not open')
  const file = JSON.parse(text)
  const flip = (value: string) => (value[5] === 'A' ? 'B' : 'A')
  for (const part of ['salt', 'nonce', 'data']) {
    const value: string = file[part]
    expect(await problem(JSON.stringify({ ...file, [part]: value.slice(0, 5) + flip(value) + value.slice(6) })), part).toBe('did not open')
  }
  expect(await problem(JSON.stringify({ ...file, data: file.data.slice(0, -8) }))).toBe('did not open')
})

test('a file that isn’t a whole backup is refused before any passphrase is tried', async () => {
  const text = await saveBackup(backup, pass)
  for (const other of ['', 'date;amount', '{}', 'null', '[]', text.slice(0, 200)]) expect(await problem(other), other).toBe('not a backup')
  const file = JSON.parse(text)
  expect(await problem(JSON.stringify({ ...file, data: '%%%' }))).toBe('not a backup')
  expect(await problem(JSON.stringify({ ...file, salt: 5 }))).toBe('not a backup')
  expect(await problem(JSON.stringify({ ...file, version: 2 }))).toBe('newer version')
})

test('contents that make no sense are refused as a whole', async () => {
  const [first, ...rest] = payouts as [Payout, ...Payout[]]
  const wrong: object[] = [
    { earned: 1.5 }, { earned: '9000' }, { fee: null }, { date: '2027-02-30' }, { currency: 'pounds' }, { platform: '' }, { number: 0 }, { number: 3 }, { id: 'b' },
    { rate: { from: 'riksbanken', rate: '0', date: '2027-03-19' } }, { rate: { from: 'riksbanken', rate: '13', date: 'x' } }, { rate: { from: 'elsewhere' } }, { rate: null },
    { rate: { from: 'sek' } }, { bankOre: -0.5 }, { note: 1 }, { original: undefined }, { recorded: '' },
  ]
  for (const change of wrong) {
    const text = await saveBackup({ ...backup, payouts: [{ ...first, ...change } as Payout, ...rest] }, pass)
    expect(await problem(text), JSON.stringify(change)).toBe('damaged')
  }
  expect(await problem(await saveBackup({ ...backup, nextNumber: 5 }, pass))).toBe('damaged')
})

test('what was imported, and what is remembered about a platform, comes back too', async () => {
  const setup = { columns: { date: 'Paid', note: null, earned: 'Gross', fee: null, currency: null }, dateOrder: 'dmy' as const, currencies: { '': 'USD' } }
  const more = { ...backup, payouts: [{ ...payouts[0]!, imported: { id: 'x', file: 'february.csv' } }], platforms: { Agency: setup } }
  expect(await openBackup(await saveBackup(more, pass), pass)).toEqual(more)
  expect(await problem(await saveBackup({ ...more, platforms: { Agency: { ...setup, dateOrder: 'ymd' as 'dmy' } } }, pass))).toBe('damaged')
  expect(await problem(await saveBackup({ ...more, platforms: { Agency: { ...setup, columns: { date: 5 } as never } } }, pass))).toBe('damaged')
  expect(await problem(await saveBackup({ ...backup, payouts: [{ ...payouts[0]!, imported: { id: 1 } as never }] }, pass))).toBe('damaged')
})

test('tax details and a payout’s own buyer come back, and odd ones are refused', async () => {
  const year = { work: 'fa' as const, pension: 'no' as const, salary: 380_000, paid: 12_000, moms: true, rate: '32.40', costs: [{ id: 'c', what: 'Laptop', ore: 349_950 }] }
  const tax = { born: 1985, years: { '2027': year }, buyers: { Agency: 'eu' as const } }
  const more = { ...backup, payouts: [{ ...payouts[0]!, buyer: 'sweden' as const }], tax }
  expect(await openBackup(await saveBackup(more, pass), pass)).toEqual(more)
  const wrong: object[] = [
    { tax: { ...tax, born: '1985' } }, { tax: { ...tax, buyers: { Agency: 'mars' } } }, { tax: { ...tax, years: { '2027': { ...year, paid: -1 } } } }, { tax: { ...tax, years: { x: year } } },
    { tax: { ...tax, years: { '2027': { ...year, rate: 'a lot' } } } }, { tax: { ...tax, years: { '2027': { ...year, costs: [{ id: 'c', what: 'x', ore: 0.5 }] } } } }, { tax: null },
    { payouts: [{ ...payouts[0]!, buyer: 'mars' }] },
  ]
  for (const change of wrong) expect(await problem(await saveBackup({ ...more, ...change } as typeof more, pass)), JSON.stringify(change)).toBe('damaged')
  expect(missingFrom([payouts[0]!], [{ ...payouts[0]!, buyer: 'eu' }])).toHaveLength(1)
})

test('tells which payouts a restore would lose', () => {
  const [a, b, c] = payouts as [Payout, Payout, Payout, Payout]
  expect(missingFrom(backup.payouts, [structuredClone(a), { ...b, note: 'changed' }, { ...c, id: 'new' }]).map(({ id }) => id)).toEqual(['b', 'new'])
  // The order in which the parts were saved means nothing.
  expect(missingFrom([a], [Object.fromEntries(Object.entries(a).reverse()) as Payout])).toEqual([])
})
