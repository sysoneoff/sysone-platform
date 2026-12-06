-- Operator-managed distribution planning, never a provider quota or binary storage.
CREATE TABLE IF NOT EXISTS so_distribution_targets(
 repository TEXT PRIMARY KEY COLLATE NOCASE, label TEXT NOT NULL, capacity_bytes INTEGER NOT NULL CHECK(capacity_bytes>0),
 used_bytes INTEGER NOT NULL CHECK(used_bytes>=0 AND used_bytes<=capacity_bytes), products INTEGER NOT NULL CHECK(products>=0),
 dedicated INTEGER NOT NULL CHECK(dedicated IN(0,1)), enabled INTEGER NOT NULL CHECK(enabled IN(0,1)),
 revision INTEGER NOT NULL CHECK(revision>0), updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
