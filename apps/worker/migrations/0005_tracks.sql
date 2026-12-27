-- #611: a progression and a timeline are a stage with tracks now (packages/model, tracks.ts). Every progression and
-- every timeline is deleted, in the recycle bin too, with whatever points at one; nothing is converted. Shots keep the
-- rest of their content.

-- What goes: them, what was made inside them (a progression's overlay), and the shortcuts to them.
CREATE TABLE gone_0005 (n INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, project_id TEXT);
WITH RECURSIVE g(id) AS (
  SELECT id FROM files WHERE type IN ('progression', 'timeline')
  UNION SELECT f.id FROM files f JOIN g ON f.internal_of = g.id)
INSERT INTO gone_0005 (id, project_id) SELECT f.id, f.project_id FROM files f JOIN g ON g.id = f.id;
INSERT INTO gone_0005 (id, project_id) SELECT DISTINCT f.id, f.project_id FROM files f JOIN refs r ON r.from_file = f.id
  WHERE f.type = 'shortcut' AND r.to_file IN (SELECT id FROM gone_0005) AND f.id NOT IN (SELECT id FROM gone_0005);

-- The entries of contents, and what areas of boards stand for.
DELETE FROM refs WHERE to_file IN (SELECT id FROM gone_0005);
UPDATE projects SET master = '[]' WHERE master != '[]';

-- Values of reference properties that name one; a value that named nothing else goes.
UPDATE property_values SET value = (SELECT json_group_array(v.value) FROM json_each(property_values.value) v WHERE v.value NOT IN (SELECT id FROM gone_0005))
  WHERE json_type(value) = 'array' AND EXISTS (SELECT 1 FROM json_each(property_values.value) v WHERE v.value IN (SELECT id FROM gone_0005));
DELETE FROM property_values WHERE value = '[]';

-- Bodies that name one: an area of a board says that its file is gone, a filter no longer lists it, a pin and a place on the
-- desktop go. Each statement goes through the list one by one.
UPDATE files SET body = (
  WITH RECURSIVE r(n, b) AS (SELECT 0, files.body UNION ALL SELECT g.n, replace(r.b, '"file":"' || g.id || '"', '"file":null') FROM r JOIN gone_0005 g ON g.n = r.n + 1)
  SELECT b FROM r ORDER BY n DESC LIMIT 1
) WHERE type = 'board' AND EXISTS (SELECT 1 FROM gone_0005 g WHERE instr(files.body, g.id) > 0);
UPDATE files SET body = (
  WITH RECURSIVE r(n, b) AS (SELECT 0, files.body UNION ALL SELECT g.n, replace(replace(replace(r.b, '"' || g.id || '",', ''), ',"' || g.id || '"', ''), '"' || g.id || '"', '') FROM r JOIN gone_0005 g ON g.n = r.n + 1)
  SELECT b FROM r ORDER BY n DESC LIMIT 1
) WHERE type = 'filter' AND EXISTS (SELECT 1 FROM gone_0005 g WHERE instr(files.body, g.id) > 0);
UPDATE files SET body = (
  WITH RECURSIVE r(n, b) AS (SELECT 0, files.body UNION ALL SELECT g.n, json_remove(replace(replace(replace(r.b, '{"file":"' || g.id || '"},', ''), ',{"file":"' || g.id || '"}', ''), '{"file":"' || g.id || '"}', ''), '$.icons."' || g.project_id || '"."' || g.id || '"') FROM r JOIN gone_0005 g ON g.n = r.n + 1)
  SELECT b FROM r ORDER BY n DESC LIMIT 1
) WHERE type = 'preferences' AND EXISTS (SELECT 1 FROM gone_0005 g WHERE instr(files.body, g.id) > 0);

-- Their windows are new: how their panels were arranged starts over.
UPDATE files SET body = json_remove(body, '$.panels.shot', '$.panels."shot-hosted"', '$.panels.timeline', '$.panels."timeline-master"') WHERE type = 'preferences';
DELETE FROM name_counters WHERE type IN ('progression', 'timeline');

-- With their references, values, locks and renders (the images of an overlay in R2, renders/<file id>/…, are left behind).
DELETE FROM files WHERE id IN (SELECT id FROM gone_0005);
DROP TABLE gone_0005;
