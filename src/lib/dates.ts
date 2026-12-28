// Dates are plain text such as 2026-12-28, so no time zone can move a payout to another day.

const asUtc = (date: string) => new Date(`${date}T00:00:00Z`)

export function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const day = asUtc(value)
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(value)
}

export function addDays(date: string, days: number): string {
  const day = asUtc(date)
  day.setUTCDate(day.getUTCDate() + days)
  return day.toISOString().slice(0, 10)
}

export const isWeekend = (date: string): boolean => [0, 6].includes(asUtc(date).getUTCDay())

/** Today where the user is. */
export const localToday = (): string => new Intl.DateTimeFormat('sv-SE').format(new Date())
