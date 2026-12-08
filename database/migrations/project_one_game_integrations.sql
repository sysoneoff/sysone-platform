-- Explicit per-game provider registry; legacy EOS records remain immutable after adoption.
CREATE TABLE IF NOT EXISTS so_game_integrations(
 product TEXT PRIMARY KEY REFERENCES products(id),
 developer_type TEXT NOT NULL CHECK(developer_type IN('sysone','external')),
 developer_name TEXT NOT NULL CHECK(length(developer_name) BETWEEN 1 AND 80),
 mode TEXT NOT NULL CHECK(mode IN('singleplayer','multiplayer','both')),
 provider TEXT NOT NULL CHECK(provider IN('none','eos','custom')),
 eos_ownership TEXT CHECK(eos_ownership IN('sysone','external')),
 eos_product_id TEXT COLLATE NOCASE UNIQUE,
 sandbox_id TEXT,
 deployment_id TEXT COLLATE NOCASE UNIQUE,
 client_id TEXT,
 protocol TEXT,
 max_players INTEGER,
 enabled INTEGER NOT NULL CHECK(enabled IN(0,1)),
 revision INTEGER NOT NULL CHECK(revision>0),
 updated_by TEXT NOT NULL REFERENCES users(id),
 updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((mode='singleplayer' AND provider='none' AND enabled=0 AND protocol IS NULL AND max_players IS NULL) OR (mode IN('multiplayer','both') AND provider IN('eos','custom') AND protocol IS NOT NULL AND max_players IS NOT NULL AND max_players BETWEEN 2 AND 64)),
 CHECK((provider='eos' AND eos_ownership IS NOT NULL AND eos_product_id IS NOT NULL AND sandbox_id IS NOT NULL AND deployment_id IS NOT NULL AND client_id IS NOT NULL) OR (provider<>'eos' AND eos_ownership IS NULL AND eos_product_id IS NULL AND sandbox_id IS NULL AND deployment_id IS NULL AND client_id IS NULL))
);
