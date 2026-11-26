import { mkdirSync } from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'

function open() {
  // `next build` imports route modules (and so this file) to collect page data.
  // Don't create or touch a real database file then.
  if (process.env.NEXT_PHASE === 'phase-production-build') {
    return new Database(':memory:')
  }

  const file = process.env.DATABASE_PATH || 'storage/development.sqlite3'
  mkdirSync(path.dirname(file), { recursive: true })
  const db = new Database(file)
  db.pragma('journal_mode = WAL')    // readers don't block the writer; safe across the 2 containers of a deploy
  db.pragma('synchronous = NORMAL')  // durable with WAL, much faster than FULL
  db.pragma('busy_timeout = 5000')   // wait for the write lock instead of failing with SQLITE_BUSY
  db.pragma('foreign_keys = ON')     // off by default in SQLite; needed for ON DELETE CASCADE
  return db
}

// One connection per process. In dev, hot reload re-evaluates modules, so keep it on globalThis.
const globalForDb = globalThis as unknown as { sqlite?: Database.Database }
export const db = globalForDb.sqlite ?? open()
if (process.env.NODE_ENV !== 'production') globalForDb.sqlite = db

export type Param = string | number | bigint | Buffer | null

export function all<T>(sql: string, ...params: Param[]): T[] {
  return db.prepare(sql).all(...params) as T[]
}

export function get<T>(sql: string, ...params: Param[]): T | null {
  return (db.prepare(sql).get(...params) as T | undefined) ?? null
}

export function run(sql: string, ...params: Param[]) {
  return db.prepare(sql).run(...params)
}

/** Current time in the format stored in every *_at column. */
export const now = () => new Date().toISOString()

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Route params are user input; anything that isn't a UUID can't match a row. */
export function isUuid(value: string) {
  return UUID_RE.test(value)
}

export function isUniqueViolation(error: unknown) {
  return (error as { code?: string })?.code === 'SQLITE_CONSTRAINT_UNIQUE'
}
