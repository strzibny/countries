-- Countries have no color of their own, and groups stay consistent. Enforced by the
-- database whatever code writes the rows (API routes, the app, import scripts); the
-- API checks the same rules first so clients get a clear 400/409.
--
--   1. A country row's group_id must be one of its list's groups.
--   2. A country in a group has the group's color (also after the group is
--      recolored); any other has the default red #ef4444 (DEFAULT_COLOR in
--      types/database.ts; keep the two in sync).
--   3. A group can't be removed from a list while countries are still in it.
--
-- First the existing data is brought in line, then the triggers keep it so.
-- updated_at is left alone throughout, as in 002 and 006: none of this is a user edit.
-- Covered by tests/db/*.test.ts.

-- Countries whose group no longer exists (deleted in Supabase, before the API
-- checked) get it back as "Restored group", instead of being dropped or ungrouped
-- (ungrouping could collide with the country's ungrouped row). Without this, the
-- list's groups couldn't be saved at all once rule 3 applies.
UPDATE country_lists AS l
   SET groups = (
     SELECT json_group_array(json(value)) FROM (
       SELECT value FROM json_each(l.groups)
       UNION ALL
       SELECT json_object('id', c.group_id, 'name', 'Restored group', 'color', min(c.color))
         FROM list_countries c
        WHERE c.list_id = l.id AND c.group_id IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM json_each(l.groups) g WHERE json_extract(g.value, '$.id') = c.group_id)
        GROUP BY c.group_id
     )
   )
 WHERE EXISTS (
   SELECT 1 FROM list_countries c
    WHERE c.list_id = l.id AND c.group_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM json_each(l.groups) g WHERE json_extract(g.value, '$.id') = c.group_id)
 );

-- Group colors as 6-digit lowercase hex, as the API now requires; anything else
-- (missing, named, 3-digit) becomes the default
UPDATE country_lists AS l
   SET groups = (
     SELECT json_group_array(json_set(g.value, '$.color',
              CASE WHEN lower(json_extract(g.value, '$.color')) GLOB '#[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]'
                   THEN lower(json_extract(g.value, '$.color')) ELSE '#ef4444' END))
       FROM json_each(l.groups) g
   )
 WHERE json_array_length(l.groups) > 0;

-- Every country takes its group's color, or the default
UPDATE list_countries AS c
   SET color = coalesce(
         (SELECT json_extract(g.value, '$.color') FROM country_lists l, json_each(l.groups) g
           WHERE l.id = c.list_id AND json_extract(g.value, '$.id') = c.group_id),
         '#ef4444')
 WHERE color IS NOT coalesce(
         (SELECT json_extract(g.value, '$.color') FROM country_lists l, json_each(l.groups) g
           WHERE l.id = c.list_id AND json_extract(g.value, '$.id') = c.group_id),
         '#ef4444');

-- SQLite's recursive_triggers is off (the default), so the UPDATEs in these
-- triggers don't fire triggers again.

-- 1. group_id must exist in the list's groups
CREATE TRIGGER list_countries_group_exists_insert
BEFORE INSERT ON list_countries
WHEN NEW.group_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM country_lists l, json_each(l.groups) g
   WHERE l.id = NEW.list_id AND json_extract(g.value, '$.id') = NEW.group_id
)
BEGIN
  SELECT RAISE(ABORT, 'list_countries.group_id is not a group of the list');
END;

CREATE TRIGGER list_countries_group_exists_update
BEFORE UPDATE OF group_id, list_id ON list_countries
WHEN NEW.group_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM country_lists l, json_each(l.groups) g
   WHERE l.id = NEW.list_id AND json_extract(g.value, '$.id') = NEW.group_id
)
BEGIN
  SELECT RAISE(ABORT, 'list_countries.group_id is not a group of the list');
END;

-- 2. the color comes from the group, or is the default
CREATE TRIGGER list_countries_color_insert
AFTER INSERT ON list_countries
BEGIN
  UPDATE list_countries
     SET color = coalesce(
           (SELECT lower(json_extract(g.value, '$.color')) FROM country_lists l, json_each(l.groups) g
             WHERE l.id = NEW.list_id AND json_extract(g.value, '$.id') = NEW.group_id),
           '#ef4444')
   WHERE id = NEW.id;
END;

CREATE TRIGGER list_countries_color_update
AFTER UPDATE OF color, group_id ON list_countries
BEGIN
  UPDATE list_countries
     SET color = coalesce(
           (SELECT lower(json_extract(g.value, '$.color')) FROM country_lists l, json_each(l.groups) g
             WHERE l.id = NEW.list_id AND json_extract(g.value, '$.id') = NEW.group_id),
           '#ef4444')
   WHERE id = NEW.id;
END;

-- 3. no removing a group that still has countries
CREATE TRIGGER country_lists_groups_keep_used
BEFORE UPDATE OF groups ON country_lists
WHEN EXISTS (
  SELECT 1 FROM list_countries c
   WHERE c.list_id = NEW.id AND c.group_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM json_each(NEW.groups) g WHERE json_extract(g.value, '$.id') = c.group_id)
)
BEGIN
  SELECT RAISE(ABORT, 'country_lists.groups removes a group that still has countries');
END;

-- 2 (continued). recoloring a group recolors its countries
CREATE TRIGGER country_lists_groups_recolor
AFTER UPDATE OF groups ON country_lists
BEGIN
  UPDATE list_countries
     SET color = coalesce(
           (SELECT lower(json_extract(g.value, '$.color')) FROM json_each(NEW.groups) g
             WHERE json_extract(g.value, '$.id') = list_countries.group_id),
           '#ef4444')
   WHERE list_id = NEW.id AND group_id IS NOT NULL
     AND color IS NOT coalesce(
           (SELECT lower(json_extract(g.value, '$.color')) FROM json_each(NEW.groups) g
             WHERE json_extract(g.value, '$.id') = list_countries.group_id),
           '#ef4444');
END;
