-- Daily counters for everything that could cost money, and the pause switch.
CREATE TABLE usage (
  day TEXT NOT NULL,      -- UTC date: Cloudflare's free allowances reset at 00:00 UTC
  key TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, key)
);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
