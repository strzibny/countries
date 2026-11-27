-- States are picked per group: the US can be in several groups (one row per group,
-- each with its own notes), and its states hang off the US row of the same group, so
-- the same state can be in several groups too. Uniqueness becomes per group.
--
-- Countries without regions are still in at most one group; the API enforces that.

DROP INDEX idx_list_countries_unique;
CREATE UNIQUE INDEX idx_list_countries_unique
  ON list_countries(list_id, country_code, ifnull(region_code, ''), ifnull(group_id, ''));

-- States saved while the US's groups were derived from its states may sit in a group
-- the US row isn't in. Give each such (list, country, group) its own country row,
-- named like the list's existing country row and colored like the group's states.
INSERT INTO list_countries (id, list_id, country_code, region_code, country_name, notes, color, group_id, created_at, updated_at)
SELECT
  lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2)
    || '-a' || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))),
  m.list_id, m.country_code, NULL,
  coalesce((SELECT p.country_name FROM list_countries p
             WHERE p.list_id = m.list_id AND p.country_code = m.country_code AND p.region_code IS NULL LIMIT 1),
           m.country_code),
  NULL, m.color, m.group_id, m.created_at, m.created_at
FROM (
  SELECT r.list_id, r.country_code, r.group_id, min(r.color) AS color, min(r.created_at) AS created_at
  FROM list_countries r
  WHERE r.region_code IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM list_countries p
                     WHERE p.list_id = r.list_id AND p.country_code = r.country_code
                       AND p.region_code IS NULL AND p.group_id IS r.group_id)
  GROUP BY r.list_id, r.country_code, r.group_id
) m;
