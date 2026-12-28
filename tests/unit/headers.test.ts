import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { headersFor, parseHeaders } from '../../tools/headers.ts'

describe('reading the _headers file', () => {
  test('reads a rule with its headers and skips comments', () => {
    expect(parseHeaders('# note\n/*\n  X-One: 1\n  X-Two: a: b\n')).toEqual([
      { path: '/*', headers: { 'X-One': '1', 'X-Two': 'a: b' } },
    ])
  })

  test('leaves out headers that are only being removed', () => {
    expect(parseHeaders('/*\n  ! X-Gone\n  X-One: 1\n')).toEqual([{ path: '/*', headers: { 'X-One': '1' } }])
  })

  test('stops on a line it does not understand', () => {
    expect(() => parseHeaders('/*\n  nonsense\n')).toThrow('nonsense')
    expect(() => parseHeaders('  X-One: 1\n')).toThrow('X-One')
  })

  test('applies a rule only to the addresses it matches', () => {
    const rules = parseHeaders('/*\n  X-All: 1\n/rates/*\n  X-Rates: 1\n')
    expect(headersFor(rules, '/tax')).toEqual({ 'X-All': '1' })
    expect(headersFor(rules, '/rates/2026.json')).toEqual({ 'X-All': '1', 'X-Rates': '1' })
  })
})

describe('the published security headers', () => {
  const headers = () => headersFor(parseHeaders(readFileSync('public/_headers', 'utf8')), '/')
  const policy = () =>
    Object.fromEntries(headers()['Content-Security-Policy']!.split(';').map((part) => {
      const [name, ...sources] = part.trim().split(/\s+/)
      return [name, sources]
    }))

  test('allow only the site’s own files, and nothing inline', () => {
    const sources = new Set(Object.values(policy()).flat())
    expect([...sources].sort()).toEqual(["'none'", "'self'"])
  })

  test('block everything that is not named', () => {
    expect(policy()).toMatchObject({
      'default-src': ["'none'"],
      'connect-src': ["'self'"],
      'script-src': ["'self'"],
      'style-src': ["'self'"],
      'base-uri': ["'none'"],
      'form-action': ["'none'"],
      'frame-ancestors': ["'none'"],
    })
  })

  test('send no address to sites the user opens', () => {
    expect(headers()['Referrer-Policy']).toBe('no-referrer')
  })
})
