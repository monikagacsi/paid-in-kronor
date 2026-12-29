import { describe, expect, test } from 'vitest'
import { POLICY, withPolicy } from '../../tools/policy.ts'

const policy = Object.fromEntries(POLICY.split(';').map((part) => {
  const [name, ...sources] = part.trim().split(/\s+/)
  return [name, sources]
}))

describe('the security rules in the page', () => {
  test('allow only the site’s own files, and nothing inline', () => {
    expect([...new Set(Object.values(policy).flat())].sort()).toEqual(["'none'", "'self'"])
  })

  test('block everything that is not named', () => {
    expect(policy).toMatchObject({
      'default-src': ["'none'"],
      'connect-src': ["'self'"],
      'script-src': ["'self'"],
      'style-src': ["'self'"],
      'base-uri': ["'none'"],
      'form-action': ["'none'"],
    })
  })

  test('are put right after the character set', () => {
    expect(withPolicy('<head>\n<meta charset="UTF-8" />\n<script src="a.js"></script>')).toMatch(/^<head>\n<meta charset="UTF-8" \/>\s*<meta http-equiv="Content-Security-Policy" content="[^"]+" \/>\n<script/)
  })

  test('stop the build when there is no place for them', () => {
    expect(() => withPolicy('<head></head>')).toThrow('security rules')
  })
})
