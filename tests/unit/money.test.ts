import { describe, expect, test } from 'vitest'
import { convertToOre, decimalsOf, parseAmount, parseRate } from '../../src/lib/money.ts'

const minor = (text: string, currency = 'USD') => {
  const result = parseAmount(text, currency)
  return result.ok ? result.minor : result.problem
}

describe('reading an amount', () => {
  test.each([
    ['320.00', 32000],
    ['320,00', 32000],
    ['320', 32000],
    ['320.5', 32050],
    ['0.07', 7],
    ['0', 0],
    [' 320.00 ', 32000],
    ['1 234,50', 123450],
    ['1\u00a0234,50', 123450],
    ['1\u202f234,50', 123450],
    ['1,234.50', 123450],
    ['1.234,50', 123450],
    ['1’234.50', 123450],
    ['1,234,567', 123456700],
    ['1 234', 123400],
    // 0.1 + 0.2 style errors would show up here.
    ['1.15', 115],
    ['4.35', 435],
  ])('%j is %i cents', (text, cents) => expect(minor(text)).toBe(cents))

  test('nothing typed is not zero', () => expect(minor('  ')).toBe('empty'))

  test.each(['1,234', '1.234', '12,500'])('refuses %j, which can mean two amounts', (text) => expect(minor(text)).toBe('unclear'))

  test.each(['12,34,567', '1,23.50', '1.234.50', '12 34', '1,2,3', '1 234 5', '1,234 567.00'])('refuses the odd grouping in %j', (text) =>
    expect(minor(text)).toBe('unclear'),
  )

  test.each(['abc', '$320', '320 USD', '-320', '+320', '3e2', '.50', '320.', '٣٢٠', '0x10', 'NaN', '=1+1'])('refuses %j', (text) =>
    expect(minor(text)).toBe('not a number'),
  )

  test('refuses more decimals than the currency has', () => {
    expect(minor('320.1234')).toBe('too many decimals')
    expect(minor('0.123')).toBe('too many decimals')
  })

  test('refuses an amount too large to count exactly', () => {
    expect(minor('10000000000.00')).toBe(1_000_000_000_000)
    expect(minor('10000000000.01')).toBe('too large')
    expect(minor('9'.repeat(400))).toBe('too large')
  })
})

describe('currencies without two decimals', () => {
  test('knows the number of decimals', () => {
    expect(['USD', 'SEK', 'HUF', 'JPY', 'KRW', 'ISK', 'KWD'].map(decimalsOf)).toEqual([2, 2, 2, 0, 0, 0, 3])
  })

  test('reads whole yen', () => {
    expect(minor('15000', 'JPY')).toBe(15000)
    expect(minor('15,000', 'JPY')).toBe(15000)
    expect(minor('15000.00', 'JPY')).toBe(15000)
    expect(minor('15000.50', 'JPY')).toBe('too many decimals')
  })

  test('reads three decimals', () => {
    expect(minor('0.125', 'KWD')).toBe(125)
    expect(minor('1.234', 'KWD')).toBe('unclear')
    expect(minor('1234.500', 'KWD')).toBe(1234500)
  })
})

describe('reading a rate the user types', () => {
  test.each([
    ['10.52121', '10.52121'],
    ['10,5', '10.5'],
    ['0,00057', '0.00057'],
    ['10', '10'],
    [' 1.234 ', '1.234'],
  ])('%j becomes %j', (text, rate) => expect(parseRate(text)).toBe(rate))

  test.each(['', '0', '0,000', '-1', '1,234.5', 'abc', '1e3', '10.', '1234567', '1.12345678901'])('refuses %j', (text) =>
    expect(parseRate(text)).toBeNull(),
  )
})

describe('converting to SEK', () => {
  test('gives whole öre', () => {
    // 256.00 × 10.00 = 2,560.00
    expect(convertToOre(25600, 'USD', '10.00')).toBe(256000)
    // 256.00 × 10.52121 = 2,693.42976
    expect(convertToOre(25600, 'USD', '10.52121')).toBe(269343)
  })

  test('rounds half an öre up, exactly', () => {
    // 1.00 × 1.005 = 1.005. Ordinary decimals give 1.00 here.
    expect(convertToOre(100, 'USD', '1.005')).toBe(101)
    expect(convertToOre(100, 'USD', '1.00499')).toBe(100)
  })

  test('rounds a loss the same way as a gain', () => {
    expect(convertToOre(-100, 'USD', '1.005')).toBe(-101)
    expect(convertToOre(-1, 'USD', '0.1')).toBe(0)
    expect(Object.is(convertToOre(-1, 'USD', '0.1'), 0)).toBe(true)
  })

  test('handles currencies with no decimals and with three', () => {
    // 15,000 yen × 0.06472 = 970.80
    expect(convertToOre(15000, 'JPY', '0.06472')).toBe(97080)
    // 1.250 dinar × 34.1 = 42.625, rounded to 42.63
    expect(convertToOre(1250, 'KWD', '34.1')).toBe(4263)
  })

  test('refuses a rate that isn’t plain digits', () => {
    for (const rate of ['', '1e3', '10,5', '-1', '0']) expect(() => convertToOre(100, 'USD', rate)).toThrow('rate')
  })
})
