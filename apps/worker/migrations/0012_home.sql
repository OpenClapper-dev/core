-- #748: an account's home is a place of its own with a Desktop and default folders, so a home too has each fixed folder
-- once. Should two requests at once have made two Settings folders, the first one stays and takes what lies in the other.
UPDATE files SET container = (SELECT k.id FROM files k JOIN files d ON d.id = files.container WHERE k.home_of = d.home_of AND k.fixed = d.fixed ORDER BY k.rowid LIMIT 1)
  WHERE container IN (SELECT d.id FROM files d WHERE d.home_of IS NOT NULL AND d.fixed IS NOT NULL AND EXISTS (SELECT 1 FROM files k WHERE k.home_of = d.home_of AND k.fixed = d.fixed AND k.rowid < d.rowid));
DELETE FROM files WHERE home_of IS NOT NULL AND fixed IS NOT NULL AND EXISTS (SELECT 1 FROM files k WHERE k.home_of = files.home_of AND k.fixed = files.fixed AND k.rowid < files.rowid);
CREATE UNIQUE INDEX files_home_fixed_idx ON files (home_of, fixed) WHERE home_of IS NOT NULL AND fixed IS NOT NULL;

-- The running numbers of names at home, as name_counters has them per project.
CREATE TABLE home_name_counters (
  user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type     TEXT NOT NULL,
  next     INTEGER NOT NULL,
  PRIMARY KEY (user_id, type)
);
