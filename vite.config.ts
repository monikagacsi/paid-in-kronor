import { svelte } from '@sveltejs/vite-plugin-svelte'
import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { headersFor, parseHeaders } from './tools/headers.ts'
import { offlineCopy } from './tools/offline.ts'

/** Sends the headers from `public/_headers` in preview, as Cloudflare Pages does once published. */
function publishedHeaders(): Plugin {
  return {
    name: 'published-headers',
    configurePreviewServer(server) {
      const rules = parseHeaders(readFileSync('public/_headers', 'utf8'))
      server.middlewares.use((request, response, next) => {
        const path = new URL(request.url ?? '/', 'http://localhost').pathname
        for (const [name, value] of Object.entries(headersFor(rules, path))) response.setHeader(name, value)
        next()
      })
    },
  }
}

export default defineConfig({
  plugins: [svelte(), publishedHeaders(), offlineCopy()],
  build: {
    // Small files would otherwise be written into the page as data: addresses, which the headers block.
    assetsInlineLimit: 0,
  },
  test: { include: ['tests/unit/**/*.test.ts'] },
})
