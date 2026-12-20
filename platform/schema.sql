PRAGMA foreign_keys=ON;
PRAGMA journal_mode=WAL;
PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS accounts (
 id INTEGER PRIMARY KEY,
 username TEXT UNIQUE NOT NULL,
 salt TEXT NOT NULL,
 digest TEXT NOT NULL,
 created INTEGER NOT NULL,
 version INTEGER NOT NULL DEFAULT 0,
 workspace TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(workspace))
);
CREATE TABLE IF NOT EXISTS sessions (
 token_hash TEXT PRIMARY KEY,
 account INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
CREATE TABLE IF NOT EXISTS snapshots (
 account INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 version INTEGER NOT NULL,
 saved INTEGER NOT NULL,
 workspace TEXT NOT NULL CHECK(json_valid(workspace)),
 PRIMARY KEY(account, version)
);
PRAGMA user_version=1;
