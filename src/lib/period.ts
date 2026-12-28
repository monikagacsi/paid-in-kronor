import { monthName } from './format.ts'

// A period is "2027" for a year or "2027-03" for a month. A date belongs to it when it starts with the same text.

export const periodFrom = (hash: string): string | null => /^#(\d{4}(?:-(?:0[1-9]|1[0-2]))?)$/.exec(hash)?.[1] ?? null

export const isYear = (period: string): boolean => period.length === 4

export function shiftPeriod(period: string, by: number): string {
  if (isYear(period)) return String(Number(period) + by).padStart(4, '0')
  const [year, month] = period.split('-').map(Number) as [number, number]
  const months = year * 12 + month - 1 + by
  return `${String(Math.floor(months / 12)).padStart(4, '0')}-${String((months % 12) + 1).padStart(2, '0')}`
}

export function periodTitle(period: string): string {
  const [year, month] = period.split('-')
  return month ? `${monthName(Number(month))} ${year}` : year!
}

/** The months of a year that have begun, and any later one that already holds a payout. */
export function monthsToShow(year: string, today: string, dates: string[]): string[] {
  const all = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`)
  return all.filter((month) => month <= today.slice(0, 7) || dates.some((date) => date.startsWith(month)))
}
