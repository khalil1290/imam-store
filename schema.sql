CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Other',
  price INTEGER,
  sizes TEXT NOT NULL DEFAULT '',
  colours TEXT NOT NULL DEFAULT '',
  image TEXT,
  images TEXT NOT NULL DEFAULT '',
  available INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_products_available ON products (available, id DESC);

-- Failed admin logins, used for the 5-attempts-per-10-minutes lockout.
CREATE TABLE IF NOT EXISTS login_failures (
  ip TEXT NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_failures_ip ON login_failures (ip, ts);
