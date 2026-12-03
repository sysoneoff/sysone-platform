-- Additive. This migration only creates Project One design records.
CREATE TABLE IF NOT EXISTS project_one_design (
  revision INTEGER PRIMARY KEY CHECK (revision > 0),
  design TEXT NOT NULL,
  author TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS project_one_media (
  digest TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  bytes INTEGER NOT NULL CHECK (bytes > 0)
);
