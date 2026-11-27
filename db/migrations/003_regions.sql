-- Sub-national regions (for now: US states + DC) are rows of list_countries with
-- region_code set to the ISO 3166-2 code, e.g. 'US-TX'. country_code stays the parent
-- ('US') and country_name holds the region's own name ('Texas'). A row whose
-- region_code is NULL is the country itself. Each region row has its own notes,
-- color and group. The app keeps the parent country row whenever a region is listed.
--
-- UNIQUE (list_id, country_code) has to become unique per (country, region), and
-- SQLite can't drop a table constraint, so the table is rebuilt. Nothing references
-- list_countries, so dropping it is safe with foreign_keys on.

CREATE TABLE list_countries_new (
  id            TEXT PRIMARY KEY,
  list_id       TEXT NOT NULL REFERENCES country_lists(id) ON DELETE CASCADE,
  country_code  TEXT NOT NULL CHECK (length(country_code) = 2),
  region_code   TEXT CHECK (region_code IS NULL OR region_code LIKE country_code || '-%'),
  country_name  TEXT NOT NULL,
  notes         TEXT,
  color         TEXT,
  group_id      TEXT,  -- id of an entry in country_lists.groups
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

INSERT INTO list_countries_new (id, list_id, country_code, region_code, country_name, notes, color, group_id, created_at, updated_at)
SELECT id, list_id, country_code, NULL, country_name, notes, color, group_id, created_at, updated_at
FROM list_countries;

DROP TABLE list_countries;
ALTER TABLE list_countries_new RENAME TO list_countries;

CREATE INDEX idx_list_countries_list_id ON list_countries(list_id, created_at);
CREATE UNIQUE INDEX idx_list_countries_unique ON list_countries(list_id, country_code, ifnull(region_code, ''));
