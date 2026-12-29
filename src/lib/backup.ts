import { fromBase64, makeKey, newSalt, NONCE_BYTES, open, SALT_BYTES, seal, toBase64 } from './crypto.ts'
import { isDate } from './dates.ts'
import { PARTS, type Setups } from './import.ts'
import { isRate } from './money.ts'
import type { Payout } from './payout.ts'
import type { NoRateReason, Rate } from './rates.ts'
import { BUYERS, PENSIONS, type Tax } from './tax.ts'

export type Backup = { savedOn: string; nextNumber: number; payouts: Payout[]; platforms?: Setups; tax?: Tax }

export type BackupProblemKind = 'not a backup' | 'newer version' | 'did not open' | 'damaged'
export class BackupProblem extends Error {
  kind: BackupProblemKind
  constructor(kind: BackupProblemKind) {
    super(`Backup: ${kind}`)
    this.kind = kind
  }
}

const KIND = 'Paid in Kronor encrypted backup'
const VERSION = 1
/** Encrypted together with the contents, so nobody can pass one kind or version off as another. */
const LABEL = `${KIND} ${VERSION}`

export const backupName = (today: string): string => `paid-in-kronor-backup-${today}.json`

/** The file is readable text that says how it was encrypted, so it can be opened without this page too. */
export async function saveBackup(backup: Backup, passphrase: string): Promise<string> {
  const salt = newSalt()
  const { nonce, data } = await seal(await makeKey(passphrase, salt), JSON.stringify(backup), LABEL)
  const file = {
    kind: KIND,
    version: VERSION,
    encryption: 'AES-256-GCM, key from PBKDF2-HMAC-SHA-256 with 600000 rounds',
    salt: toBase64(salt),
    nonce: toBase64(nonce),
    data: toBase64(data),
  }
  return JSON.stringify(file, null, 1)
}

export async function openBackup(text: string, passphrase: string): Promise<Backup> {
  const { salt, nonce, data } = readFile(text)
  let contents: string
  try {
    contents = await open(await makeKey(passphrase, salt), { nonce, data }, LABEL)
  } catch {
    // A wrong passphrase and a changed file look the same from here.
    throw new BackupProblem('did not open')
  }
  const backup: unknown = JSON.parse(contents)
  if (!isBackup(backup)) throw new BackupProblem('damaged')
  return backup
}

function readFile(text: string) {
  try {
    const file = JSON.parse(text)
    if (file.kind !== KIND) throw new Error()
    if (file.version > VERSION) throw new BackupProblem('newer version')
    const [salt, nonce, data] = [file.salt, file.nonce, file.data].map((part) => {
      if (typeof part !== 'string') throw new Error()
      return fromBase64(part)
    }) as [Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>]
    if (salt.length !== SALT_BYTES || nonce.length !== NONCE_BYTES) throw new Error()
    return { salt, nonce, data }
  } catch (error) {
    throw error instanceof BackupProblem ? error : new BackupProblem('not a backup')
  }
}

const isText = (value: unknown): value is string => typeof value === 'string'
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const isWhole = (value: unknown): value is number => Number.isSafeInteger(value)

const isOneOf = (list: readonly unknown[], value: unknown) => list.includes(value)

const NO_RATE: Record<NoRateReason, true> = {
  'not published yet': true, 'too early': true, 'currency not covered': true, 'missing from the rate file': true, 'rates not loaded': true,
}

function isRateOf(rate: unknown, currency: string): rate is Rate {
  if (!isObject(rate)) return false
  switch (rate.from) {
    case 'riksbanken':
      return isRate(rate.rate) && isText(rate.date) && isDate(rate.date)
    case 'user':
      return isRate(rate.rate)
    case 'sek':
      return currency === 'SEK'
    case 'none':
      return isText(rate.reason) && Object.hasOwn(NO_RATE, rate.reason)
    default:
      return false
  }
}

