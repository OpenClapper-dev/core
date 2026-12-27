-- #610: Canvas is Sketch now, a drawing on a paper or on one photo. Every canvas is deleted with whatever points at
-- one, and frames, zooms and the default frame leave the progressions and the timelines (#612). Nothing is converted.

-- A clip that showed a canvas becomes a placeholder with the canvas's name, so the cut keeps its length and its
-- chapters; no clip names a frame any more.
UPDATE files SET body = json_set(body, '$.clips', json((
  SELECT json_group_array(json(clip)) FROM (
    SELECT CASE WHEN c.id IS NULL THEN json_remove(e.value, '$.frame')
                ELSE json_set(json_remove(e.value, '$.frame'), '$.file', NULL, '$.title', substr(c.name, 1, 200)) END AS clip
    FROM json_each(files.body, '$.clips') e LEFT JOIN files c ON c.type = 'canvas' AND c.id = lower(json_extract(e.value, '$.file'))
    ORDER BY e.key
  )
))) WHERE type = 'timeline' AND json_array_length(body, '$.clips') > 0;

-- A shortcut to a canvas points at nothing now; the shortcuts to the app and the tabs of devices follow the name.
DELETE FROM files WHERE type = 'shortcut' AND id IN (SELECT r.from_file FROM refs r JOIN files c ON c.id = r.to_file WHERE c.type = 'canvas');
UPDATE files SET body = json_set(body, '$.app', 'sketch') WHERE type = 'shortcut' AND json_extract(body, '$.app') = 'canvas';
UPDATE files SET body = json_set(body, '$.tabs', json((SELECT json_group_array(CASE value WHEN 'canvas' THEN 'sketch' ELSE value END) FROM json_each(files.body, '$.tabs'))))
  WHERE type = 'device' AND EXISTS (SELECT 1 FROM json_each(files.body, '$.tabs') WHERE value = 'canvas');

-- Entries of contents and progressions, and overlays, that are canvases. What is left of an item is its time.
DELETE FROM refs WHERE to_file IN (SELECT id FROM files WHERE type = 'canvas');
UPDATE refs SET data = json_remove(data, '$.frame', '$.move', '$.zoom') WHERE kind = 'item' AND from_file IN (SELECT id FROM files WHERE type = 'progression');
UPDATE files SET body = json_remove(body, '$.frame') WHERE type = 'progression';

-- Reference properties that name a canvas: without it, or without a value when nothing is left.
UPDATE property_values SET value = (SELECT json_group_array(v.value) FROM json_each(property_values.value) v WHERE NOT EXISTS (SELECT 1 FROM files c WHERE c.id = v.value AND c.type = 'canvas'))
  WHERE json_type(value) = 'array' AND EXISTS (SELECT 1 FROM json_each(property_values.value) v JOIN files c ON c.id = v.value WHERE c.type = 'canvas');
DELETE FROM property_values WHERE value = '[]';

-- Properties attached to canvases or pointing at them, naming patterns and filters say sketch.
UPDATE files SET body = json_set(body, '$.attached', json((SELECT json_group_array(json(CASE json_extract(value, '$.type') WHEN 'canvas' THEN json_set(value, '$.type', 'sketch') ELSE value END)) FROM json_each(files.body, '$.attached'))))
  WHERE type = 'property' AND EXISTS (SELECT 1 FROM json_each(files.body, '$.attached') WHERE json_extract(value, '$.type') = 'canvas');
UPDATE files SET body = json_set(body, '$.targets', json((SELECT json_group_array(CASE value WHEN 'canvas' THEN 'sketch' ELSE value END) FROM json_each(files.body, '$.targets'))))
  WHERE type = 'property' AND EXISTS (SELECT 1 FROM json_each(files.body, '$.targets') WHERE value = 'canvas');
UPDATE files SET body = json_set(body, '$.for', 'sketch') WHERE type = 'naming' AND json_extract(body, '$.for') = 'canvas';
UPDATE files SET body = replace(body, '"canvas"', '"sketch"') WHERE type = 'filter';
DELETE FROM name_counters WHERE type = 'canvas';

-- What people set for the app: its pins, its columns and its panels start over, and the choice about frames is gone.
UPDATE files SET body = json_remove(replace(body, '{"app":"canvas"}', '{"app":"sketch"}'), '$.canvasTakesFrame', '$.panels.canvas', '$.panels."canvas-hosted"') WHERE type = 'preferences';

-- With their references, values, renders and frames (the images in R2, canvases/<file id>/…, are left behind).
DELETE FROM files WHERE type = 'canvas';

-- Frames are a photo's only: the rows of default frames go, and no frame is "the picture".
DELETE FROM frames WHERE canvas_id NOT IN (SELECT id FROM files WHERE type = 'photo');
ALTER TABLE frames RENAME COLUMN canvas_id TO photo_id;
ALTER TABLE frames DROP COLUMN is_picture;

-- How watchers see any file with a lock change, not only a canvas.
ALTER TABLE projects RENAME COLUMN canvas_live TO live;
