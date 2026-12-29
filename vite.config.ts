import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'
import { offlineCopy } from './tools/offline.ts'
import { securityRules } from './tools/policy.ts'

export default defineConfig({
  // Addresses are relative, so the site works in any folder, such as /paid-in-kronor/ on GitHub Pages.
  base: './',
  plugins: [svelte(), securityRules(), offlineCopy()],
  build: {
    // Small files would otherwise be written into the page as data: addresses, which the security rules block.
    assetsInlineLimit: 0,
  },
  test: { include: ['tests/unit/**/*.test.ts'] },
})
