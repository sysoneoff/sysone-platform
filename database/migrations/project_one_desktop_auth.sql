-- One-time desktop authorization handoff. No provider tokens or raw verifier stored.
CREATE TABLE IF NOT EXISTS so_desktop_auth(
 request TEXT PRIMARY KEY, provider TEXT NOT NULL CHECK(provider IN('google','epic')),
 challenge TEXT NOT NULL CHECK(length(challenge)=64), confirmation TEXT NOT NULL CHECK(length(confirmation)=64),
 provider_state TEXT UNIQUE, browser_session TEXT REFERENCES sessions(id) ON DELETE CASCADE,
 approved INTEGER NOT NULL DEFAULT 0 CHECK(approved IN(0,1)), expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS so_desktop_auth_expiry ON so_desktop_auth(expires);
