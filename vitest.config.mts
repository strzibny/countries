import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    // The `@/` import alias from tsconfig.json
    alias: { '@': fileURLToPath(new URL('.', import.meta.url)) },
  },
  // Component tests render JSX with React's automatic runtime, as Next.js does
  // (Vite 8 transforms with Oxc; this was `esbuild: { jsx: 'automatic' }` before)
  oxc: { jsx: { runtime: 'automatic' } },
  test: {
    environment: 'node', // component tests opt into jsdom with a `@vitest-environment jsdom` comment
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/setup.ts'],
    coverage: {
      provider: 'v8',
      // `npm run test:coverage`. The admin area is held to 100%.
      include: [
        'lib/admin.ts',
        'lib/admin-data.ts',
        'app/admin/**',
        'components/auth/sign-in-error.tsx',
        'components/account-menu-items.tsx',
        'proxy.ts',
      ],
      thresholds: { 100: true },
    },
  },
})
