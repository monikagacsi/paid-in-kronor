import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, test } from 'vitest'
import { findRate, readRateFile } from '../../src/lib/rates.ts'
import { getText, updateRates } from '../../tools/update-rates.ts'

// Riksbanken's own answers, saved on 28 December 2026.
const observations = readFileSync('tests/fixtures/riksbank/group130_2026-12-21_2026-12-28.json', 'utf8')
const calendar = readFileSync('tests/fixtures/riksbank/calendar_2026-12-18_2027-01-08.json', 'utf8')

let path: string
beforeEach(() => {
  path = join(mkdtempSync(join(tmpdir(), 'rates-')), 'rates.json')
})

const run = (answers: { observations?: string; calendar?: string } = {}, today = '2026-12-28') => {
  const asked: string[] = []
  const get = async (url: string) => {
    asked.push(url)
    return url.includes('CalendarDays') ? (answers.calendar ?? calendar) : (answers.observations ?? observations)
  }
  return updateRates({ path, today, firstDay: '2026-12-21', get }).then((result) => ({ ...result, asked }))
}
const saved = () => readRateFile(readFileSync(path, 'utf8'))
const edited = (change: (rows: { seriesId: string; date: string; value: number }[]) => unknown) => JSON.stringify(change(JSON.parse(observations)))

describe('a normal day', () => {
  test('makes a file the page can read, with the rates as published', async () => {
    const result = await run()
    expect(result).toMatchObject({ added: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-28'], missing: [] })
    expect(findRate(saved(), 'USD', '2026-12-28')).toEqual({ from: 'riksbanken', rate: '10.52121', date: '2026-12-28' })
    expect(findRate(saved(), 'EUR', '2026-12-26')).toMatchObject({ date: '2026-12-23' })
    expect(saved().closedDays).toEqual(['2026-12-24', '2026-12-25', '2026-12-31', '2027-01-01', '2027-01-06'])
    expect(Object.keys(saved().rates)).not.toContain('ETT')
  })

  test('keeps every digit exactly as Riksbanken wrote it', async () => {
    await run({ observations: observations.replace('"value":10.52121', '"value":10.52120') })
    expect(findRate(saved(), 'USD', '2026-12-28')).toMatchObject({ rate: '10.52120' })
  })

  test('asks for whole periods, never for one currency', async () => {
    const { asked } = await run()
    expect(asked).toHaveLength(2)
    expect(asked[0]).toBe('https://api.riksbank.se/swea/v1/Observations/ByGroup/130/2026-12-21/2026-12-28')
  })

  test('adds new days to the old ones, and looks back two weeks for any it missed', async () => {
    await run({ observations: edited((rows) => rows.filter((row) => row.date < '2026-12-23')) }, '2026-12-22')
    const { asked, added } = await run()
    expect(added).toEqual(['2026-12-23', '2026-12-28'])
    expect(asked[0]).toContain('/2026-12-21/2026-12-28')
    expect(saved().dates).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-28'])
  })

  test('changes nothing when there is nothing new', async () => {
    await run()
    const before = readFileSync(path, 'utf8')
    expect((await run()).added).toEqual([])
    expect(readFileSync(path, 'utf8')).toBe(before)
  })

  test('takes a rate Riksbanken has corrected, and reports it', async () => {
    await run()
    const result = await run({ observations: observations.replace('"value":10.52121', '"value":10.52199') })
    expect(result.corrected).toEqual(['USD 2026-12-28: 10.52121 → 10.52199'])
    expect(findRate(saved(), 'USD', '2026-12-28')).toMatchObject({ rate: '10.52199' })
  })

  test('reports an earlier bank day that has no rates', async () => {
    const result = await run({ observations: edited((rows) => rows.filter((row) => row.date !== '2026-12-22')) })
    expect(result.missing).toEqual(['2026-12-22'])
  })

  test('doesn’t call today missing before it is published', async () => {
    const result = await run({ observations: edited((rows) => rows.filter((row) => row.date !== '2026-12-28')) })
    expect(result.missing).toEqual([])
  })
})

describe('when something is wrong, the old file stays', () => {
  test.each([
    ['an empty answer', { observations: '' }, 'JSON'],
    ['an error page', { observations: '<html>Service unavailable</html>' }, 'JSON'],
    ['an error message', { observations: '{ "statusCode": 429, "message": "Rate limit is exceeded." }' }, 'sent no rates'],
    ['a cut-off answer', { observations: observations.slice(0, 900) }, 'JSON'],
    ['no rates at all', { observations: '[]' }, 'sent no rates'],
    ['a rate of zero', { observations: observations.replace('"value":10.52121', '"value":0') }, 'Unusable rate for USD'],
    ['a rate that isn’t a number', { observations: observations.replace('"value":10.52121', '"value":null') }, 'Unusable rate for USD'],
    ['a rate written with an exponent', { observations: observations.replace('"value":10.52121', '"value":1e1') }, 'Unusable rate for USD'],
    ['a rate a hundred times too large', { observations: observations.replace('"value":10.52121', '"value":1052.121') }, 'USD jumps'],
    ['a day without dollars', { observations: edited((rows) => rows.filter((row) => !(row.seriesId === 'SEKUSDPMI' && row.date === '2026-12-28'))) }, 'No rate for USD'],
    ['a date in the future', { observations: observations.replaceAll('2026-12-28', '2026-12-30') }, 'from the future'],
    ['no calendar', { calendar: '[]' }, 'ends too soon'],
    ['a calendar that ends too soon', { calendar: JSON.stringify(JSON.parse(calendar).slice(0, 5)) }, 'ends too soon'],
  ])('%s', async (_name, answers, reason) => {
    await run()
    const before = readFileSync(path, 'utf8')
    await expect(run(answers)).rejects.toThrow(reason)
    expect(readFileSync(path, 'utf8')).toBe(before)
    expect(readdirSync(join(path, '..'))).toEqual(['rates.json'])
  })

  test('a damaged old file stops the job instead of being replaced', async () => {
    writeFileSync(path, '{"source":')
    await expect(run()).rejects.toThrow('rate file')
    expect(readFileSync(path, 'utf8')).toBe('{"source":')
  })
})

describe('asking Riksbanken', () => {
  const answers = (...statuses: number[]) => {
    const waits: number[] = []
    const fetchPage = (async () => {
      const status = statuses.shift()!
      return new Response(status === 204 ? null : `answer ${status}`, { status })
    }) as typeof fetch
    return { waits, get: () => getText('https://api.riksbank.se/x', fetchPage, async (ms) => void waits.push(ms)) }
  }

  test('waits and tries again when it is busy', async () => {
    const { get, waits } = answers(429, 503, 200)
    expect(await get()).toBe('answer 200')
    expect(waits).toEqual([60_000, 60_000])
  })

  test('gives up after four tries', async () => {
    await expect(answers(429, 429, 429, 429, 200).get()).rejects.toThrow('429')
  })

  test('doesn’t repeat a request that is simply wrong', async () => {
    const { get, waits } = answers(404, 200)
    await expect(get()).rejects.toThrow('404')
    expect(waits).toEqual([])
  })
})
