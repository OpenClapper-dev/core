-- #746: every project has a default folder per type of file one makes (packages/model, defaultFolders.ts), so `fixed` holds
-- more keys than the Desktop's and Settings'. Which keys there are is the Worker's to know, so the column goes without a
-- check; its old one goes with the old column. Existing projects get the folders; nothing is moved into them.
DROP INDEX files_fixed_idx;
ALTER TABLE files ADD COLUMN fixed_key TEXT;
UPDATE files SET fixed_key = fixed WHERE fixed IS NOT NULL;
ALTER TABLE files DROP COLUMN fixed;
ALTER TABLE files RENAME COLUMN fixed_key TO fixed;  -- a project's fixed folders, found by this key
CREATE UNIQUE INDEX files_fixed_idx ON files (project_id, fixed) WHERE fixed IS NOT NULL;

INSERT INTO files (id, project_id, type, name, container, fixed)
SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-8' || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))),
  p.id, 'folder', json_extract(d.value, '$[1]'), NULL, json_extract(d.value, '$[0]')
FROM projects p JOIN json_each('[["photo","Photos"],["shot","Shots"],["set","Sets"],["location","Locations"],["sketch","Sketches"],["composition","Compositions"],["template","Templates"],["board","Boards"],["shotlist","Shot lists"],["timeline","Timelines"],["script","Scripts"],["breakdown","Breakdown"],["flow","Flows"]]') d
WHERE json_extract(d.value, '$[0]') != 'flow' OR EXISTS (SELECT 1 FROM json_each(p.extensions) e WHERE e.value = 'flows');

INSERT INTO files (id, project_id, type, name, container, fixed)
SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-8' || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))),
  b.project_id, 'folder', json_extract(d.value, '$[1]'), b.id, json_extract(d.value, '$[0]')
FROM files b JOIN json_each('[["scene","Scenes"],["character","Characters"],["extra","Extras"],["prop","Props"],["vehicle","Vehicles"],["costume","Costumes"],["makeup","Make-up"],["animal","Animals"],["sound","Sounds"],["effect","Special effects"],["dressing","Set dressing"]]') d
WHERE b.fixed = 'breakdown';
