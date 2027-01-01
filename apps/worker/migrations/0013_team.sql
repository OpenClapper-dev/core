-- #743: a project's people are files of the type person, and start in a default folder of their own, "Team". Existing
-- projects get the folder, as 0009 gave them the others. Their properties are offered by the Team app, not made here.
INSERT OR IGNORE INTO files (id, project_id, type, name, container, fixed)
SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-8' || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))),
  p.id, 'folder', 'Team', NULL, 'person'
FROM projects p;
