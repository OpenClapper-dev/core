-- #619: the checkpoints of a file whose type has them (a script): a copy of its body the writer can go back to. In D1
-- and not in R2: a roll back writes the file and the checkpoint before it in one batch, and they go with their file. A
-- script of 120 pages is about 0.4 MB; a list never reads the bodies.
CREATE TABLE checkpoints (
  id            TEXT PRIMARY KEY,
  file_id       TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  name          TEXT NOT NULL DEFAULT '',           -- free text; empty: shown by its time
  auto          INTEGER NOT NULL DEFAULT 0,         -- 1: set by the app before a roll back
  created_at    TEXT NOT NULL,
  created_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
  body          TEXT NOT NULL CHECK (json_valid(body) AND json_type(body) = 'object'),
  body_version  INTEGER NOT NULL
);
CREATE INDEX checkpoints_file_idx ON checkpoints (file_id, created_at);
