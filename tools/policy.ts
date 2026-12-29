import type { Plugin } from 'vite'

/** The page may only load and contact its own address, and nothing may be written inline. GitHub Pages can't send this as a header, so the page carries it. */
export const POLICY =
  "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'"

/** Puts the rules before everything the browser loads, because they only cover what comes after them. */
export function withPolicy(html: string): string {
  const start = '<meta charset="UTF-8" />'
  if (!html.includes(start)) throw new Error('No place in the page for the security rules')
  return html.replace(start, `${start}\n    <meta http-equiv="Content-Security-Policy" content="${POLICY}" />`)
}

/** Only in the built page: while developing, Vite writes styles into the page itself. */
export function securityRules(): Plugin {
  return { name: 'security-rules', apply: 'build', transformIndexHtml: { order: 'post', handler: withPolicy } }
}
