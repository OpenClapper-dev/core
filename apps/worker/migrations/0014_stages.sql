-- #799: give existing projects the same Stages folder as new projects.
INSERT OR IGNORE INTO files (id, project_id, type, name, container, fixed)
SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-8' || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))),
  p.id, 'folder', 'Stages', NULL, 'stage'
FROM projects p;
