-- A country in a group is drawn in the group's color. The app always copied it, but
-- the API stored whatever color it was sent (usually none), so countries added to a
-- group over the API showed in the default red. The API now applies the group's
-- color; give existing grouped rows their group's color too.
-- updated_at is left alone: this is a presentation fix, not a user edit (like 002).

UPDATE list_countries
SET color = (
  SELECT json_extract(g.value, '$.color')
    FROM country_lists l, json_each(l.groups) g
   WHERE l.id = list_countries.list_id
     AND json_extract(g.value, '$.id') = list_countries.group_id
)
WHERE group_id IS NOT NULL
  AND EXISTS (
    SELECT 1
      FROM country_lists l, json_each(l.groups) g
     WHERE l.id = list_countries.list_id
       AND json_extract(g.value, '$.id') = list_countries.group_id
       AND json_extract(g.value, '$.color') IS NOT NULL
       AND list_countries.color IS NOT json_extract(g.value, '$.color')
  );
