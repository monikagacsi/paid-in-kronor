import { expect, test } from 'vitest'
import { monthsToShow, periodFrom, periodTitle, shiftPeriod } from '../../src/lib/period.ts'

test('reads a month or a year from the address, and nothing else', () => {
  expect(periodFrom('#2027-03')).toBe('2027-03')
  expect(periodFrom('#2027')).toBe('2027')
  for (const text of ['', '#2027-13', '#2027-3', '#tax', '#2027-03-01']) expect(periodFrom(text)).toBeNull()
})

test('moves across New Year', () => {
  expect(shiftPeriod('2027-01', -1)).toBe('2026-12')
  expect(shiftPeriod('2026-12', 1)).toBe('2027-01')
  expect(shiftPeriod('2027', -1)).toBe('2026')
})

test('names the period', () => {
  expect(periodTitle('2027-03')).toBe('March 2027')
  expect(periodTitle('2027')).toBe('2027')
})

test('a year lists every month so far, and later ones only if they hold payouts', () => {
  expect(monthsToShow('2026', '2027-03-22', [])).toHaveLength(12)
  expect(monthsToShow('2027', '2027-03-22', [])).toEqual(['2027-01', '2027-02', '2027-03'])
  expect(monthsToShow('2027', '2027-03-22', ['2027-05-01'])).toEqual(['2027-01', '2027-02', '2027-03', '2027-05'])
})
