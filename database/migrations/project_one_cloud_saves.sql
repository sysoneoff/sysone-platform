-- Cloud save metadata only. Payloads never enter D1.
CREATE TABLE IF NOT EXISTS so_save_versions(
 version TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),product TEXT NOT NULL REFERENCES so_save_assignments(product),
 pool TEXT NOT NULL REFERENCES so_save_pools(pool),slot TEXT NOT NULL,base TEXT NOT NULL,
 size INTEGER NOT NULL CHECK(size BETWEEN 1 AND 16777216),stored_bytes INTEGER NOT NULL CHECK(stored_bytes=size+28),
 digest TEXT NOT NULL CHECK(length(digest)=64),state TEXT NOT NULL CHECK(state IN('writing','ready','retired','failed')),created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS so_save_versions_owner ON so_save_versions(user_id,product,slot,state);
CREATE INDEX IF NOT EXISTS so_save_versions_pool ON so_save_versions(pool,product,state);
CREATE TABLE IF NOT EXISTS so_save_heads(
 user_id TEXT NOT NULL REFERENCES users(id),product TEXT NOT NULL REFERENCES so_save_assignments(product),slot TEXT NOT NULL,
 current TEXT NOT NULL REFERENCES so_save_versions(version),previous TEXT REFERENCES so_save_versions(version),PRIMARY KEY(user_id,product,slot));
CREATE TABLE IF NOT EXISTS so_save_tickets(
 ticket TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),session_id TEXT NOT NULL,product TEXT NOT NULL REFERENCES so_save_assignments(product),
 pool TEXT NOT NULL REFERENCES so_save_pools(pool),slot TEXT NOT NULL,operation TEXT NOT NULL CHECK(operation IN('upload','download')),
 version TEXT NOT NULL,base TEXT NOT NULL,size INTEGER NOT NULL,digest TEXT NOT NULL,expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS so_save_tickets_expiry ON so_save_tickets(expires);
CREATE TABLE IF NOT EXISTS so_save_consent(user_id TEXT PRIMARY KEY REFERENCES users(id),enabled INTEGER NOT NULL CHECK(enabled IN(0,1)));
