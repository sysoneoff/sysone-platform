-- Additive, compatible with database/schema.sql. All money values are integer SB.
CREATE TABLE IF NOT EXISTS so_guard(ok INTEGER NOT NULL CHECK(ok=1));
CREATE TABLE IF NOT EXISTS so_grants(user_id TEXT NOT NULL REFERENCES users(id),scope TEXT NOT NULL,issuer TEXT NOT NULL REFERENCES users(id),PRIMARY KEY(user_id,scope));
CREATE TABLE IF NOT EXISTS so_factors(user_id TEXT PRIMARY KEY REFERENCES users(id),secret TEXT NOT NULL,last_step INTEGER NOT NULL DEFAULT -1);
CREATE TABLE IF NOT EXISTS so_stepups(session_id TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,until_time INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS so_challenges(digest TEXT PRIMARY KEY,email TEXT NOT NULL,name TEXT NOT NULL,child INTEGER NOT NULL CHECK(child IN(0,1)),expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS so_limits(bucket TEXT PRIMARY KEY,hits INTEGER NOT NULL,expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS so_preferences(user_id TEXT PRIMARY KEY REFERENCES users(id),locale TEXT NOT NULL DEFAULT 'uz',motion INTEGER NOT NULL DEFAULT 0,contrast INTEGER NOT NULL DEFAULT 0,mute INTEGER NOT NULL DEFAULT 0,dnd INTEGER NOT NULL DEFAULT 0,cloud INTEGER NOT NULL DEFAULT 0,discoverable INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS so_children(user_id TEXT PRIMARY KEY REFERENCES users(id),guardian TEXT REFERENCES users(id),CHECK(user_id<>guardian));
CREATE TABLE IF NOT EXISTS so_family_links(digest TEXT PRIMARY KEY,guardian TEXT NOT NULL REFERENCES users(id),expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS so_approvals(id TEXT PRIMARY KEY,child TEXT NOT NULL REFERENCES so_children(user_id),product TEXT NOT NULL REFERENCES products(id),purpose TEXT NOT NULL CHECK(purpose IN('buy','launch')),amount INTEGER NOT NULL,expires INTEGER NOT NULL,state TEXT NOT NULL CHECK(state IN('pending','approved','spent','denied')));
CREATE TABLE IF NOT EXISTS so_editions(product TEXT NOT NULL REFERENCES products(id),revision INTEGER NOT NULL CHECK(revision>0),name TEXT NOT NULL,about TEXT NOT NULL,kind TEXT NOT NULL,price INTEGER NOT NULL CHECK(typeof(price)='integer' AND price BETWEEN 0 AND 100000000),state TEXT NOT NULL CHECK(state IN('draft','live','hidden')),package_digest TEXT,author TEXT NOT NULL REFERENCES users(id),created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(product,revision));
CREATE INDEX IF NOT EXISTS so_editions_state ON so_editions(state,product,revision);
CREATE VIEW IF NOT EXISTS so_catalog AS SELECT e.* FROM so_editions e WHERE e.state='live' AND e.revision=(SELECT MAX(x.revision) FROM so_editions x WHERE x.product=e.product AND x.state<>'draft');
CREATE TABLE IF NOT EXISTS so_packages(digest TEXT PRIMARY KEY,product TEXT NOT NULL REFERENCES products(id),envelope TEXT NOT NULL,version TEXT NOT NULL,runtime TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS so_chunks(package TEXT NOT NULL REFERENCES so_packages(digest),digest TEXT NOT NULL,PRIMARY KEY(package,digest));
CREATE TABLE IF NOT EXISTS so_ledger(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),real_sb INTEGER NOT NULL CHECK(typeof(real_sb)='integer'),bonus_sb INTEGER NOT NULL CHECK(typeof(bonus_sb)='integer'),kind TEXT NOT NULL,ref TEXT NOT NULL,created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(kind,ref),CHECK(real_sb<>0 OR bonus_sb<>0));
CREATE INDEX IF NOT EXISTS so_ledger_user ON so_ledger(user_id,created);
CREATE TRIGGER IF NOT EXISTS so_positive BEFORE INSERT ON so_ledger BEGIN
 SELECT CASE WHEN (SELECT COALESCE(SUM(real_sb),0) FROM so_ledger WHERE user_id=NEW.user_id)+NEW.real_sb<0 OR (SELECT COALESCE(SUM(bonus_sb),0) FROM so_ledger WHERE user_id=NEW.user_id)+NEW.bonus_sb<0 THEN RAISE(ABORT,'insufficient_sb') END;
END;
CREATE TRIGGER IF NOT EXISTS so_ledger_noedit BEFORE UPDATE ON so_ledger BEGIN SELECT RAISE(ABORT,'immutable_ledger'); END;
CREATE TRIGGER IF NOT EXISTS so_ledger_nodelete BEFORE DELETE ON so_ledger BEGIN SELECT RAISE(ABORT,'immutable_ledger'); END;
CREATE TABLE IF NOT EXISTS so_receipts(user_id TEXT NOT NULL REFERENCES users(id),request TEXT NOT NULL,order_id TEXT UNIQUE NOT NULL REFERENCES orders(id),product TEXT NOT NULL REFERENCES products(id),revision INTEGER NOT NULL,price INTEGER NOT NULL,PRIMARY KEY(user_id,request));
CREATE TABLE IF NOT EXISTS so_refunds(order_id TEXT PRIMARY KEY REFERENCES orders(id),issuer TEXT NOT NULL REFERENCES users(id),reason TEXT NOT NULL,created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS so_promos(digest TEXT PRIMARY KEY,amount INTEGER NOT NULL CHECK(amount BETWEEN 1 AND 1000000),cap INTEGER NOT NULL CHECK(cap>0),used INTEGER NOT NULL DEFAULT 0 CHECK(used BETWEEN 0 AND cap),expires INTEGER NOT NULL,target TEXT REFERENCES users(id),issuer TEXT NOT NULL REFERENCES users(id));
CREATE TABLE IF NOT EXISTS so_redemptions(digest TEXT NOT NULL REFERENCES so_promos(digest),user_id TEXT NOT NULL REFERENCES users(id),id TEXT UNIQUE NOT NULL,PRIMARY KEY(digest,user_id));
CREATE TABLE IF NOT EXISTS so_topup_offers(id TEXT PRIMARY KEY,uzs INTEGER NOT NULL CHECK(uzs>0),sb INTEGER NOT NULL CHECK(sb>0),enabled INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS so_topups(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),offer TEXT NOT NULL REFERENCES so_topup_offers(id),request TEXT NOT NULL,uzs INTEGER NOT NULL,sb INTEGER NOT NULL,state TEXT NOT NULL CHECK(state IN('pending','prepared','paid','cancelled')),provider_tx TEXT UNIQUE,prepare_id INTEGER UNIQUE,expires INTEGER NOT NULL,UNIQUE(user_id,request));
CREATE TABLE IF NOT EXISTS so_payment_events(provider_tx TEXT NOT NULL,action INTEGER NOT NULL,order_id TEXT NOT NULL REFERENCES so_topups(id),amount INTEGER NOT NULL,created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(provider_tx,action));
CREATE TABLE IF NOT EXISTS so_friends(a TEXT NOT NULL REFERENCES users(id),b TEXT NOT NULL REFERENCES users(id),sender TEXT NOT NULL REFERENCES users(id),state TEXT NOT NULL CHECK(state IN('pending','accepted')),CHECK(a<b),PRIMARY KEY(a,b));
CREATE TABLE IF NOT EXISTS so_blocks(actor TEXT NOT NULL REFERENCES users(id),other TEXT NOT NULL REFERENCES users(id),CHECK(actor<>other),PRIMARY KEY(actor,other));
CREATE TABLE IF NOT EXISTS so_messages(id TEXT PRIMARY KEY,author TEXT NOT NULL REFERENCES users(id),recipient TEXT NOT NULL REFERENCES users(id),request TEXT NOT NULL,body TEXT NOT NULL,created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(author,request));
CREATE TABLE IF NOT EXISTS so_reports(id TEXT PRIMARY KEY,actor TEXT NOT NULL REFERENCES users(id),subject TEXT NOT NULL REFERENCES users(id),reason TEXT NOT NULL,created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS so_events(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),kind TEXT NOT NULL,ref TEXT NOT NULL,created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(user_id,kind,ref));
CREATE TABLE IF NOT EXISTS so_badges(id TEXT PRIMARY KEY,label TEXT NOT NULL,event TEXT NOT NULL,threshold INTEGER NOT NULL CHECK(threshold>0),xp INTEGER NOT NULL CHECK(xp>=0));
CREATE TABLE IF NOT EXISTS so_awards(user_id TEXT NOT NULL REFERENCES users(id),badge TEXT NOT NULL REFERENCES so_badges(id),xp INTEGER NOT NULL CHECK(xp>=0),created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,badge));
CREATE TRIGGER IF NOT EXISTS so_event_badges AFTER INSERT ON so_events BEGIN
 INSERT OR IGNORE INTO so_awards(user_id,badge,xp) SELECT NEW.user_id,id,xp FROM so_badges WHERE event=NEW.kind AND threshold<=(SELECT COUNT(*) FROM so_events WHERE user_id=NEW.user_id AND kind=NEW.kind);
END;
CREATE TABLE IF NOT EXISTS so_quota(user_id TEXT PRIMARY KEY REFERENCES users(id),bytes INTEGER NOT NULL CHECK(bytes>=0));
CREATE TABLE IF NOT EXISTS so_saves(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),product TEXT NOT NULL REFERENCES products(id),slot TEXT NOT NULL,base TEXT,conflict INTEGER NOT NULL CHECK(conflict IN(0,1)),digest TEXT NOT NULL,size INTEGER NOT NULL CHECK(size>=0),payload TEXT NOT NULL,request TEXT NOT NULL,created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(user_id,request));
CREATE INDEX IF NOT EXISTS so_save_slot ON so_saves(user_id,product,slot);
CREATE TABLE IF NOT EXISTS so_plans(id TEXT NOT NULL,rev INTEGER NOT NULL,name TEXT NOT NULL,price INTEGER NOT NULL CHECK(price>=0),days INTEGER NOT NULL CHECK(days>0),extra_bytes INTEGER NOT NULL CHECK(extra_bytes>=0),live INTEGER NOT NULL,PRIMARY KEY(id,rev));
CREATE TABLE IF NOT EXISTS so_memberships(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),plan TEXT NOT NULL,rev INTEGER NOT NULL,request TEXT NOT NULL,start INTEGER NOT NULL,ends INTEGER NOT NULL,renew INTEGER NOT NULL DEFAULT 0,UNIQUE(user_id,request),FOREIGN KEY(plan,rev) REFERENCES so_plans(id,rev));
CREATE TABLE IF NOT EXISTS so_ops(id TEXT PRIMARY KEY,actor TEXT NOT NULL REFERENCES users(id),action TEXT NOT NULL,subject TEXT NOT NULL,created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TRIGGER IF NOT EXISTS so_ops_noedit BEFORE UPDATE ON so_ops BEGIN SELECT RAISE(ABORT,'immutable_audit'); END;
CREATE TRIGGER IF NOT EXISTS so_ops_nodelete BEFORE DELETE ON so_ops BEGIN SELECT RAISE(ABORT,'immutable_audit'); END;
CREATE INDEX IF NOT EXISTS so_messages_in ON so_messages(recipient,created);
CREATE INDEX IF NOT EXISTS so_messages_out ON so_messages(author,created);
CREATE INDEX IF NOT EXISTS so_notify_in ON notifications(user_id,created_at);

CREATE TABLE IF NOT EXISTS so_runtime_tickets(digest TEXT PRIMARY KEY,session TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,product TEXT NOT NULL REFERENCES products(id),package TEXT NOT NULL REFERENCES so_packages(digest),expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS so_passwords(user_id TEXT PRIMARY KEY REFERENCES users(id),salt TEXT NOT NULL,digest TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS so_email_proofs(session TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS so_parties(id TEXT PRIMARY KEY,leader TEXT NOT NULL REFERENCES users(id),name TEXT NOT NULL,capacity INTEGER NOT NULL CHECK(capacity BETWEEN 2 AND 12));
CREATE TABLE IF NOT EXISTS so_party_members(party TEXT NOT NULL REFERENCES so_parties(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id),voice_until INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(party,user_id));
CREATE TABLE IF NOT EXISTS so_party_invites(id TEXT PRIMARY KEY,party TEXT NOT NULL REFERENCES so_parties(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id),expires INTEGER NOT NULL,UNIQUE(party,user_id));
CREATE TABLE IF NOT EXISTS so_party_chat(id INTEGER PRIMARY KEY AUTOINCREMENT,party TEXT NOT NULL REFERENCES so_parties(id) ON DELETE CASCADE,author TEXT NOT NULL REFERENCES users(id),request TEXT NOT NULL,body TEXT NOT NULL,UNIQUE(author,request));
CREATE TABLE IF NOT EXISTS so_party_signals(seq INTEGER PRIMARY KEY AUTOINCREMENT,party TEXT NOT NULL REFERENCES so_parties(id) ON DELETE CASCADE,sender TEXT NOT NULL REFERENCES users(id),recipient TEXT NOT NULL REFERENCES users(id),kind TEXT NOT NULL,payload TEXT NOT NULL,expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS so_party_signal_target ON so_party_signals(party,recipient,seq);

-- Additive, version-bound product media metadata; no binary payloads.
CREATE TABLE IF NOT EXISTS so_product_media(
 product TEXT NOT NULL, revision INTEGER NOT NULL, media_json TEXT NOT NULL CHECK(length(media_json)<=24000),
 PRIMARY KEY(product,revision), FOREIGN KEY(product,revision) REFERENCES so_editions(product,revision)
);
CREATE TRIGGER IF NOT EXISTS so_product_media_noedit BEFORE UPDATE ON so_product_media BEGIN SELECT RAISE(ABORT,'immutable_product_media'); END;

-- One-time desktop authorization handoff. No provider tokens or raw verifier stored.
CREATE TABLE IF NOT EXISTS so_desktop_auth(
 request TEXT PRIMARY KEY, provider TEXT NOT NULL CHECK(provider IN('google','epic')),
 challenge TEXT NOT NULL CHECK(length(challenge)=64), confirmation TEXT NOT NULL CHECK(length(confirmation)=64),
 provider_state TEXT UNIQUE, browser_session TEXT REFERENCES sessions(id) ON DELETE CASCADE,
 approved INTEGER NOT NULL DEFAULT 0 CHECK(approved IN(0,1)), expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS so_desktop_auth_expiry ON so_desktop_auth(expires);

-- Operator-managed distribution planning, never a provider quota or binary storage.
CREATE TABLE IF NOT EXISTS so_distribution_targets(
 repository TEXT PRIMARY KEY COLLATE NOCASE, label TEXT NOT NULL, capacity_bytes INTEGER NOT NULL CHECK(capacity_bytes>0),
 used_bytes INTEGER NOT NULL CHECK(used_bytes>=0 AND used_bytes<=capacity_bytes), products INTEGER NOT NULL CHECK(products>=0),
 dedicated INTEGER NOT NULL CHECK(dedicated IN(0,1)), enabled INTEGER NOT NULL CHECK(enabled IN(0,1)),
 revision INTEGER NOT NULL CHECK(revision>0), updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Encrypted package keys: only wrapped key material, never the content key in an envelope.
CREATE TABLE IF NOT EXISTS so_distribution_keys(
 digest TEXT PRIMARY KEY REFERENCES so_packages(digest) ON DELETE RESTRICT,
 commitment TEXT NOT NULL UNIQUE CHECK(length(commitment)=64),
 wrapped_key TEXT NOT NULL,
 created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TRIGGER IF NOT EXISTS so_distribution_keys_immutable BEFORE UPDATE ON so_distribution_keys
BEGIN SELECT RAISE(ABORT,'immutable_distribution_key'); END;

-- Product-scoped cosmetic achievements; separate from legacy badges.
CREATE TABLE IF NOT EXISTS so_game_achievements(
 product TEXT NOT NULL REFERENCES products(id), achievement TEXT NOT NULL,
 title TEXT NOT NULL, description TEXT NOT NULL, target INTEGER NOT NULL CHECK(target BETWEEN 1 AND 1000000000),
 xp INTEGER NOT NULL CHECK(xp BETWEEN 0 AND 10000), hidden INTEGER NOT NULL CHECK(hidden IN(0,1)),
 created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(product,achievement)
);
CREATE TABLE IF NOT EXISTS so_game_progress(
 user_id TEXT NOT NULL REFERENCES users(id), product TEXT NOT NULL, achievement TEXT NOT NULL,
 progress INTEGER NOT NULL CHECK(progress>=0), unlocked TEXT, updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,product,achievement),
 FOREIGN KEY(product,achievement) REFERENCES so_game_achievements(product,achievement)
);
CREATE TRIGGER IF NOT EXISTS so_game_achievement_immutable BEFORE UPDATE ON so_game_achievements
BEGIN SELECT RAISE(ABORT,'immutable_game_achievement'); END;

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
