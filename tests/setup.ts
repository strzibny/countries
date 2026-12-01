// Runs before each test file: a fresh, migrated SQLite database for the app code
// (lib/db.ts) and the environment Better Auth needs.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, vi } from 'vitest'

const dir = mkdtempSync(path.join(tmpdir(), 'mycountrylist-test-'))
process.env.DATABASE_PATH = path.join(dir, 'test.sqlite3')
process.env.BETTER_AUTH_SECRET = 'test-secret-only-used-by-the-test-suite-0123456789'
process.env.BETTER_AUTH_URL = 'http://localhost:3000'
// The real migration runner, so it's tested too
execFileSync(process.execPath, ['scripts/db-migrate.mjs'], { env: process.env, stdio: 'pipe' })

// lib/db.ts keeps its connection on globalThis outside production; make sure each
// test file opens its own database
const shared = globalThis as { sqlite?: { close(): void } }
const closeShared = () => {
  shared.sqlite?.close()
  delete shared.sqlite
}
closeShared()

vi.mock('next/headers', async () => {
  const { requestHeaders } = await import('./helpers/request')
  const cookies = { get: () => undefined, getAll: () => [], has: () => false, set: () => {}, delete: () => {} }
  return { headers: async () => requestHeaders.current, cookies: async () => cookies }
})

afterAll(() => {
  closeShared()
  rmSync(dir, { recursive: true, force: true })
})
