import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { findRate, readRateFile, type RateFile } from '../../src/lib/rates.ts'

// Real rates and bank holidays from Riksbanken around Christmas 2026.
const file: RateFile = {
  source: 'Sveriges Riksbank',
  unit: 'SEK for 1 unit',
  closedDays: ['2026-12-24', '2026-12-25', '2026-12-31', '2027-01-01', '2027-01-06'],
  calendarThrough: '2027-12-28',
  dates: ['2026-12-17', '2026-12-18', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-28'],
  rates: {
    USD: ['10.58305', '10.54092', '10.50388', '10.529', '10.51086', '10.52121'],
    BGN: ['5.5', '5.6', null, null, null, null],
    GBP: ['13.4', null, '13.5', '13.6', '13.7', '13.8'],
  },
}

describe('finding the rate for a day', () => {
  test('uses that day’s own rate, as published', () => {
    expect(findRate(file, 'USD', '2026-12-22')).toEqual({ from: 'riksbanken', rate: '10.529', date: '2026-12-22' })
  })

  test('uses Friday’s rate on a Saturday and Sunday, with Friday’s date', () => {
    const friday = { from: 'riksbanken', rate: '10.54092', date: '2026-12-18' }
    expect(findRate(file, 'USD', '2026-12-19')).toEqual(friday)
    expect(findRate(file, 'USD', '2026-12-20')).toEqual(friday)
  })

  test('uses the last rate before a holiday', () => {
    const before = { from: 'riksbanken', rate: '10.51086', date: '2026-12-23' }
    for (const day of ['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']) expect(findRate(file, 'USD', day)).toEqual(before)
  })

  test('has no rate yet for a bank day that is newer than the file', () => {
    expect(findRate(file, 'USD', '2026-12-29')).toEqual({ from: 'none', reason: 'not published yet' })
  })

  test('doesn’t reach past a bank day without a rate, even from a holiday or weekend', () => {
    // 31 December is closed, but 29 and 30 December are bank days still missing here.
    expect(findRate(file, 'USD', '2026-12-31')).toEqual({ from: 'none', reason: 'not published yet' })
    expect(findRate(file, 'USD', '2027-01-02')).toEqual({ from: 'none', reason: 'not published yet' })
  })

  test('uses the newest rate on a holiday that follows it directly', () => {
    const upTo23: RateFile = { ...file, dates: file.dates.slice(0, 5), rates: { USD: file.rates.USD!.slice(0, 5) } }
    expect(findRate(upTo23, 'USD', '2026-12-25')).toMatchObject({ rate: '10.51086', date: '2026-12-23' })
    expect(findRate(upTo23, 'USD', '2026-12-28')).toEqual({ from: 'none', reason: 'not published yet' })
  })

  test('fills a hole for one currency from its own earlier rate', () => {
    expect(findRate(file, 'GBP', '2026-12-18')).toEqual({ from: 'riksbanken', rate: '13.4', date: '2026-12-17' })
  })

  test('never uses the last rate of a currency that has ended', () => {
    expect(findRate(file, 'BGN', '2026-12-22')).toEqual({ from: 'none', reason: 'not published yet' })
  })

  test('has none before the file begins, or for a currency Riksbanken leaves out', () => {
    expect(findRate(file, 'USD', '2026-12-16')).toEqual({ from: 'none', reason: 'too early' })
    expect(findRate(file, 'UAH', '2026-12-22')).toEqual({ from: 'none', reason: 'currency not covered' })
    expect(findRate(file, 'toString', '2026-12-22')).toEqual({ from: 'none', reason: 'currency not covered' })
  })

  test('never reaches back more than a week', () => {
    const holed: RateFile = { ...file, dates: ['2026-12-01', '2026-12-28'], rates: { USD: ['10.26497', '10.52121'] } }
    expect(findRate(holed, 'USD', '2026-12-08')).toMatchObject({ date: '2026-12-01' })
    expect(findRate(holed, 'USD', '2026-12-09')).toEqual({ from: 'none', reason: 'missing from the rate file' })
  })

  test('SEK needs no rate', () => {
    expect(findRate(file, 'SEK', '2030-01-01')).toEqual({ from: 'sek' })
  })

  test('refuses a date that doesn’t exist', () => {
    for (const date of ['2026-02-30', '22/12/2026', '']) expect(() => findRate(file, 'USD', date)).toThrow('date')
  })
})

describe('reading the rate file', () => {
  const text = (change: object) => JSON.stringify({ ...file, ...change })

  test('accepts a good file', () => expect(readRateFile(text({}))).toEqual(file))

  test('accepts the file published with the site', () => {
    const published = readRateFile(readFileSync('public/rates.json', 'utf8'))
    expect(findRate(published, 'USD', '2026-12-11')).toEqual({ from: 'riksbanken', rate: '10.42375', date: '2026-12-11' })
  })

  test.each([
    ['cut-off text', '{"source":'],
    ['a web page instead of the file', '<!doctype html>'],
    ['no rates', text({ dates: [], rates: {} })],
    ['days out of order', text({ dates: [...file.dates].reverse() })],
    ['the same day twice', text({ dates: ['2026-12-17', '2026-12-17', ...file.dates.slice(2)] })],
    ['a list that is too short', text({ rates: { USD: ['10.5'] } })],
    ['a rate stored as a number', text({ rates: { USD: [10.58305, '10.54092', '10.50388', '10.529', '10.51086', '10.52121'] } })],
    ['a rate of zero', text({ rates: { USD: ['0', '10.54092', '10.50388', '10.529', '10.51086', '10.52121'] } })],
    ['another unit', text({ unit: 'SEK for 100 units' })],
  ])('refuses %s', (_name, content) => expect(() => readRateFile(content)).toThrow('rate file'))
})
