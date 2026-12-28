// Encryption by the browser itself (Web Crypto). The lock and the backup both use it, each with its own passphrase.

type Bytes = Uint8Array<ArrayBuffer>
export type Sealed = { nonce: Bytes; data: Bytes }

/** PBKDF2 rounds for SHA-256, as OWASP recommends. Files and locks made with it depend on this number. */
export const ROUNDS = 600_000
export const NONCE_BYTES = 12
export const SALT_BYTES = 16

const random = (length: number): Bytes => crypto.getRandomValues(new Uint8Array(length))
const encode = (text: string): Bytes => new TextEncoder().encode(text)

export const newSalt = (): Bytes => random(SALT_BYTES)

/** Makes the AES-256 key from a passphrase. The page can use the key, but not read it. */
export async function makeKey(passphrase: string, salt: Bytes): Promise<CryptoKey> {
  // Keyboards can write å as one character or two, so both are brought to one form.
  const typed = await crypto.subtle.importKey('raw', encode(passphrase.normalize('NFC')), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, typed, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

/** Encrypts a text with a new random nonce. `label` isn't secret, but the same one is needed to open it. */
export async function seal(key: CryptoKey, text: string, label: string): Promise<Sealed> {
  const nonce = random(NONCE_BYTES)
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: encode(label) }, key, encode(text))
  return { nonce, data: new Uint8Array(data) }
}

/** Decrypts, and fails if the key is wrong or anything was changed. */
export async function open(key: CryptoKey, { nonce, data }: Sealed, label: string): Promise<string> {
  const text = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce, additionalData: encode(label) }, key, data)
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(text)
}

export function toBase64(bytes: Uint8Array): string {
  let text = ''
  // In pieces, because a function can't take a million arguments.
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}

export const fromBase64 = (text: string): Bytes => Uint8Array.from(atob(text), (character) => character.charCodeAt(0))
