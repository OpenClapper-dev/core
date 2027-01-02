-- #544: a second factor. Every account starts with the code by e-mail (it counts where the installation sends mail), also
-- those of today; an authenticator app takes its place, passkeys stand beside both.
ALTER TABLE users ADD COLUMN mail_code INTEGER NOT NULL DEFAULT 1;

-- One authenticator app per account. secret: AES-GCM under a key the database does not have (authn/secrets.ts); last_step: the
-- time step of the last code that was taken, so that none counts twice.
CREATE TABLE authenticators (
  user_id     TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  secret      TEXT NOT NULL,
  last_step   INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- hash: SHA-256 (hex) of the account's id and the code. A used one stays until new ones are made.
CREATE TABLE recovery_codes (
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  hash        TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  used_at     TEXT,
  PRIMARY KEY (user_id, hash)
);

-- A passkey is good for one address only (rp_id, the hostname of APP_URL when it was made). public_key: a JWK.
CREATE TABLE passkeys (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credential_id    TEXT NOT NULL UNIQUE,
  public_key       TEXT NOT NULL,
  sign_count       INTEGER NOT NULL DEFAULT 0,
  backup_eligible  INTEGER NOT NULL DEFAULT 0,
  backed_up        INTEGER NOT NULL DEFAULT 0,
  rp_id            TEXT NOT NULL,
  aaguid           TEXT,
  name             TEXT NOT NULL,
  made_in          TEXT NOT NULL,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_used_at     TEXT
);
CREATE INDEX passkeys_user_idx ON passkeys (user_id);

-- proved_at: when the person last proved who they are in this session. passkey_id: the passkey that signed it in
-- (by_passkey) or that was made in it; removing the passkey ends the session.
ALTER TABLE sessions ADD COLUMN proved_at TEXT;
ALTER TABLE sessions ADD COLUMN passkey_id TEXT REFERENCES passkeys(id) ON DELETE SET NULL;
ALTER TABLE sessions ADD COLUMN by_passkey INTEGER NOT NULL DEFAULT 0;
CREATE INDEX sessions_passkey_idx ON sessions (passkey_id) WHERE passkey_id IS NOT NULL;

-- Why a session ended that its client is to be told of: a reset by the operator, a factor turned on elsewhere.
CREATE TABLE ended_sessions (
  id        TEXT PRIMARY KEY,
  reason    TEXT NOT NULL CHECK (reason IN ('reset', 'factor')),
  ended_at  TEXT NOT NULL
);

-- Between the right password and a session: it grants nothing. id: SHA-256 (hex) of the token its client holds. state:
-- `code` a factor is asked, `setup` one has to be set up first, `open` the phone's way into the browser
-- (passkey_id: the passkey of the phone's session, whose removal ends that too).
CREATE TABLE signin_steps (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client      TEXT NOT NULL CHECK (client IN ('dashboard', 'mobile')),
  state       TEXT NOT NULL CHECK (state IN ('code', 'setup', 'open')),
  passkey_id  TEXT REFERENCES passkeys(id) ON DELETE CASCADE,
  expires_at  TEXT NOT NULL
);
CREATE INDEX signin_steps_user_idx ON signin_steps (user_id);

-- What belongs to one step or one session and goes with it. owner: that one's id.
-- The code by e-mail; hash: keyed with the raw token of its owner, which is not in the database.
CREATE TABLE mail_codes (
  owner       TEXT PRIMARY KEY,
  step_id     TEXT REFERENCES signin_steps(id) ON DELETE CASCADE,
  session_id  TEXT REFERENCES sessions(id) ON DELETE CASCADE,
  hash        TEXT NOT NULL,
  tries       INTEGER NOT NULL DEFAULT 0,
  sent_at     TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  CHECK ((step_id IS NULL) != (session_id IS NULL))
);
-- The key of an authenticator app before its first code proved it.
CREATE TABLE authenticator_setups (
  owner       TEXT PRIMARY KEY,
  step_id     TEXT REFERENCES signin_steps(id) ON DELETE CASCADE,
  session_id  TEXT REFERENCES sessions(id) ON DELETE CASCADE,
  secret      TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  CHECK ((step_id IS NULL) != (session_id IS NULL))
);
-- A passkey's challenge, once. id: SHA-256 (hex) of it. Signing in belongs to nobody yet.
CREATE TABLE passkey_challenges (
  id          TEXT PRIMARY KEY,
  purpose     TEXT NOT NULL CHECK (purpose IN ('signin', 'create', 'again')),
  client      TEXT NOT NULL CHECK (client IN ('dashboard', 'mobile')),
  step_id     TEXT REFERENCES signin_steps(id) ON DELETE CASCADE,
  session_id  TEXT REFERENCES sessions(id) ON DELETE CASCADE,
  expires_at  TEXT NOT NULL
);
