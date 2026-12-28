import { expect, test } from 'vitest'
import { countPayouts, formatAmount, formatDate, formatWhole, plainAmount } from '../../src/lib/format.ts'

test.each([
  [256000, 'SEK', '2,560.00'], [7, 'USD', '0.07'], [0, 'USD', '0.00'], [123456789, 'USD', '1,234,567.89'],
  [-5000, 'SEK', '−50.00'], [15000, 'JPY', '15,000'], [1250, 'KWD', '1.250'],
])('%i in %s is written %s', (minor, currency, text) => expect(formatAmount(minor, currency)).toBe(text))

test('an amount to edit has no thousands separator', () => expect(plainAmount(123450, 'USD')).toBe('1234.50'))

test('whole kronor are rounded', () => {
  expect(formatWhole(1019320)).toBe('10,193')
  expect(formatWhole(1019350)).toBe('10,194')
  expect(formatWhole(-1019350)).toBe('−10,194')
  expect(formatWhole(-20)).toBe('0')
})

test('dates are written out', () => {
  expect(formatDate('2027-03-22', 'full')).toBe('Monday 22 March 2027')
  expect(formatDate('2027-03-22', 'long')).toBe('22 March 2027')
  expect(formatDate('2027-03-02', 'short')).toBe('2 Mar')
  expect(formatDate('2027-03-19', 'day')).toBe('Fri 19 Mar')
})

test('one payout is written differently from several', () => {
  expect([0, 1, 2].map(countPayouts)).toEqual(['0 payouts', '1 payout', '2 payouts'])
})
