-- #544: challenges that ran out are cleared whenever a new one is made, which looks them up by when they end.
CREATE INDEX passkey_challenges_expires_idx ON passkey_challenges (expires_at);
