-- #749: registration. An account somebody makes for themselves waits: its address is unconfirmed, then pending until the
-- operator approves (active) or rejects it. SQLite cannot change a CHECK, and rebuilding `users` would run the ON DELETE
-- of everything that points at it, so the column is made anew beside the old one and takes its name.
ALTER TABLE users ADD COLUMN state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('unconfirmed', 'pending', 'active', 'rejected', 'blocked'));
UPDATE users SET state = status;
ALTER TABLE users DROP COLUMN status;
ALTER TABLE users RENAME COLUMN state TO status;
-- When the address was confirmed, and when the operator rejected the account (it is deleted 30 days later).
ALTER TABLE users ADD COLUMN confirmed_at TEXT;
ALTER TABLE users ADD COLUMN rejected_at TEXT;
CREATE INDEX users_status_idx ON users (status);

-- What the links of the mails carry. The raw token is never stored: id is its SHA-256 (hex). `confirm` and `reset` belong to
-- an account; `again_…` is what a page shows to have a mail sent once more, and belongs to an address, whether or not an
-- account has it.
CREATE TABLE auth_tokens (
  id          TEXT PRIMARY KEY,
  purpose     TEXT NOT NULL CHECK (purpose IN ('confirm', 'reset', 'again_confirm', 'again_reset')),
  user_id     TEXT REFERENCES users(id) ON DELETE CASCADE,
  email       TEXT,
  expires_at  TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK ((user_id IS NULL) != (email IS NULL))
);
CREATE INDEX auth_tokens_user_idx ON auth_tokens (user_id, purpose) WHERE user_id IS NOT NULL;

-- How often a network or an address did something, until when that counts. key is a SHA-256 (hex) of what is counted.
CREATE TABLE rate_limits (
  key        TEXT PRIMARY KEY,
  count      INTEGER NOT NULL,
  resets_at  TEXT NOT NULL
);