function isPayout(value: unknown): value is Payout {
  if (!isObject(value)) return false
  const { id, number, recorded, date, platform, currency, earned, fee, rate, bankOre, note, original, imported, buyer } = value
  return (
    isText(id) && id !== '' && isWhole(number) && number > 0 && isText(recorded) && isDate(recorded) && isText(date) && isDate(date) &&
    isText(platform) && platform !== '' && isText(currency) && /^[A-Z]{3}$/.test(currency) && isWhole(earned) && isWhole(fee) &&
    isRateOf(rate, currency) && (bankOre === undefined || isWhole(bankOre)) && isText(note) && isText(original) &&
    (imported === undefined || (isObject(imported) && isText(imported.id) && isText(imported.file))) &&
    (buyer === undefined || isOneOf(BUYERS, buyer))
  )
}

function isSetup(value: unknown): boolean {
  if (!isObject(value) || !isObject(value.columns) || !isObject(value.currencies)) return false
  const { columns, currencies, dateOrder } = value
  return (
    PARTS.every((part) => columns[part] === null || isText(columns[part])) && (dateOrder === undefined || dateOrder === 'dmy' || dateOrder === 'mdy') &&
    Object.values(currencies).every((currency) => isText(currency) && /^[A-Z]{3}$/.test(currency))
  )
}

function isTaxYear(value: unknown): boolean {
  if (!isObject(value)) return false
  const { work, pension, salary, paid, moms, rate, costs } = value
  return (
    isOneOf([null, 'f', 'fa', 'none'], work) && isOneOf(PENSIONS, pension) && isWhole(salary) && salary >= 0 && isWhole(paid) && paid >= 0 &&
    typeof moms === 'boolean' && (rate === null || (isText(rate) && /^\d{2}\.\d{2}$/.test(rate))) &&
    Array.isArray(costs) && costs.every((cost) => isObject(cost) && isText(cost.id) && isText(cost.what) && isWhole(cost.ore) && cost.ore >= 0)
  )
}

const isTax = (value: unknown): boolean =>
  isObject(value) && (value.born === null || isWhole(value.born)) && isObject(value.years) && isObject(value.buyers) &&
  Object.entries(value.years).every(([year, answers]) => /^\d{4}$/.test(year) && isTaxYear(answers)) &&
  Object.values(value.buyers).every((buyer) => isOneOf(BUYERS, buyer))

/** One thing out of place refuses the whole backup, so no half-right log can replace a good one. */
function isBackup(value: unknown): value is Backup {
  if (!isObject(value) || !isText(value.savedOn) || !isDate(value.savedOn) || !isWhole(value.nextNumber)) return false
  const { payouts, nextNumber, platforms, tax } = value
  if (platforms !== undefined && !(isObject(platforms) && Object.values(platforms).every(isSetup))) return false
  if (tax !== undefined && !isTax(tax)) return false
  if (!Array.isArray(payouts) || !payouts.every(isPayout)) return false
  const unique = (values: unknown[]) => new Set(values).size === values.length
  return unique(payouts.map(({ id }) => id)) && unique(payouts.map(({ number }) => number)) && payouts.every(({ number }) => number < nextNumber)
}

/** A payout's contents as one text, whatever order its parts were saved in. */
const contentsOf = (payout: Payout): string => {
  const { id, number, recorded, date, platform, currency, earned, fee, rate, bankOre, note, original, imported, buyer } = payout
  const { from, ...details } = rate
  return JSON.stringify([id, number, recorded, date, platform, currency, earned, fee, from, Object.entries(details).sort(), bankOre, note, original, imported?.id, imported?.file, buyer])
}

/** The payouts that `kept` doesn't hold exactly as they are. */
export function missingFrom(kept: Payout[], payouts: Payout[]): Payout[] {
  const known = new Set(kept.map(contentsOf))
  return payouts.filter((payout) => !known.has(contentsOf(payout)))
}
