-- Migration number: 0001 	 2026-12-10T21:04:17.046Z

CREATE TABLE items (
  id          TEXT PRIMARY KEY,                -- crypto.randomUUID()
  kind        TEXT NOT NULL
              CHECK (kind IN ('image','video','slideset','announcement')),
  label       TEXT,                            -- admin-only name, e.g. "Fall Career Fair flyer"
  text        TEXT,                            -- announcement text (null for media)
  media_keys  TEXT,                            -- JSON array of R2 keys, in slide order
  start_at    TEXT NOT NULL,                   -- UTC ISO string
  end_at      TEXT NOT NULL,                   -- UTC ISO string
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_by  TEXT,                            -- admin's email, from the Access token
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX idx_items_active ON items (start_at, end_at);

CREATE TABLE settings (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL
);

INSERT INTO settings (key, value) VALUES
  ('slide_duration_sec', '10'),
  ('ticker_speed_px_per_sec', '100'),
  ('display_title', 'Engineering Connections Display Board');