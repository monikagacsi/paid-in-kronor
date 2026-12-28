import { describe, expect, test } from 'vitest'
import { emptyFields, fieldsOf, readForm, type Fields } from '../../src/lib/form.ts'
import type { Payout } from '../../src/lib/payout.ts'
import type { RateFile } from '../../src/lib/rates.ts'

const rates: RateFile = {
  source: 'Sveriges Riksbank', unit: 'SEK for 1 unit', closedDays: [], calendarThrough: '2027-12-28',
  dates: ['2027-03-19', '2027-03-22'], rates: { USD: ['9.90', '10.00'], EUR: ['11.10', '11.20'], JPY: ['0.06', '0.07'] },
}
const good: Fields = { ...emptyFields('2027-03-22'), platform: 'Design marketplace', earned: '320.00', fee: '64,00', currency: 'USD' }
const read = (change: Partial<Fields> = {}, previous?: Payout) =>
  readForm({ ...good, ...change }, { rates, today: '2027-03-23', platforms: ['Design marketplace'], previous })
const saved: Payout = {
  id: 'a', number: 1, recorded: '2027-03-22', date: '2027-03-22', platform: 'Design marketplace', currency: 'USD', earned: 32000, fee: 6400,
  note: 'Logo', original: '', rate: { from: 'riksbanken', rate: '9.99', date: '2027-03-22' },
}

describe('a filled-in form', () => {
  test('becomes a payout', () => {
    expect(read({ note: ' Logo ' })).toMatchObject({
      errors: {},
      entry: { date: '2027-03-22', platform: 'Design marketplace', currency: 'USD', earned: 32000, fee: 6400, note: 'Logo', rate: { rate: '10.00' } },
    })
  })
  test('an empty fee means no fee', () => expect(read({ fee: '' }).entry!.fee).toBe(0))
  test('uses the spelling of a platform already in the log', () => {
    expect(read({ platform: ' design Marketplace ' }).entry!.platform).toBe('Design marketplace')
  })
  test('takes another currency by its code', () => {
    expect(read({ currency: 'other', otherCurrency: 'uah' }).entry).toMatchObject({ currency: 'UAH', rate: { from: 'none', reason: 'currency not covered' } })
  })
  test('keeps a typed rate and a bank amount', () => {
    expect(read({ ownRate: '10,5', bank: '2 550,10' }).entry).toMatchObject({ rate: { from: 'user', rate: '10.5' }, bankOre: 255010 })
  })
  test('ignores a typed rate for SEK', () => expect(read({ currency: 'SEK', ownRate: '10' }).entry!.rate).toEqual({ from: 'sek' }))
  test('can be saved when the rate file didn’t load', () => {
    const result = readForm(good, { rates: null, today: '2027-03-23', platforms: [] })
    expect(result.entry!.rate).toEqual({ from: 'none', reason: 'rates not loaded' })
  })
})

describe('mistakes are explained', () => {
  test.each<[string, Partial<Fields>, keyof Fields, string]>([
    ['no platform', { platform: ' ' }, 'platform', 'Enter who paid you'],
    ['no date', { date: '' }, 'date', 'Enter the date you were paid'],
    ['a future date', { date: '2027-03-24' }, 'date', 'This date is in the future'],
    ['a mistyped year', { date: '0027-03-22' }, 'date', 'Check the year'],
    ['no amount', { earned: '' }, 'earned', 'Enter what you earned'],
    ['words', { earned: 'abc' }, 'earned', 'Enter the amount as a number. For example 320.00 or 320,00.'],
    ['two meanings', { earned: '1,234' }, 'earned', '“1,234” can mean two amounts. Write 1234 or 1234.00.'],
    ['too many decimals', { earned: '1.5', currency: 'JPY' }, 'earned', 'JPY has no decimals.'],
    ['too many cents', { fee: '0.123' }, 'fee', 'USD has 2 decimals.'],
    ['nothing at all', { earned: '0', fee: '0' }, 'earned', 'Enter an amount above zero'],
    ['a strange currency', { currency: 'other', otherCurrency: 'dollars' }, 'otherCurrency', 'Enter the three-letter code, such as AED.'],
    ['a strange rate', { ownRate: '0' }, 'ownRate', 'Enter the SEK for 1 USD. For example 10.52.'],
    ['a strange bank amount', { bank: 'x' }, 'bank', 'Enter the amount as a number. For example 320.00 or 320,00.'],
    ['an empty bank amount', { bank: '' }, 'bank', 'Enter the SEK you received'],
  ])('%s', (_name, change, field, message) => {
    const result = read(change)
    expect(result.errors).toEqual({ [field]: message })
    expect(result.entry).toBeNull()
  })

  test('the sum shows as soon as the amounts and date can be read', () => {
    expect(read({ platform: '' }).sum).toMatchObject({ earned: 32000, fee: 6400 })
    expect(read({ earned: 'x' }).sum).toBeNull()
  })
})

describe('changing a payout', () => {
  test('starts from what was saved', () => {
    expect(fieldsOf(saved)).toMatchObject({ earned: '320.00', fee: '64.00', currency: 'USD', ownRate: null, bank: null })
    expect(fieldsOf({ ...saved, bankOre: 255010, rate: { from: 'user', rate: '9.5' } })).toMatchObject({ ownRate: '9.5', bank: '2550.10' })
  })
  test('keeps the saved rate when only the amount changes', () => expect(read({ earned: '100' }, saved).entry!.rate).toEqual(saved.rate))
  test('looks up a new rate when the day or currency changes', () => {
    expect(read({ date: '2027-03-19' }, saved).entry!.rate).toMatchObject({ rate: '9.90' })
    expect(read({ currency: 'EUR' }, saved).entry!.rate).toMatchObject({ rate: '11.20' })
  })
})
