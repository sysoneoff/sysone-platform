CREATE TABLE IF NOT EXISTS so_codes(
  id TEXT PRIMARY KEY,
  digest TEXT NOT NULL UNIQUE,
  issuer TEXT NOT NULL REFERENCES users(id),
  product TEXT NOT NULL REFERENCES products(id),
  target TEXT REFERENCES users(id),
  kind TEXT NOT NULL CHECK(kind IN ('lifetime','gift','beta','trial','percent','fixed_uzs')),
  value INTEGER NOT NULL CHECK(typeof(value)='integer' AND value>=0),
  cap INTEGER NOT NULL CHECK(cap BETWEEN 1 AND 100000),
  expires INTEGER NOT NULL,
  revoked INTEGER,
  created INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE TABLE IF NOT EXISTS so_code_claims(
  code_id TEXT NOT NULL REFERENCES so_codes(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  state TEXT NOT NULL CHECK(state IN ('reserved','granted','consumed')),
  created INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY(code_id,user_id)
);
CREATE INDEX IF NOT EXISTS so_code_claims_user ON so_code_claims(user_id,created);

-- Additive bundle membership. The parent retains a compatible gift kind for older clients.
CREATE TABLE IF NOT EXISTS so_code_bundle_items(
  code_id TEXT NOT NULL REFERENCES so_codes(id),
  product TEXT NOT NULL REFERENCES products(id),
  position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 9),
  PRIMARY KEY(code_id,product),
  UNIQUE(code_id,position)
);

-- Whole UZS entered explicitly for a revision. Never infer an exchange rate from legacy prices.
CREATE TABLE IF NOT EXISTS so_prices_uzs(
  product TEXT NOT NULL,
  revision INTEGER NOT NULL,
  amount INTEGER NOT NULL CHECK(typeof(amount)='integer' AND amount BETWEEN 1 AND 1000000000),
  PRIMARY KEY(product,revision),
  FOREIGN KEY(product,revision) REFERENCES so_editions(product,revision)
);
