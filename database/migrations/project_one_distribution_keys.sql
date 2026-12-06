-- Encrypted package keys: only wrapped key material, never the content key in an envelope.
CREATE TABLE IF NOT EXISTS so_distribution_keys(
 digest TEXT PRIMARY KEY REFERENCES so_packages(digest) ON DELETE RESTRICT,
 commitment TEXT NOT NULL UNIQUE CHECK(length(commitment)=64),
 wrapped_key TEXT NOT NULL,
 created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TRIGGER IF NOT EXISTS so_distribution_keys_immutable BEFORE UPDATE ON so_distribution_keys
BEGIN SELECT RAISE(ABORT,'immutable_distribution_key'); END;
