-- API keys (Better Auth api-key plugin, see lib/auth.ts for the field mapping).
-- Users create keys on the settings page and send them as `x-api-key` or
-- `Authorization: Bearer` to the lists API. Only a SHA-256 hash of the key is
-- stored; `start` keeps its first characters so the UI can tell keys apart.
--
-- The plugin owns most columns (rate limiting, refills, permissions, metadata);
-- the app only uses name/start/expires_at/last_request, but Better Auth writes all of them.

CREATE TABLE api_keys (
  id                      TEXT PRIMARY KEY,
  config_id               TEXT NOT NULL DEFAULT 'default',
  name                    TEXT,
  start                   TEXT,
  prefix                  TEXT,
  key                     TEXT NOT NULL UNIQUE,  -- hashed
  reference_id            TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,  -- owning user
  refill_interval         INTEGER,
  refill_amount           INTEGER,
  last_refill_at          TEXT,
  enabled                 INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  rate_limit_enabled      INTEGER NOT NULL DEFAULT 1 CHECK (rate_limit_enabled IN (0, 1)),
  rate_limit_time_window  INTEGER,
  rate_limit_max          INTEGER,
  request_count           INTEGER NOT NULL DEFAULT 0,
  remaining               INTEGER,
  last_request            TEXT,
  expires_at              TEXT,
  permissions             TEXT,
  metadata                TEXT,
  created_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;
CREATE INDEX idx_api_keys_reference_id ON api_keys(reference_id);
CREATE INDEX idx_api_keys_config_id ON api_keys(config_id);
