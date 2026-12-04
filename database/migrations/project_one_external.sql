-- Additive external product registry: no product payloads or external user databases.
CREATE TABLE IF NOT EXISTS so_external_products(product TEXT NOT NULL,revision INTEGER NOT NULL,launch_url TEXT NOT NULL,key_hash TEXT NOT NULL CHECK(length(key_hash)=64),PRIMARY KEY(product,revision),FOREIGN KEY(product,revision) REFERENCES so_editions(product,revision));
CREATE TABLE IF NOT EXISTS so_external_tickets(digest TEXT PRIMARY KEY,session TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,product TEXT NOT NULL,revision INTEGER NOT NULL,expires INTEGER NOT NULL,FOREIGN KEY(product,revision) REFERENCES so_external_products(product,revision));
CREATE INDEX IF NOT EXISTS so_external_ticket_expiry ON so_external_tickets(expires);

-- Retain historical awards but stop new global XP generation.
DROP TRIGGER IF EXISTS so_event_badges;
