import Papa from 'papaparse'
import { readDate } from './file-values.ts'

export type FileProblemKind = 'not a CSV' | 'spreadsheet' | 'empty' | 'broken' | 'too large'
export class FileProblem extends Error {
  kind: FileProblemKind
  constructor(kind: FileProblemKind) {
    super(`File: ${kind}`)
    this.kind = kind
  }
}

/** `line` is the row number a spreadsheet shows. A row with more cells than there are columns can't be trusted. */
export type TableRow = { line: number; cells: string[]; tooWide: boolean }
export type Table = { headers: string[]; rows: TableRow[] }

export const LARGEST_FILE = 20_000_000

/** The file as text, whichever program wrote it. Older Windows programs don't use UTF-8. */
function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) throw new FileProblem('spreadsheet')
  if (bytes.subarray(0, 1000).includes(0)) throw new FileProblem('not a CSV')
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

const used = (cells: string[]) => cells.filter((cell) => cell.trim()).length

/** The width that most lines have, and how many have it. */
function commonWidth(lines: string[][]): [width: number, lines: number] {
  const widths = new Map<number, number>()
  for (const cells of lines) if (cells.length > 1 && used(cells)) widths.set(cells.length, (widths.get(cells.length) ?? 0) + 1)
  return [...widths].sort((a, b) => b[1] - a[1])[0] ?? [0, 0]
}

/** The separator that splits the most lines evenly. Commas come last, because they also appear inside amounts. */
function guessSeparator(text: string): string {
  const counts = ['\t', ';', '|', ','].map((delimiter) => [delimiter, commonWidth(Papa.parse<string[]>(text, { delimiter, preview: 100 }).data)[1]] as const)
  return counts.reduce((best, next) => (next[1] > best[1] ? next : best))[0]
}

export function readTable(bytes: Uint8Array): Table {
  if (bytes.length > LARGEST_FILE) throw new FileProblem('too large')
  let text = decode(bytes)
  if (text.startsWith('%PDF')) throw new FileProblem('not a CSV')
  if (!text.trim()) throw new FileProblem('empty')

  // Excel can write the separator on a line of its own.
  const separator = /^sep=(.)\r?\n/i.exec(text)
  if (separator) text = text.slice(separator[0].length)
  const { data, errors } = Papa.parse<string[]>(text, { delimiter: separator?.[1] ?? guessSeparator(text) })
  if (errors.some(({ type }) => type === 'Quotes')) throw new FileProblem('broken')

  const lines = data.map((cells, i) => ({ line: i + (separator ? 2 : 1), cells: cells.map((cell) => cell.trim()) })).filter(({ cells }) => used(cells))
  // Reports can have a title above the table, so the table starts at the first line with more than one cell.
  const [width] = commonWidth(lines.map(({ cells }) => cells))
  if (!width) throw new FileProblem('not a CSV')
  const start = lines.findIndex(({ cells }) => used(cells) > 1)
  const first = lines[start]!.cells

  const named = !first.some((cell) => readDate(cell))
  const size = named ? first.length : width
  const seen = new Map<string, number>()
  const headers = Array.from({ length: size }, (_, i) => {
    const name = (named && first[i]) || `Column ${i + 1}`
    const times = (seen.get(name) ?? 0) + 1
    seen.set(name, times)
    return times > 1 ? `${name} (${times})` : name
  })
  const rows = lines.slice(named ? start + 1 : start).map(({ line, cells }) => {
    const tooWide = used(cells.slice(size)) > 0
    return { line, cells: tooWide ? cells : Array.from({ length: size }, (_, i) => cells[i] ?? ''), tooWide }
  })
  if (!rows.length) throw new FileProblem('empty')
  return { headers, rows }
}
