import { expect, test } from 'vitest'
import { fromBase64, makeKey, newSalt, open, ROUNDS, seal, toBase64 } from '../../src/lib/crypto.ts'

test('sealed text opens with the same passphrase only', async () => {
  const salt = newSalt()
  const sealed = await seal(await makeKey('four random words here', salt), 'Zebra Studio', 'payout')
  expect(await open(await makeKey('four random words here', salt), sealed, 'payout')).toBe('Zebra Studio')
  await expect(open(await makeKey('Four random words here', salt), sealed, 'payout')).rejects.toThrow()
  await expect(open(await makeKey('four random words here', newSalt()), sealed, 'payout')).rejects.toThrow()
})

test('any changed byte, nonce or label is noticed', async () => {
  const key = await makeKey('passphrase', newSalt())
  const sealed = await seal(key, 'Å', 'one')
  for (let i = 0; i < sealed.data.length; i++) {
    const data = sealed.data.slice()
    data[i]! ^= 1
    await expect(open(key, { ...sealed, data }, 'one')).rejects.toThrow()
  }
  const nonce = sealed.nonce.slice()
  nonce[0]! ^= 1
  await expect(open(key, { ...sealed, nonce }, 'one')).rejects.toThrow()
  await expect(open(key, sealed, 'two')).rejects.toThrow()
})

test('a nonce is never used twice', async () => {
  const key = await makeKey('passphrase', newSalt())
  const sealed = await Promise.all(Array.from({ length: 1000 }, () => seal(key, 'same', 'same')))
  expect(new Set(sealed.map(({ nonce }) => toBase64(nonce))).size).toBe(1000)
  expect(sealed[0]!.nonce.length).toBe(12)
})

test('the key is AES-256, made with 600,000 rounds, and can’t be read out', async () => {
  expect(ROUNDS).toBe(600_000)
  const key = await makeKey('passphrase', newSalt())
  expect(key.algorithm).toEqual({ name: 'AES-GCM', length: 256 })
  expect(key.extractable).toBe(false)
  expect(newSalt().length).toBe(16)
})

test('the same letter typed in two ways on two devices is the same passphrase', async () => {
  const salt = newSalt()
  const sealed = await seal(await makeKey('bl\u00e5b\u00e4r', salt), 'x', '')
  expect(await open(await makeKey('bla\u030aba\u0308r', salt), sealed, '')).toBe('x')
})

test('bytes survive being written as text, also many of them', () => {
  const bytes = Uint8Array.from({ length: 200_001 }, (_, i) => i % 256)
  expect(fromBase64(toBase64(bytes))).toEqual(bytes)
})
