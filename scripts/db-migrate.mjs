// Applies db/migrations/*.sql in order, once each. Safe to run on every deploy:
// BEGIN IMMEDIATE takes SQLite's write lock, so if two containers start at the
// same time during a deploy, the second waits and then finds nothing to do.
//
//   DATABASE_PATH=storage/development.sqlite3 node scripts/db-migrate.mjs

import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'

const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'db', 'migrations')
const dbPath = process.env.DATABASE_PATH || 'storage/development.sqlite3'

mkdirSync(path.dirname(dbPath), { recursive: true })
const db = new Database(dbPath)
db.pragma('journal_mode = WAL')
db.pragma('busy_timeout = 10000')
db.pragma('foreign_keys = ON')

db.exec(`
  CREATE TABLE IF NOT EXISTS schema_migrations (
    version    TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  ) STRICT
`)

const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort()
let count = 0

try {
  db.exec('BEGIN IMMEDIATE')
  const applied = new Set(db.prepare('SELECT version FROM schema_migrations').pluck().all())
  for (const file of files) {
    if (applied.has(file)) continue
    console.log(`Applying ${file}`)
    db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'))
    db.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run(file)
    count++
  }
  db.exec('COMMIT')
} catch (err) {
  if (db.inTransaction) db.exec('ROLLBACK')
  console.error(`Migration failed, nothing was applied: ${err.message}`)
  process.exitCode = 1
} finally {
  db.close()
}

if (!process.exitCode) {
  console.log(count ? `Applied ${count} migration(s) to ${dbPath}` : `${dbPath} is up to date`)
}
