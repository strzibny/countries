-- The default color for selected countries changed from blue (#3b82f6) to red
-- (#ef4444): blue blended into the globe's blue ocean. Ungrouped countries store the
-- default explicitly, so convert them. Grouped countries keep their group's color.
-- updated_at is left alone: this is a presentation change, not a user edit.
UPDATE list_countries
SET color = '#ef4444'
WHERE color = '#3b82f6' AND group_id IS NULL;
