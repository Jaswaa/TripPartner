CREATE TABLE IF NOT EXISTS session_refresh_history (
  token_hash TEXT PRIMARY KEY NOT NULL,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  rotated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS session_refresh_history_session_idx
  ON session_refresh_history(session_id);
