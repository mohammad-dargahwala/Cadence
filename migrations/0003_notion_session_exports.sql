CREATE TABLE IF NOT EXISTS notion_session_exports (
  session_id TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
  lease_until INTEGER NOT NULL,
  exported_at INTEGER
);
