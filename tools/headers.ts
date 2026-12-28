export type HeaderRule = { path: string; headers: Record<string, string> }

/** Reads Cloudflare Pages' `_headers` file, so tests and preview use the headers that get published. */
export function parseHeaders(text: string): HeaderRule[] {
  const rules: HeaderRule[] = []
  for (const line of text.split('\n')) {
    const content = line.trim()
    if (!content || content.startsWith('#')) continue
    if (/^\S/.test(line)) {
      rules.push({ path: content, headers: {} })
      continue
    }
    const rule = rules.at(-1)
    const pair = /^([\w-]+):\s*(.+)$/.exec(content)
    const removal = /^!\s*[\w-]+$/.test(content)
    if (!rule || (!pair && !removal)) throw new Error(`Can't read this line in _headers: ${content}`)
    if (pair) rule.headers[pair[1]!] = pair[2]!
  }
  return rules
}

export function headersFor(rules: HeaderRule[], path: string): Record<string, string> {
  const matching = rules.filter((rule) => (rule.path.endsWith('*') ? path.startsWith(rule.path.slice(0, -1)) : path === rule.path))
  return Object.assign({}, ...matching.map((rule) => rule.headers))
}
