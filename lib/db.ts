import { Pool, type QueryResultRow } from 'pg'

// One pool per process. In dev, Next.js hot reload re-evaluates modules, so keep
// the pool on globalThis to avoid leaking connections.
const globalForDb = globalThis as unknown as { pgPool?: Pool }

export const pool =
  globalForDb.pgPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
  })

if (process.env.NODE_ENV !== 'production') globalForDb.pgPool = pool

export async function query<T extends QueryResultRow = QueryResultRow>(text: string, params?: unknown[]) {
  const result = await pool.query<T>(text, params)
  return result.rows
}

export async function queryOne<T extends QueryResultRow = QueryResultRow>(text: string, params?: unknown[]) {
  const rows = await query<T>(text, params)
  return rows[0] ?? null
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Route params are user input; reject non-UUIDs before Postgres throws 22P02. */
export function isUuid(value: string) {
  return UUID_RE.test(value)
}

/** Postgres error code, e.g. '23505' for unique violations. */
export function pgErrorCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : undefined
}
