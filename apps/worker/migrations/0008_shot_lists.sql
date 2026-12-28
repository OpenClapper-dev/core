-- #633: a shot in a shot list is left, done or skipped, and a block may have no time. The lists of the interim shot list
-- (#617) are deleted, in the recycle bin too, with the shortcuts to them; nothing is converted.
DELETE FROM files WHERE type = 'shortcut' AND id IN (SELECT r.from_file FROM refs r JOIN files c ON c.id = r.to_file WHERE c.type = 'shotlist');
DELETE FROM refs WHERE to_file IN (SELECT id FROM files WHERE type = 'shotlist');
DELETE FROM files WHERE type = 'shotlist';
DELETE FROM name_counters WHERE type = 'shotlist';
