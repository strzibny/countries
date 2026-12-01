import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import Database from 'better-sqlite3'

const MIGRATIONS_DIR = fileURLToPath(new URL('../../db/migrations', import.meta.url))

/** Migration file names in the order scripts/db-migrate.mjs applies them. */
export function migrationFiles() {
  return readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort()
}

/**
 * Apply migrations to `db` like scripts/db-migrate.mjs does, optionally only some,
 * e.g. `migrate(db, (f) => f < '007')` to seed data the way it was before 007.
 */
export function migrate(db: Database.Database, include: (file: string) => boolean = () => true) {
  for (const file of migrationFiles().filter(include)) {
    db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'))
  }
}

/** A fully migrated in-memory database, with foreign keys on as in lib/db.ts. */
export function memoryDb(include?: (file: string) => boolean) {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  migrate(db, include)
  return db
}
