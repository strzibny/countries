-- Initial SQLite schema (replaces Supabase).
--
-- Conventions
--   ids          TEXT uuid v4 (ids migrated from Supabase are kept as-is)
--   timestamps   TEXT ISO-8601 UTC, e.g. 2026-01-09T12:00:00.000Z — the format
--                Better Auth writes, so all tables sort and compare the same way
--   booleans     INTEGER 0/1
--   updated_at   set explicitly by the app on UPDATE (no triggers)
--
-- `profiles` doubles as Better Auth's user table (see lib/auth.ts for the field
-- mapping), so user ids stay the same and every foreign key keeps working.

-- ------------------------------------------------------------------
-- Auth (Better Auth)
-- ------------------------------------------------------------------

CREATE TABLE profiles (
  id              TEXT PRIMARY KEY,
  email           TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email_verified  INTEGER NOT NULL DEFAULT 0 CHECK (email_verified IN (0, 1)),
  full_name       TEXT NOT NULL DEFAULT '',
  avatar_url      TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE TABLE sessions (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  token       TEXT NOT NULL UNIQUE,
  expires_at  TEXT NOT NULL,
  ip_address  TEXT,
  user_agent  TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;
CREATE INDEX idx_sessions_user_id ON sessions(user_id);

CREATE TABLE accounts (
  id                        TEXT PRIMARY KEY,
  user_id                   TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  account_id                TEXT NOT NULL,  -- provider's user id (Google "sub")
  provider_id               TEXT NOT NULL,  -- e.g. 'google'
  access_token              TEXT,
  refresh_token             TEXT,
  id_token                  TEXT,
  access_token_expires_at   TEXT,
  refresh_token_expires_at  TEXT,
  scope                     TEXT,
  password                  TEXT,
  created_at                TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at                TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (provider_id, account_id)
) STRICT;
CREATE INDEX idx_accounts_user_id ON accounts(user_id);

CREATE TABLE verifications (
  id          TEXT PRIMARY KEY,
  identifier  TEXT NOT NULL,
  value       TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;
CREATE INDEX idx_verifications_identifier ON verifications(identifier);

-- ------------------------------------------------------------------
-- App data
-- ------------------------------------------------------------------

CREATE TABLE country_lists (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name             TEXT NOT NULL,
  description      TEXT,
  groups           TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(groups)),  -- JSON array of {id, name, color}
  is_public        INTEGER NOT NULL DEFAULT 0 CHECK (is_public IN (0, 1)),
  is_discoverable  INTEGER NOT NULL DEFAULT 0 CHECK (is_discoverable IN (0, 1)),
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;
CREATE INDEX idx_country_lists_user_id ON country_lists(user_id, updated_at);
CREATE INDEX idx_country_lists_discoverable
  ON country_lists(updated_at)
  WHERE is_public = 1 AND is_discoverable = 1;

CREATE TABLE list_countries (
  id            TEXT PRIMARY KEY,
  list_id       TEXT NOT NULL REFERENCES country_lists(id) ON DELETE CASCADE,
  country_code  TEXT NOT NULL CHECK (length(country_code) = 2),
  country_name  TEXT NOT NULL,
  notes         TEXT,
  color         TEXT,
  group_id      TEXT,  -- id of an entry in country_lists.groups
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (list_id, country_code)
) STRICT;
CREATE INDEX idx_list_countries_list_id ON list_countries(list_id, created_at);
