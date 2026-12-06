-- Save storage planning: no payload in launcher D1.
CREATE TABLE IF NOT EXISTS so_save_pools(
 pool TEXT PRIMARY KEY, bucket TEXT NOT NULL UNIQUE,
 capacity_bytes INTEGER NOT NULL CHECK(capacity_bytes BETWEEN 1048576 AND 8000000000),
 enabled INTEGER NOT NULL CHECK(enabled IN(0,1)),
 revision INTEGER NOT NULL CHECK(revision>0), updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS so_save_assignments(
 product TEXT PRIMARY KEY REFERENCES products(id), pool TEXT NOT NULL REFERENCES so_save_pools(pool),
 reserved_bytes INTEGER NOT NULL CHECK(reserved_bytes>=1048576),
 player_bytes INTEGER NOT NULL CHECK(player_bytes BETWEEN 65536 AND 16777216 AND player_bytes<=reserved_bytes),
 created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TRIGGER IF NOT EXISTS so_save_assignment_immutable BEFORE UPDATE ON so_save_assignments
BEGIN SELECT RAISE(ABORT,'immutable_save_assignment'); END;
