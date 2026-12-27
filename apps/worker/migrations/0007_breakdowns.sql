-- #619: the breakdowns of a script, the newest first: which checkpoint each was made from, what it settled (the files its
-- scenes and names stand for, and what the script said then) and what it changed, so the last one can be undone. Beside the
-- script and not in its body: editing and rolling back leave it alone.
CREATE TABLE breakdowns (
  id             TEXT PRIMARY KEY,                    -- the client's: the same breakdown sent twice is made once
  file_id        TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  checkpoint_id  TEXT REFERENCES checkpoints(id) ON DELETE SET NULL,
  after          TEXT NOT NULL DEFAULT '',            -- the breakdown it was compared with; empty: the first
  at             TEXT NOT NULL,
  by             TEXT REFERENCES users(id) ON DELETE SET NULL,
  state          TEXT NOT NULL CHECK (json_valid(state)),
  undo           TEXT NOT NULL CHECK (json_valid(undo))
);
CREATE INDEX breakdowns_file_idx ON breakdowns (file_id, at);
CREATE INDEX breakdowns_checkpoint_idx ON breakdowns (checkpoint_id);
-- Two made at once from the same state: the second is refused with its whole batch.
CREATE UNIQUE INDEX breakdowns_after_idx ON breakdowns (file_id, after);
