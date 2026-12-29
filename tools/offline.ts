import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'

/** Writes `sw.js` with the list of files to keep. Its version changes when any of them does. */
export function offlineCopy(): Plugin {
  return {
    name: 'offline-copy',
    apply: 'build',
    generateBundle: {
      // After Vite has added the page itself.
      order: 'post',
      handler(_options, bundle) {
        const hash = createHash('sha256')
        const worker = readFileSync('tools/service-worker.js', 'utf8')
        const icon = readFileSync('public/icon.svg')
        // Every browser with service workers reads .woff2, so the older font files aren't needed.
        const built = Object.values(bundle).filter(({ fileName }) => !fileName.endsWith('.woff')).sort((a, b) => a.fileName.localeCompare(b.fileName))
        for (const file of built) hash.update(file.fileName).update(file.type === 'chunk' ? file.code : file.source)
        const version = hash.update(icon).update(worker).digest('hex').slice(0, 12)

        const files = [...built.map(({ fileName }) => (fileName === 'index.html' ? './' : `./${fileName}`)), './icon.svg']
        if (!files.includes('./')) this.error('The page itself is missing from the offline copy')
        const source = worker.replace('const FILES = []', `const FILES = ${JSON.stringify(files)}`).replace('files-version', `files-${version}`)
        this.emitFile({ type: 'asset', fileName: 'sw.js', source })
      },
    },
  }
}
