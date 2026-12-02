-- Passwords and server sessions, replacing name + PIN sign-in.
--
-- users is rebuilt so pin_hash can be NULL: new accounts only ever have a
-- password_hash (PBKDF2, see src/auth.js). Accounts from the PIN era keep
-- their pin_hash until they sign in with it once and choose a password.
PRAGMA defer_foreign_keys = true;

CREATE TABLE users_new (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  name_lower    TEXT NOT NULL UNIQUE,
  password_hash TEXT,                       -- 'pbkdf2-sha256$rounds$salt$hash'
  pin_hash      TEXT,                       -- legacy 'saltHex:hashHex', dropped once a password is set
  workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  created_at    INTEGER NOT NULL,
  CHECK (password_hash IS NOT NULL OR pin_hash IS NOT NULL)
);
INSERT INTO users_new (id, name, name_lower, password_hash, pin_hash, workspace_id, created_at)
  SELECT id, name, name_lower, NULL, pin_hash, workspace_id, created_at FROM users;
DROP TABLE users;
ALTER TABLE users_new RENAME TO users;

-- Only the SHA-256 of each session token is stored, so a leaked row cannot be
-- replayed as a cookie. `version` ties a session to the password it was made
-- with: changing the password signs every device out.
CREATE TABLE IF NOT EXISTS auth_sessions (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version     TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id);

-- Fixed-window counters for failed sign-ins (per IP and per account) and new
-- accounts (per IP).
CREATE TABLE IF NOT EXISTS login_attempts (
  key           TEXT PRIMARY KEY,
  failures      INTEGER NOT NULL,
  window_start  INTEGER NOT NULL
);
