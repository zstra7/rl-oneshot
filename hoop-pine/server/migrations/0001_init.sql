CREATE TABLE cones (
  id TEXT PRIMARY KEY,
  x REAL NOT NULL, y REAL NOT NULL, z REAL NOT NULL,
  nx REAL NOT NULL, ny REAL NOT NULL, nz REAL NOT NULL,
  yaw REAL NOT NULL DEFAULT 0,
  color TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL DEFAULT '',
  drawing_key TEXT,
  created_at TEXT NOT NULL,
  day TEXT NOT NULL,              -- the Brisbane date it was added
  device TEXT NOT NULL,           -- random id from the device's cookie
  ip_hash TEXT NOT NULL,          -- salted hash, salt changes daily
  delete_hash TEXT NOT NULL,      -- hash of the poster's take-it-back code
  hidden INTEGER NOT NULL DEFAULT 0,
  hidden_reason TEXT,
  reports INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX cones_day_device ON cones(day, device);
CREATE INDEX cones_day_ip ON cones(day, ip_hash);
CREATE INDEX cones_device ON cones(device);
CREATE INDEX cones_hidden ON cones(hidden, created_at);

CREATE TABLE reports (
  cone_id TEXT NOT NULL,
  device TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (cone_id, device)
);
